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
        return ['campaign'=>trim($campaign),'adWeight'=>$weight,'enabled'=>$enabled];
    }
}
