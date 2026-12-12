<?php
require dirname(__DIR__).'/src/Service/Collaboration.php';
use App\Service\Collaboration as C;
$a=C::acquire([],'p','a','Alice',100);
if(C::permits($a,'p','b',101)||!C::permits($a,'p','a',101)||!C::permits($a,'q','b',101))throw new RuntimeException('Lease isolation');
if(!C::permits($a,'p','b',220))throw new RuntimeException('Lease expiry');
if(C::release($a,'p','b',101)!==$a||C::release($a,'p','a',101)!==[])throw new RuntimeException('Lease release');
try{C::acquire($a,'p','b','Bob',101);throw new RuntimeException('Conflict accepted');}catch(DomainException){}
echo "Collaboration tests OK\n";
