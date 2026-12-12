<?php
namespace App\Service;
final class BroadcastWindow
{
    public static function read(string $path,string $hash):?array
    {
        if(!is_file($path))return null;
        $d=json_decode(file_get_contents($path),true,512,JSON_THROW_ON_ERROR);
        if(!is_array($d)||($d['scheduleHash']??null)!==$hash)return null;
        if(!is_int($d['start']??null)||$d['start']<1||!is_string($d['id']??null)||!preg_match('/^[a-f0-9]{32}$/D',$d['id']))throw new \RuntimeException('Index HLS invalide');
        $ds=$d['durations']??null;$bs=$d['discontinuities']??[];
        if(!is_array($ds)||!array_is_list($ds)||count($ds)<3||count($ds)>30000||!is_array($bs)||!array_is_list($bs))throw new \RuntimeException('Index HLS invalide');
        $total=0;foreach($ds as $v){if(!is_numeric($v)||!is_finite((float)$v)||$v<=0||$v>10)throw new \RuntimeException('Durée HLS invalide');$total+=(float)$v;}
        foreach($bs as $v)if(!is_int($v)||$v<1||$v>=count($ds))throw new \RuntimeException('Discontinuité invalide');
        if($total>86401)throw new \RuntimeException('Fenêtre excessive');
        $d['end']=$d['start']+$total;$d['readyAt']=$d['start']+array_sum(array_slice($ds,0,3));return $d;
    }
    public static function select(?array $active,?array $next,float $now):?array
    {
        if($next&&$now>=$next['readyAt']&&$now<$next['end']&&(!$active||$next['start']>$active['start']))return $next;
        if($active&&$now>=$active['readyAt']&&$now<$active['end'])return $active;
        return null;
    }
    public static function inspect(string $var,string $hash,float $now):array
    {
        $active=self::read($var.'/broadcast-index.json',$hash);$next=self::read($var.'/broadcast-next.json',$hash);
        $selected=self::select($active,$next,$now);
        $summary=fn($d)=>$d?['id'=>$d['id'],'start'=>$d['start'],'end'=>$d['end'],'readyAt'=>$d['readyAt'],'segments'=>count($d['durations'])]:null;
        $gap=$active&&$next?max(0,$next['readyAt']-$active['end']):null;
        return ['selected'=>$selected,'active'=>$summary($active),'queued'=>$summary($next),'gapSeconds'=>$gap,'remainingSeconds'=>$selected?max(0,$selected['end']-$now):0];
    }
}
