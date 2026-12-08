<?php
// CLI only. No account records, credentials, scripts, session IDs or private paths.
if(PHP_SAPI!=='cli')exit(1);
$root=dirname(__DIR__);$var=$root.'/var';
$lock=fopen($var.'/regie.lock','c+');
if(!$lock||!flock($lock,LOCK_SH)){fwrite(STDERR,"Storage unavailable\n");exit(1);}
try{
 $read=static function(string $name)use($var):array{
  $path=$var.'/'.$name.'.json';
  if(!is_file($path))return [];
  $data=json_decode(file_get_contents($path),true,512,JSON_THROW_ON_ERROR);
  if(!is_array($data))throw new RuntimeException('Invalid operational data');
  return $data;
 };
 $schedule=$read('schedule');$library=$read('library');$catalogue=$read('catalogue');$projects=$read('planning');$production=$read('production');
 $files=[];foreach(glob($root.'/public/media/*.{mp4,webm,mkv,avi,mp3,wav,flac,ogg}',GLOB_BRACE)?:[] as $path){
  $file=basename($path);if(!is_file($path)||!preg_match('/^[a-zA-Z0-9_-]+\.(mp4|webm|mkv|avi|mp3|wav|flac|ogg)$/D',$file))continue;
  $files[$file]=['file'=>$file,'title'=>$library[$file]['title']??$file,'category'=>$library[$file]['category']??'Autre','duration'=>$library[$file]['duration']??null,'bytes'=>filesize($path)];
 }
 $issues=[];$last=null;
 foreach($schedule as $e){
  $start=strtotime($e['start']);$end=$start+$e['duration'];
  if($last!==null&&$start<$last)$issues[]=['type'=>'overlap','title'=>$e['title'],'start'=>$e['start']];
  $last=$end;
  if(in_array($e['file'],['@clock','@guide','@blue'],true))continue;
  if(!isset($files[$e['file']]))$issues[]=['type'=>'missing','title'=>$e['title'],'file'=>$e['file']];
  elseif(!is_numeric($files[$e['file']]['duration'])||$files[$e['file']]['duration']<($e['offset']??0)+$e['duration'])$issues[]=['type'=>'duration','title'=>$e['title'],'file'=>$e['file']];
 }
 $report=['generatedAt'=>gmdate('c'),'release'=>is_file($root.'/public/release.txt')?trim(file_get_contents($root.'/public/release.txt')):null,'counts'=>['schedule'=>count($schedule),'media'=>count($files),'catalogue'=>count($catalogue),'projects'=>count($projects),'production'=>count($production)],'mediaBytes'=>array_sum(array_column($files,'bytes')),'issues'=>$issues,'media'=>array_values($files),'schedule'=>array_map(fn($e)=>array_intersect_key($e,array_flip(['file','title','start','duration','offset','fade','hideLogo'])),$schedule),'projects'=>array_values(array_map(fn($p)=>['name'=>$p['name']??'','slots'=>count($p['slots']??[]),'entries'=>count($p['entries']??[])],$projects)),'catalogue'=>array_values(array_map(fn($e)=>array_intersect_key($e,array_flip(['id','title','category','rights','duration','file'])),$catalogue)),'productionStatus'=>array_count_values(array_map(fn($e)=>$e['status']??'unknown',$production))];
 echo json_encode($report,JSON_THROW_ON_ERROR|JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE)."\n";
}catch(Throwable $e){fwrite(STDERR,"Operational report failed\n");exit(1);}finally{flock($lock,LOCK_UN);fclose($lock);}
