<?php
if(PHP_SAPI!=='cli')exit(1);
$root=dirname(__DIR__);
require $root.'/vendor/autoload.php';
use App\Service\WeeklyGrid;
use App\Service\Planning;
use App\Service\Schedule;
$var=$root.'/var';
$lock=fopen($var.'/regie.lock','c+');
if(!$lock||!flock($lock,LOCK_EX)){fwrite(STDERR,"Grid storage unavailable\n");exit(1);}
try{
 $id=substr(hash('sha256','rtfa-weekly-grid-2026-12-18-v1'),0,24);
 $marker=$var.'/weekly-grid-seeded-v1';
 if(is_file($marker)){echo "Weekly grid already seeded\n";exit(0);}
 $path=$var.'/planning.json';
 $projects=is_file($path)?json_decode(file_get_contents($path),true,512,JSON_THROW_ON_ERROR):[];
 if(!is_array($projects))throw new RuntimeException('Invalid projects');
 if(!isset($projects[$id])){
  if(count($projects)>=30)throw new RuntimeException('Project limit reached: seed skipped');
  $template=json_decode(file_get_contents($root.'/config/weekly-grid.json'),true,512,JSON_THROW_ON_ERROR);
  $profile=is_file($var.'/traffic-profile.json')?json_decode(file_get_contents($var.'/traffic-profile.json'),true,512,JSON_THROW_ON_ERROR):[];
  $settings=Planning::settings($profile,fn($f)=>is_file($root.'/public/media/'.$f));
  $entries=Schedule::read($var.'/schedule.json');
  $slots=WeeklyGrid::slots($template,'2026-12-18',87);
  $projects[$id]=['id'=>$id,'name'=>'RTFA — 18 décembre 2026 au 14 mars 2027','slots'=>$slots,'entries'=>$entries,'settings'=>$settings,'baseRevision'=>hash('sha256',json_encode($entries,JSON_THROW_ON_ERROR)),'updated'=>gmdate('c')];
  $tmp=tempnam($var,'weekly-');
  try{if(file_put_contents($tmp,json_encode($projects,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT))===false||!rename($tmp,$path))throw new RuntimeException('Cannot write project');}finally{if(is_file($tmp))unlink($tmp);}
  echo "Weekly grid project created: ".count($slots)." slots, no publication\n";
 }
 if(file_put_contents($marker,gmdate('c'))===false)throw new RuntimeException('Cannot save seed marker');
}catch(Throwable $e){fwrite(STDERR,$e->getMessage()."\n");exit(1);}finally{flock($lock,LOCK_UN);fclose($lock);}
