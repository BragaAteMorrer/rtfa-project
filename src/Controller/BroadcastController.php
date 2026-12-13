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
            $schedule=$root.'/var/schedule.json';
            $modeFile=$root.'/var/antenna-mode.json';
            $mode=is_file($modeFile)?json_decode(file_get_contents($modeFile),true,512,JSON_THROW_ON_ERROR):[];
            if(($mode['mode']??'auto')==='mire'||(($mode['mode']??'auto')==='manual'&&($mode['program']['end']??0)>microtime(true)))return new Response("#EXTM3U\n# RTFA: intervention antenne, flux HLS suspendu\n",503,$headers);
            $raw=is_file($schedule)?file_get_contents($schedule):'[]';
            if($raw===false)throw new \RuntimeException('Conducteur illisible');
            $hash=hash('sha256',$raw);
            $entries=json_decode($raw,true,512,JSON_THROW_ON_ERROR);
            if(!is_array($entries)||!array_is_list($entries))throw new \RuntimeException('Conducteur invalide');
            $windows=\App\Service\BroadcastWindow::inspect($root.'/var',$hash,microtime(true),$entries);
            $data=$windows['selected'];
            if(!$data)return new Response("#EXTM3U\n# RTFA: aucune fenêtre valide pour ce conducteur\n",503,$headers+['Retry-After'=>'10']);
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
