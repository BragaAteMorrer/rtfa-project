<?php
namespace App\Service;
final class Advertising
{
    public const CATEGORIES=['Publicité','Autopromotion','Sponsoring','Bande-annonce','Interlude'];
    public static function validate(array $row):array
    {
        $campaign=$row['campaign']??'';
        $weight=filter_var($row['adWeight']??1,FILTER_VALIDATE_INT);
        $enabled=$row['enabled']??true;
        if(!is_string($campaign)||strlen($campaign)>120||$weight===false||$weight<1||$weight>100||!is_bool($enabled))throw new \InvalidArgumentException('Campagne publicitaire invalide');
        $from=$row['from']??'';$until=$row['until']??'';
        foreach([$from,$until] as $date)if(!is_string($date)||($date!==''&&(!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$date)||!checkdate((int)substr($date,5,2),(int)substr($date,8,2),(int)substr($date,0,4)))))throw new \InvalidArgumentException('Date de campagne invalide');
        if($from!==''&&$until!==''&&$from>$until)throw new \InvalidArgumentException('Dates de campagne inversées');
        $start=$row['startTime']??'';$end=$row['endTime']??'';
        foreach([$start,$end] as $time)if(!is_string($time)||($time!==''&&!preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D',$time)))throw new \InvalidArgumentException('Horaire publicitaire invalide');
        if(($start==='')!==($end==='')||($start!==''&&$start===$end))throw new \InvalidArgumentException('Plage horaire invalide');
        $spacing=filter_var($row['minSpacing']??0,FILTER_VALIDATE_INT);
        if($spacing===false||$spacing<0||$spacing>86400)throw new \InvalidArgumentException('Espacement publicitaire invalide');
        return ['campaign'=>trim($campaign),'adWeight'=>$weight,'enabled'=>$enabled,'from'=>$from,'until'=>$until,'startTime'=>$start,'endTime'=>$end,'minSpacing'=>$spacing];
    }
}
