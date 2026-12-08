<?php
namespace App\Service;
final class AirLog
{
    public static function observe(string $var,?array $p,string $mode,float $now,array $library):void
    {
        $lock=fopen($var.'/airlog.lock','c+');
        if(!$lock)return;
        if(!flock($lock,LOCK_EX|LOCK_NB)){fclose($lock);return;}
        try{
            $path=$var.'/airlog.json';
            $rows=is_file($path)?json_decode(file_get_contents($path),true,512,JSON_THROW_ON_ERROR):[];
            $file=$p?basename($p['url']??''):'';
            $key=hash('sha256',json_encode([$mode,$p['start']??null,$p['end']??null,$file,$p['kind']??'mire',$p['title']??'Mire'],JSON_THROW_ON_ERROR));
            $last=count($rows)-1;
            if($last>=0&&$rows[$last]['key']===$key&&$now-$rows[$last]['lastSeen']<60)return;
            if($last>=0&&$rows[$last]['key']===$key&&$now-$rows[$last]['lastSeen']<=120){
                $rows[$last]['lastSeen']=$now;$rows[$last]['samples']++;
            }else{
                $rows[]=['key'=>$key,'title'=>$p['title']??'Mire','file'=>$file,'kind'=>$p['kind']??'mire','category'=>$library[$file]['category']??'','mode'=>$mode,'start'=>$p['start']??$now,'end'=>$p['end']??null,'firstSeen'=>$now,'lastSeen'=>$now,'samples'=>1];
            }
            $rows=array_slice(array_values(array_filter($rows,fn($r)=>$r['lastSeen']>=$now-90*86400)),-10000);
            $tmp=tempnam($var,'airlog-');
            if($tmp===false)throw new \RuntimeException('Journal indisponible');
            try{chmod($tmp,0600);if(file_put_contents($tmp,json_encode($rows,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE))===false||!rename($tmp,$path))throw new \RuntimeException('Journal non enregistré');}finally{if(is_file($tmp))unlink($tmp);}
        }finally{flock($lock,LOCK_UN);fclose($lock);}
    }
    public static function read(string $var):array
    {
        $path=$var.'/airlog.json';return is_file($path)?json_decode(file_get_contents($path),true,512,JSON_THROW_ON_ERROR):[];
    }
}
