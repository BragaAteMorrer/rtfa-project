<?php
namespace App\Controller;
use App\Service\Schedule;
use Symfony\Component\HttpFoundation\JsonResponse;
final class AntenneController
{
    public function __invoke(): JsonResponse
    {
        $now=microtime(true);$root=dirname(__DIR__,2);
        try{$modePath=$root.'/var/antenna-mode.json';$mode=is_file($modePath)?(json_decode(file_get_contents($modePath),true,512,JSON_THROW_ON_ERROR)['mode']??'auto'):'auto';if($mode==='mire')return new JsonResponse(['serverTime'=>$now,'program'=>null,'mode'=>'mire'],200,['Cache-Control'=>'no-store']);$entries=Schedule::read($root.'/var/schedule.json');$program=Schedule::current($entries,$now,fn($file)=>is_file($root.'/public/media/'.$file));}
        catch(\Throwable){return new JsonResponse(['serverTime'=>$now,'program'=>null],503,['Cache-Control'=>'no-store']);}
        return new JsonResponse(['serverTime'=>$now,'program'=>$program,'mode'=>'auto'],200,['Cache-Control'=>'no-store']);
    }
}
