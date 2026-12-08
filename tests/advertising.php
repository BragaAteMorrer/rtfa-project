<?php
require dirname(__DIR__).'/src/Service/Advertising.php';
use App\Service\Advertising;
if(Advertising::validate([])!==['campaign'=>'','adWeight'=>1,'enabled'=>true,'from'=>'','until'=>'','startTime'=>'','endTime'=>'','minSpacing'=>0])throw new RuntimeException('Default policy');
if(Advertising::validate(['campaign'=>' Test ','adWeight'=>4,'enabled'=>false])!==['campaign'=>'Test','adWeight'=>4,'enabled'=>false,'from'=>'','until'=>'','startTime'=>'','endTime'=>'','minSpacing'=>0])throw new RuntimeException('Invalid normalized policy');
foreach([['adWeight'=>0],['adWeight'=>101],['enabled'=>'false'],['campaign'=>[]],['from'=>'2026-02-30'],['from'=>'2026-12-09','until'=>'2026-12-08'],['startTime'=>'25:00'],['startTime'=>'18:00'],['minSpacing'=>-1]] as $bad){
 try{Advertising::validate($bad);throw new RuntimeException('Invalid policy accepted');}catch(InvalidArgumentException){}
}
echo "Advertising tests OK\n";
