<?php
require dirname(__DIR__).'/src/Service/MediaAnalysis.php';
use App\Service\MediaAnalysis;
$v=['bytes'=>100,'duration'=>10,'videoCodec'=>'h264','audioCodec'=>'aac','pixelFormat'=>'yuv420p','width'=>1280,'height'=>720,'fps'=>25,'bitrate'=>1000000,'channels'=>2,'sampleRate'=>48000,'quality'=>['waveform'=>[0,0.5,1],'silences'=>[[0,1]],'blackouts'=>[[2,3]],'loudness'=>['integrated'=>-23,'truePeak'=>-1,'range'=>5]]];
if(MediaAnalysis::probe($v,100)['quality']['waveform']!==[0.0,0.5,1.0])throw new RuntimeException('Invalid waveform');
if(MediaAnalysis::markers([5,2,5],10)!==[2,5])throw new RuntimeException('Invalid marker ordering');
foreach([fn()=>MediaAnalysis::probe($v,101),fn()=>MediaAnalysis::probe(array_replace($v,['quality'=>['waveform'=>[2]]]),100),fn()=>MediaAnalysis::markers([10],10)] as $bad){
 try{$bad();throw new RuntimeException('Invalid input accepted');}catch(InvalidArgumentException){}
}
echo "Media analysis tests OK\n";
