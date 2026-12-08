<?php
namespace App\Controller;
use App\Service\Schedule;
use App\Service\WeeklyGrid;
use Symfony\Component\HttpFoundation\JsonResponse;
final class ProgrammeController
{
    public function __invoke(): JsonResponse
    {
        try {
            $root=dirname(__DIR__,2);$now=time();
            $entries=Schedule::read($root.'/var/schedule.json');
            $template=json_decode(file_get_contents($root.'/config/weekly-grid.json'),true,512,JSON_THROW_ON_ERROR);
            $today=(new \DateTimeImmutable('now',new \DateTimeZone('Europe/Paris')))->format('Y-m-d');
            $from=max($today,$template['effectiveFrom']);
            $planned=WeeklyGrid::slots($template,$from,14);
            $limit=max($now,strtotime($from.' Europe/Paris'))+14*86400;
            $out=[];
            foreach($entries as $e){
                $start=strtotime($e['start']);
                if($start+$e['duration']>$now&&$start<$limit)$out[]=['title'=>$e['title'],'start'=>$e['start'],'duration'=>$e['duration'],'status'=>'published'];
            }
            foreach($planned as $e){
                $start=strtotime($e['start']);$end=$start+$e['duration'];
                if($end<=$now||$start>=$limit)continue;
                $covered=false;
                foreach($entries as $actual){$a=strtotime($actual['start']);if($a<$end&&$a+$actual['duration']>$start){$covered=true;break;}}
                if(!$covered)$out[]=['title'=>preg_replace('/\s+— (?:à fournir|à sélectionner)$/u','',$e['title']),'start'=>$e['start'],'duration'=>$e['duration'],'status'=>'planned'];
            }
            usort($out,fn($a,$b)=>strcmp($a['start'],$b['start']));
            return new JsonResponse(['programmes'=>$out,'planningFrom'=>$template['effectiveFrom']],200,['Cache-Control'=>'no-store']);
        }catch(\Throwable $e){error_log((string)$e);return new JsonResponse(['programmes'=>[]],503,['Cache-Control'=>'no-store']);}
    }
}
