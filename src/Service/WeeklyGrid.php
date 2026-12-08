<?php
namespace App\Service;
final class WeeklyGrid
{
    public static function slots(array $template,string $from,int $days):array{
        $zone=new \DateTimeZone('Europe/Paris');
        $date=\DateTimeImmutable::createFromFormat('!Y-m-d',$from,$zone);
        if(!$date||$date->format('Y-m-d')!==$from||$from<$template['effectiveFrom']||$days<1||$days>91)throw new \InvalidArgumentException('Période invalide (1 à 91 jours)');
        $out=[];
        for($i=0;$i<$days;$i++){
            $day=$date->modify("+$i days");$dow=(int)$day->format('N')-1;
            $rows=array_merge($template['common'],$dow<6?$template['monSat']:[],$template['days'][$dow]);
            foreach($rows as $r){
                [$time,$minutes,$id,$category,$title]=$r;
                $start=new \DateTimeImmutable($day->format('Y-m-d').' '.$time,$zone);
                $out[]=['title'=>$title,'start'=>$start->setTimezone(new \DateTimeZone('UTC'))->format('c'),'duration'=>$minutes*60,'category'=>$category,'catalogId'=>$id,'rights'=>'À vérifier','type'=>$r[5]??'program','file'=>''];
            }
        }
        usort($out,fn($a,$b)=>strcmp($a['start'],$b['start']));
        $end=-INF;
        foreach($out as $e){$start=strtotime($e['start']);if($start<$end)throw new \LogicException('Créneaux modèle superposés');$end=$start+$e['duration'];}
        return Planning::slots($out,fn()=>false);
    }
}
