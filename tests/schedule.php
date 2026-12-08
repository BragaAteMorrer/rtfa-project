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

$guide=['file'=>'@guide','title'=>'Présentation','start'=>gmdate('c',$t-75),'duration'=>60,'lines'=>[['time'=>'20:00','title'=>'Journal']]];
$clock=['file'=>'@clock','title'=>'Horloge','start'=>gmdate('c',$t-15),'duration'=>15];
$continuity=Schedule::validate([$guide,$clock,$e]);
check(Schedule::current($continuity,$t-75,fn()=>false)['kind']==='guide');
check(Schedule::current($continuity,$t-15,fn()=>false)['kind']==='clock');
check(Schedule::current($continuity,$t-0.01,fn()=>false)['kind']==='clock');
check(Schedule::current($continuity,$t,fn()=>true)['kind']==='video');
check(Schedule::current($continuity,$t-75,fn()=>false)['lines'][0]['time']==='20:00');
$edit=Schedule::validate([array_replace($e,['offset'=>120,'fade'=>1])]);
check(Schedule::current($edit,$t,fn()=>true)['offset']===120.0);
foreach([array_replace($guide,['lines'=>[]]),array_replace($guide,['lines'=>[['time'=>'24:01','title'=>'Invalid']]]),array_replace($e,['fade'=>6]),array_replace($e,['offset'=>-1])] as $bad){
 try{Schedule::validate([$bad]);throw new RuntimeException('Invalid continuity input accepted');}catch(InvalidArgumentException){}
}
echo "Continuity boundary tests OK\n";

$blue=\App\Service\Schedule::validate([['file'=>'@blue','title'=>'Écran bleu','start'=>'2026-12-18T18:00:00Z','duration'=>2]]);if(\App\Service\Schedule::describe($blue[0])['kind']!=='blue'||!$blue[0]['hideLogo'])throw new RuntimeException('Blue separator invalid');

check(Schedule::validate([array_replace($e,['file'=>'episode.avi'])])[0]['file']==='episode.avi');
