<?php
require dirname(__DIR__).'/src/Service/Advertising.php';
use App\Service\Advertising;
if(Advertising::validate([])!==['campaign'=>'','adWeight'=>1,'enabled'=>true])throw new RuntimeException('Default policy');
if(Advertising::validate(['campaign'=>' Test ','adWeight'=>4,'enabled'=>false])!==['campaign'=>'Test','adWeight'=>4,'enabled'=>false])throw new RuntimeException('Invalid normalized policy');
foreach([['adWeight'=>0],['adWeight'=>101],['enabled'=>'false'],['campaign'=>[]]] as $bad){
 try{Advertising::validate($bad);throw new RuntimeException('Invalid policy accepted');}catch(InvalidArgumentException){}
}
echo "Advertising tests OK\n";
