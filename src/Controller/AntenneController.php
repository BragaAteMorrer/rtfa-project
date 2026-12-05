<?php
namespace App\Controller;
use App\Service\Schedule;
use Symfony\Component\HttpFoundation\JsonResponse;
final class AntenneController
{
    public function __invoke(): JsonResponse
    {
        $now=microtime(true);$root=dirname(__DIR__,2);$var=$root.'/var';
        $read=static fn($name)=>is_file($var.'/'.$name)?json_decode(file_get_contents($var.'/'.$name),true,512,JSON_THROW_ON_ERROR):[];
        try {
            $control=$read('antenna-mode.json');
            $mode=$control['mode']??'auto';
            $branding=$read('branding.json');
            $entries=Schedule::read($var.'/schedule.json');
            $exists=fn($file)=>is_file($root.'/public/media/'.$file);
            $program=Schedule::current($entries,$now,$exists);
            if($mode==='mire')$program=null;
            elseif($mode==='manual'){
                $manual=$control['program']??null;
                if(is_array($manual)&&$now<$manual['end']&&$exists($manual['file'])){
                    $program=['title'=>$manual['title'],'url'=>'/media/'.$manual['file'],'start'=>$manual['start'],'end'=>$manual['end']];
                }else $mode='auto';
            }else $mode='auto';
            $next=null;
            foreach($entries as $e){
                $start=strtotime($e['start']);
                if($start>$now&&$exists($e['file'])){
                    $next=['title'=>$e['title'],'url'=>'/media/'.$e['file'],'start'=>$start,'end'=>$start+$e['duration'],'offset'=>$e['offset']??0,'fade'=>$e['fade']??0];break;
                }
            }
            return new JsonResponse(['serverTime'=>$now,'program'=>$program,'mode'=>$mode,'next'=>$next,'branding'=>$branding],200,['Cache-Control'=>'no-store']);
        }catch(\Throwable $e){
            error_log((string)$e);
            return new JsonResponse(['serverTime'=>$now,'program'=>null],503,['Cache-Control'=>'no-store']);
        }
    }
}
