<?php
require __DIR__.'/../src/Service/AirLog.php';
use App\Service\AirLog;
$dir=sys_get_temp_dir().'/rtfa-airlog-'.bin2hex(random_bytes(8));mkdir($dir,0700);
try{
 $p=['title'=>'Spot','url'=>'/media/spot.mp4','kind'=>'video','start'=>1000,'end'=>1300];
 $lib=['spot.mp4'=>['category'=>'Publicité']];
 AirLog::observe($dir,$p,'auto',1001,$lib);
 AirLog::observe($dir,$p,'auto',1002,$lib);
 AirLog::observe($dir,$p,'auto',1062,$lib);
 $rows=AirLog::read($dir);
 if(count($rows)!==1||$rows[0]['samples']!==2||$rows[0]['category']!=='Publicité')throw new RuntimeException('Deduplication failed');
 AirLog::observe($dir,$p,'auto',1250,$lib);
 AirLog::observe($dir,null,'mire',1300,$lib);
 $rows=AirLog::read($dir);
 if(count($rows)!==3||$rows[2]['kind']!=='mire')throw new RuntimeException('Gap or mode handling failed');
 echo "AirLog tests OK\n";
}finally{foreach(glob($dir.'/*') as $f)unlink($f);rmdir($dir);}
