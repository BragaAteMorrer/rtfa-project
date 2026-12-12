<?php
namespace App\Service;
final class Collaboration
{
    public const TTL=120;
    public static function active(array $rows,int $now):array
    {
        return array_filter($rows,fn($r)=>is_array($r)&&($r['expires']??0)>$now);
    }
    public static function permits(array $leases,string $id,string $owner,int $now):bool
    {
        $lease=self::active($leases,$now)[$id]??null;
        return $lease===null||($lease['owner']??null)===$owner;
    }
    public static function acquire(array $leases,string $id,string $owner,string $name,int $now):array
    {
        $leases=self::active($leases,$now);
        if(!self::permits($leases,$id,$owner,$now))throw new \DomainException('Projet réservé par un autre opérateur');
        $leases[$id]=['owner'=>$owner,'name'=>$name,'expires'=>$now+self::TTL];
        return $leases;
    }
    public static function release(array $leases,string $id,string $owner,int $now):array
    {
        $leases=self::active($leases,$now);
        if(($leases[$id]['owner']??null)===$owner)unset($leases[$id]);
        return $leases;
    }
}
