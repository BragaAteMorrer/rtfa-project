<?php
namespace App\Controller;
use Symfony\Component\HttpFoundation\Response;

final class BroadcastController
{
    public function __invoke(): Response
    {
        $root=dirname(__DIR__,2);
        $headers=['Content-Type'=>'application/vnd.apple.mpegurl','Cache-Control'=>'no-store, max-age=0'];
        $index=$root.'/var/broadcast-index.json';
        try{
            if(!is_file($index))return new Response("#EXTM3U\n# RTFA: aucun conducteur HLS préparé\n",503,$headers);
            $data=json_decode(file_get_contents($index),true,512,JSON_THROW_ON_ERROR);
            $schedule=$root.'/var/schedule.json';
            $modeFile=$root.'/var/antenna-mode.json';
            $mode=is_file($modeFile)?json_decode(file_get_contents($modeFile),true,512,JSON_THROW_ON_ERROR):[];
            if(($mode['mode']??'auto')==='mire'||(($mode['mode']??'auto')==='manual'&&($mode['program']['end']??0)>microtime(true)))return new Response("#EXTM3U\n# RTFA: intervention antenne, flux HLS suspendu\n",503,$headers);
            $hash=is_file($schedule)?hash_file('sha256',$schedule):hash('sha256','[]');
            if(($data['scheduleHash']??null)!==$hash)return new Response("#EXTM3U\n# RTFA: conducteur modifié, préparation HLS requise\n",503,$headers);
            $nextFile=$root.'/var/broadcast-next.json';
            if(is_file($nextFile)){
                $next=json_decode(file_get_contents($nextFile),true,512,JSON_THROW_ON_ERROR);
                if(($next['scheduleHash']??null)===$hash&&is_int($next['start']??null)&&$next['start']>$data['start']&&is_array($next['durations']??null)&&count($next['durations'])>=3&&microtime(true)>=$next['start']+array_sum(array_slice($next['durations'],0,3))&&microtime(true)<$next['start']+array_sum($next['durations']))$data=$next;
            }
            $breaks=$data['discontinuities']??[];
            if(!is_array($breaks)||!array_is_list($breaks))throw new \RuntimeException('Index invalide');
            $start=$data['start']??null;$durations=$data['durations']??null;$id=$data['id']??null;
            if(!is_int($start)||!is_string($id)||!preg_match('/^[a-f0-9]{32}$/D',$id)||!is_array($durations)||!array_is_list($durations)||count($durations)>30000||!$durations)throw new \RuntimeException('Index invalide');
            $now=microtime(true);$elapsed=$now-$start;$cursor=0.0;$complete=0;$times=[];
            foreach($durations as $n=>$d){
                if(!is_numeric($d)||!is_finite((float)$d)||$d<=0||$d>10)throw new \RuntimeException('Durée invalide');
                $times[]=$cursor;$cursor+=(float)$d;
                if($cursor<=$elapsed)$complete=$n+1;
            }
            if($elapsed<0||$elapsed>=$cursor||$complete<3)return new Response("#EXTM3U\n# RTFA: hors fenêtre préparée\n",503,$headers);
            $first=max(0,$complete-8);$end=min($complete,count($durations));
            $lines=['#EXTM3U','#EXT-X-VERSION:3','#EXT-X-TARGETDURATION:10','#EXT-X-MEDIA-SEQUENCE:'.($start*10+$first),'#EXT-X-INDEPENDENT-SEGMENTS','#EXT-X-DISCONTINUITY-SEQUENCE:'.count(array_filter($breaks,fn($n)=>$n<$first))];
            for($i=$first;$i<$end;$i++){
                $file=sprintf('seg%06d.ts',$i);
                if(!is_file($root.'/public/broadcast/'.$id.'/'.$file))throw new \RuntimeException('Segment manquant');
                if(in_array($i,$breaks,true))$lines[]='#EXT-X-DISCONTINUITY';
                $lines[]='#EXT-X-PROGRAM-DATE-TIME:'.gmdate('Y-m-d\TH:i:s\Z',$start+(int)$times[$i]);
                $lines[]='#EXTINF:'.number_format((float)$durations[$i],6,'.','').',';
                $lines[]='/broadcast/'.$id.'/'.$file;
            }
            return new Response(implode("\n",$lines)."\n",200,$headers);
        }catch(\Throwable $e){error_log((string)$e);return new Response("#EXTM3U\n# RTFA: flux indisponible\n",503,$headers);}
    }
}
