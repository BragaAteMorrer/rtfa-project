<?php
namespace App\Controller;
use App\Service\Schedule;
use Symfony\Component\HttpFoundation\JsonResponse;
final class ProgrammeController
{
    public function __invoke(): JsonResponse
    {
        try{$now=time();$entries=Schedule::read(dirname(__DIR__,2).'/var/schedule.json');$out=[];
        foreach($entries as $e){$start=strtotime($e['start']);if($start+$e['duration']>$now&&$start<$now+604800)$out[]=['title'=>$e['title'],'start'=>$e['start'],'duration'=>$e['duration']];}
        return new JsonResponse(['programmes'=>$out],200,['Cache-Control'=>'no-store']);}
        catch(\Throwable){return new JsonResponse(['programmes'=>[]],503,['Cache-Control'=>'no-store']);}
    }
}
