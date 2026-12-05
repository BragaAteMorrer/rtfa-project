<?php
require dirname(__DIR__).'/src/Service/Production.php';
require dirname(__DIR__).'/src/Service/Schedule.php';
use App\Service\Production;
use App\Service\Schedule;
$catalogue=['TV-1'=>['title'=>'Jukebox']];
$exists=fn($f)=>$f==='song.mp3';
$p=['catalogId'=>'TV-1','title'=>'Épisode 1','season'=>1,'episode'=>1,'status'=>'approved','file'=>'song.mp3'];
if(Production::validate($p,$catalogue,$exists)['status']!=='approved')throw new RuntimeException('Approval failed');
foreach([['file'=>''],['catalogId'=>'TV-2'],['shootDate'=>'2026-02-31']] as $bad){
 try{Production::validate(array_replace($p,$bad),$catalogue,$exists);throw new RuntimeException('Invalid production accepted');}catch(InvalidArgumentException){}
}
$e=Schedule::validate([['title'=>'Song','file'=>'song.mp3','start'=>'2026-12-07T18:00:00+01:00','duration'=>180]]);
if(Schedule::current($e,strtotime($e[0]['start']),$exists)['kind']!=='audio')throw new RuntimeException('Audio schedule failed');
echo "Production and audio tests OK\n";

$mkv=Schedule::validate([['title'=>'Film','file'=>'film.mkv','start'=>'2026-12-07T21:00:00+01:00','duration'=>5400]]);
if(Schedule::current($mkv,strtotime($mkv[0]['start']),fn($f)=>$f==='film.mkv')['kind']!=='video')throw new RuntimeException('MKV schedule failed');
