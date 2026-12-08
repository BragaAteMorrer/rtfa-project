<?php
require dirname(__DIR__).'/vendor/autoload.php';
use App\Service\WeeklyGrid;
$t=json_decode(file_get_contents(dirname(__DIR__).'/config/weekly-grid.json'),true,512,JSON_THROW_ON_ERROR);
$rows=WeeklyGrid::slots($t,'2026-12-18',7);
if(count($rows)!==83||$rows[0]['start']!=='2026-12-18T16:45:00+00:00'||$rows[1]['start']!=='2026-12-18T17:00:00+00:00')throw new RuntimeException('Weekly grid mismatch');
if(count(array_filter($rows,fn($e)=>$e['category']==='Information'))!==21)throw new RuntimeException('News count mismatch');
if(count(array_filter($rows,fn($e)=>$e['file']!==''))!==0)throw new RuntimeException('Unexpected media association');
$s=WeeklyGrid::slots($t,'2027-03-28',1);
if($s[1]['start']!=='2027-03-28T16:00:00+00:00')throw new RuntimeException('DST mismatch');
$week=WeeklyGrid::slots($t,'2026-12-21',7);
$zone=new DateTimeZone('Europe/Paris');
$expected=['H','Starsky et Hutch','Jukebox','Starsky et Hutch','H','Jukebox','Variétés françaises'];
$prime=['Les Nuls, l\'émission','Inspecteur Derrick','Sport — à définir','Documentaire armée française','Cinéma — Comédie','Cinéma — Action / Militaire','Cinéma — Classiques / Histoire'];
$lookup=[];
foreach($week as $e){
    $local=(new DateTimeImmutable($e['start']))->setTimezone($zone);
    $lookup[(int)$local->format('N')][$local->format('H:i')]=$e;
    if($e['category']==='Jeux télévisés'||$e['title']==='Papa Schultz')throw new RuntimeException('Old programme retained');
}
foreach($expected as $i=>$title){
    $day=$i+1;$slots=$lookup[$day];$late=in_array($day,[2,4],true);
    if(($slots['20:15']['title']??null)!==$title||($slots[$late?'21:10':'21:00']['title']??null)!==$prime[$i])throw new RuntimeException('Evening grid mismatch');
    if($day<=6&&($slots['19:30']['title']??null)!=='Nicky Larson')throw new RuntimeException('Nicky Larson changed');
    foreach(['18:00','20:00','23:00'] as $time)if(($slots[$time]['category']??null)!=='Information')throw new RuntimeException('News time changed');
    if($late&&($slots['20:15']['duration']!==3300||$slots['22:25']['duration']!==2100))throw new RuntimeException('Late prime duration mismatch');
}
echo "Weekly grid tests OK\n";
