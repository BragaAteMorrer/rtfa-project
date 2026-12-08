<?php
require dirname(__DIR__).'/vendor/autoload.php';
use App\Service\WeeklyGrid;
$t=json_decode(file_get_contents(dirname(__DIR__).'/config/weekly-grid.json'),true,512,JSON_THROW_ON_ERROR);
$rows=WeeklyGrid::slots($t,'2026-12-18',7);
if(count($rows)!==86||$rows[0]['start']!=='2026-12-18T16:45:00+00:00'||$rows[1]['start']!=='2026-12-18T17:00:00+00:00')throw new RuntimeException('Weekly grid mismatch');
if(count(array_filter($rows,fn($e)=>$e['category']==='Information'))!==21)throw new RuntimeException('News count mismatch');
if(count(array_filter($rows,fn($e)=>$e['file']!==''))!==0)throw new RuntimeException('Unexpected media association');
$s=WeeklyGrid::slots($t,'2027-03-28',1);
if($s[1]['start']!=='2027-03-28T16:00:00+00:00')throw new RuntimeException('DST mismatch');
echo "Weekly grid tests OK\n";
