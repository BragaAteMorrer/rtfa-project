<?php
namespace App\Service;

final class Audience
{
    private const STATES=['playing','buffering','mire','error','paused'];
    private const MAX=2000;
    private static function read(string $path): array
    {
        if(!is_file($path))return [];
        return json_decode(file_get_contents($path),true,512,JSON_THROW_ON_ERROR);
    }
    private static function write(string $path,array $data): void
    {
        $tmp=tempnam(dirname($path),'aud-');
        if($tmp===false)throw new \RuntimeException('Audience storage unavailable');
        try{
            chmod($tmp,0600);
            if(file_put_contents($tmp,json_encode($data,JSON_THROW_ON_ERROR))===false||!rename($tmp,$path))throw new \RuntimeException('Audience write failed');
        }finally{if(is_file($tmp))unlink($tmp);}
    }
    public static function snapshot(string $var,?string $token=null,?string $state=null,string $source='web',?int $now=null): array
    {
        $now??=time();
        if($token!==null&&(!preg_match('/^[a-f0-9]{32}$/D',$token)||!in_array($state,self::STATES,true)||!in_array($source,['web','embed'],true)))throw new \InvalidArgumentException('Invalid heartbeat');
        $lock=fopen($var.'/audience.lock','c+');
        if(!$lock||!flock($lock,LOCK_EX))throw new \RuntimeException('Audience lock unavailable');
        try{
            $live=self::read($var.'/audience-live.json');
            $live=array_filter($live,fn($v)=>($v['at']??0)>$now-75);
            if($token!==null){
                // Store a one-way digest of a random page token, never an IP or account.
                $key=hash('sha256',$token);
                if(isset($live[$key])&&$now-$live[$key]['at']<10)return ['accepted'=>false];
                if(!isset($live[$key])&&count($live)>=self::MAX)return ['accepted'=>false];
                $live[$key]=['at'=>$now,'state'=>$state,'source'=>$source];
            }
            $counts=array_fill_keys(self::STATES,0);$sources=['web'=>0,'embed'=>0];
            foreach($live as $v){$counts[$v['state']]++;$sources[$v['source']]++;}
            $result=['at'=>$now,'connected'=>count($live),'states'=>$counts,'sources'=>$sources];
            $history=self::read($var.'/audience-history.json');
            $minute=(int)(floor($now/60)*60);
            // At most one sample per minute; no invented samples for gaps.
            if(!isset($history[$minute])){
                $history[$minute]=$result;
                $history=array_filter($history,fn($v)=>$v['at']>$now-7*86400);
                self::write($var.'/audience-history.json',$history);
            }
            self::write($var.'/audience-live.json',$live);
            return $result+['accepted'=>true,'history'=>array_values(array_slice($history,-1440,null,true))];
        }finally{flock($lock,LOCK_UN);fclose($lock);}
    }
}
