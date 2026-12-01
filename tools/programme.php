<?php
require dirname(__DIR__).'/src/Service/Schedule.php';
use App\Service\Schedule;
$root=dirname(__DIR__);
try {
    if($argc!==2)throw new InvalidArgumentException('Usage: php tools/programme.php conducteur.json');
    $data=json_decode(file_get_contents($argv[1]),true,512,JSON_THROW_ON_ERROR);
    if(!is_array($data)||!array_is_list($data))throw new InvalidArgumentException('Liste attendue');
    $data=Schedule::validate($data);
    foreach($data as $e)if(!is_file($root.'/public/media/'.$e['file']))throw new InvalidArgumentException('Média manquant : '.$e['file']);
    Schedule::save($root.'/var/schedule.json',$data);
    echo count($data)." programmes publiés\n";
} catch(Throwable $e){fwrite(STDERR,$e->getMessage()."\n");exit(1);}
