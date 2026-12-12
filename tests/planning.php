<?php
require dirname(__DIR__).'/src/Service/Planning.php';
use App\Service\Planning;
function check(bool $ok):void{if(!$ok)throw new RuntimeException('Assertion failed');}
$exists=fn($f)=>$f==='clip.mp4';
$settings=Planning::settings([],$exists);check($settings['guide']===60);
check(Planning::settings(['opening'=>'clip.mp4'],$exists)['opening']==='clip.mp4');
$slot=['title'=>'Journal','start'=>'2026-12-07T18:00:00+01:00','duration'=>900,'file'=>''];
check(Planning::slots([$slot],$exists)[0]['file']==='');
foreach([fn()=>Planning::settings(['fade'=>9],$exists),fn()=>Planning::slots([array_replace($slot,['file'=>'missing.mp4'])],$exists)] as $bad){try{$bad();throw new RuntimeException('Invalid input accepted');}catch(InvalidArgumentException){}}
echo "Planning tests OK\n";

$projects=['a'=>['name'=>'A'],'b'=>['name'=>'B']];
$rev=\App\Service\Planning::revision($projects['a']);
$global=\App\Service\Planning::revision($projects);
$projects['b']['name']='Changed';
if(!\App\Service\Planning::matchesRevision($projects,'a',['projectRevision'=>$rev]))throw new RuntimeException('Independent edit blocked');
if(\App\Service\Planning::matchesRevision($projects,'a',['revision'=>$global]))throw new RuntimeException('Stale legacy revision accepted');
$projects['a']['name']='Changed';
if(\App\Service\Planning::matchesRevision($projects,'a',['projectRevision'=>$rev]))throw new RuntimeException('Stale project accepted');
if(\App\Service\Planning::matchesRevision($projects,'missing',['projectRevision'=>$rev]))throw new RuntimeException('Missing project accepted');
