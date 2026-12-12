<?php
require __DIR__.'/../src/Service/BroadcastWindow.php';
use App\Service\BroadcastWindow;
$dir=sys_get_temp_dir().'/rtfa-window-'.bin2hex(random_bytes(6));mkdir($dir,0700);
function checkWindow($ok){if(!$ok)throw new RuntimeException('HLS window regression');}
try{
 $hash=str_repeat('a',64);
 $a=['id'=>str_repeat('b',32),'scheduleHash'=>$hash,'start'=>1000,'durations'=>array_fill(0,20,6),'discontinuities'=>[]];
 $b=$a;$b['id']=str_repeat('c',32);$b['start']=1090;
 file_put_contents($dir.'/broadcast-index.json',json_encode($a));
 file_put_contents($dir.'/broadcast-next.json',json_encode($b));
 $s=BroadcastWindow::inspect($dir,$hash,1100);checkWindow($s['selected']['id']===$a['id']);checkWindow($s['gapSeconds']===0);
 $s=BroadcastWindow::inspect($dir,$hash,1108);checkWindow($s['selected']['id']===$b['id']);
 $a['scheduleHash']='old';file_put_contents($dir.'/broadcast-index.json',json_encode($a));
 $s=BroadcastWindow::inspect($dir,$hash,1108);checkWindow($s['selected']['id']===$b['id']);
 checkWindow(BroadcastWindow::inspect($dir,'other',1108)['selected']===null);
 checkWindow(BroadcastWindow::inspect($dir,$hash,1300)['selected']===null);
 checkWindow(BroadcastWindow::inspect($dir,$hash,1000)['selected']===null);
 echo "HLS window tests OK\n";
}finally{foreach(glob($dir.'/*') as $f)unlink($f);rmdir($dir);}
