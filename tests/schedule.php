<?php
require dirname(__DIR__).'/src/Service/Schedule.php';
use App\Service\Schedule;
function check(bool $ok):void{if(!$ok)throw new RuntimeException('Assertion failed');}
$e=['title'=>'Journal','file'=>'test.webm','start'=>'2026-12-02T20:00:00+01:00','duration'=>900];
$list=Schedule::validate([$e]);$t=strtotime($e['start']);
check(Schedule::current($list,$t,fn()=>true)['title']==='Journal');
check(Schedule::current($list,$t+900,fn()=>true)===null);
check(Schedule::current($list,$t-1,fn()=>true)===null);
check(Schedule::current($list,$t,fn()=>false)===null);
foreach([[$e,$e],[array_replace($e,['file'=>'../secret.webm'])],[array_replace($e,['duration'=>0])]] as $bad){try{Schedule::validate($bad);throw new RuntimeException('Invalid input accepted');}catch(InvalidArgumentException){}}
echo "Schedule tests OK\n";
