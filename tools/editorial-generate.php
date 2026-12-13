<?php
// Generate a private, reviewable rolling proposal. Never modify published schedule.
if(PHP_SAPI!=='cli')exit(1);
require dirname(__DIR__).'/vendor/autoload.php';
use App\Service\{WeeklyGrid,Planning,Schedule,MediaPlayback};
$root=dirname(__DIR__);
try{
 $opts=getopt('', ['from:', 'days:', 'node:', 'root:']);
 $base=$opts['root']??$root;
 $var=$base.'/var';$media=$base.'/public/media';
 $read=static function(string $name)use($var):array{
  $path=$var.'/'.$name.'.json';if(!is_file($path))return [];
  $data=json_decode(file_get_contents($path),true,512,JSON_THROW_ON_ERROR);
  if(!is_array($data))throw new RuntimeException('Invalid '.$name);return $data;
 };
 $lock=fopen($var.'/regie.lock','c+');if(!$lock||!flock($lock,LOCK_SH))throw new RuntimeException('Cannot lock');
 try{
  $template=json_decode(file_get_contents($root.'/config/weekly-grid.json'),true,512,JSON_THROW_ON_ERROR);
  $tomorrow=(new DateTimeImmutable('tomorrow',new DateTimeZone('Europe/Paris')))->format('Y-m-d');
  $from=$opts['from']??max($tomorrow,$template['effectiveFrom']);$days=filter_var($opts['days']??7,FILTER_VALIDATE_INT);
  if(!is_string($from)||$from<$tomorrow||$days===false||$days<1||$days>14)throw new RuntimeException('Future dates only; 1–14 days');
  $published=Schedule::read($var.'/schedule.json');$catalogue=array_values($read('catalogue'));$episodes=array_values($read('production'));
  $library=[];foreach($read('library') as $file=>$m){
   if(!preg_match('/^[a-zA-Z0-9_-]+\.(mp4|webm|mkv|avi|mp3|wav|flac|ogg)$/D',$file)||MediaPlayback::isDerivative($file)||!is_file($media.'/'.$file)||!is_numeric($m['duration']??null))continue;
   $library[]=array_merge($m,['file'=>$file,'duration'=>(float)$m['duration'],'adEnabled'=>$m['advertising']['enabled']??true,'adWeight'=>$m['advertising']['adWeight']??1,'adPolicy'=>$m['advertising']??[]]);
  }
  $settings=Planning::settings($read('traffic-profile'),fn($f)=>is_file($media.'/'.$f));
  $slots=WeeklyGrid::slots($template,$from,$days);
  $zone=new DateTimeZone('Europe/Paris');$occupied=[];
  foreach($published as $e){
   $start=(new DateTimeImmutable($e['start']))->setTimezone($zone);$end=(new DateTimeImmutable('@'.(int)ceil(strtotime($e['start'])+$e['duration']-1)))->setTimezone($zone);
   for($d=$start->setTime(0,0);$d<=$end;$d=$d->modify('+1 day'))$occupied[$d->format('Y-m-d')]=true;
  }
  $slots=array_values(array_filter($slots,fn($s)=>!isset($occupied[(new DateTimeImmutable($s['start']))->setTimezone($zone)->format('Y-m-d')])));
  $input=['slots'=>$slots,'episodes'=>$episodes,'media'=>$library,'catalogue'=>$catalogue,'published'=>$published,'settings'=>$settings,'observed'=>array_values($read('airlog')),'options'=>['reruns'=>false,'repeatSeries'=>false]];
  $baseRevision=hash('sha256',json_encode($published,JSON_THROW_ON_ERROR));
 }finally{flock($lock,LOCK_UN);fclose($lock);}
 if(!$slots){echo "No unoccupied future days\n";exit(0);}
 $proc=proc_open([$opts['node']??'node',$root.'/tools/editorial-compile.cjs'],[['pipe','r'],['pipe','w'],['file','php://stderr','w']],$pipes);
 if(!is_resource($proc))throw new RuntimeException('Node unavailable');
 fwrite($pipes[0],json_encode($input,JSON_THROW_ON_ERROR));fclose($pipes[0]);$raw=stream_get_contents($pipes[1]);fclose($pipes[1]);
 if(proc_close($proc)!==0)throw new RuntimeException('Compiler failed');
 $result=json_decode($raw,true,512,JSON_THROW_ON_ERROR);
 $candidate=array_values(array_filter($result['entries'],fn($e)=>$e['file']!=='@missing'));
 $candidate=Schedule::validate(array_merge($published,$candidate));
 $proposal=['generatedAt'=>gmdate('c'),'from'=>$from,'days'=>$days,'baseRevision'=>$baseRevision,'ready'=>!$result['missing'],'missing'=>$result['missing'],'notes'=>$result['notes'],'slots'=>$result['slots'],'entries'=>$candidate];
 $tmp=tempnam($var,'editorial-');if($tmp===false)throw new RuntimeException('Cannot create proposal');
 try{chmod($tmp,0600);if(file_put_contents($tmp,json_encode($proposal,JSON_THROW_ON_ERROR|JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE))===false||!rename($tmp,$var.'/editorial-proposal.json'))throw new RuntimeException('Cannot save proposal');}finally{if(is_file($tmp))unlink($tmp);}
 echo count($result['entries'])." proposed elements; ".count($result['missing'])." missing; no publication\n";
}catch(Throwable $e){fwrite(STDERR,$e->getMessage()."\n");exit(1);}
