<?php
namespace App\Service;

final class Catalogue
{
    public static function validate(array $row, callable $exists): array
    {
        $id=strtoupper(trim((string)($row['id']??'')));
        if(!preg_match('/^TV-[A-Z0-9-]{1,36}$/D',$id))throw new \InvalidArgumentException('Identifiant TV-… invalide');
        $out=['id'=>$id];
        foreach(['title'=>200,'category'=>100,'format'=>100,'rights'=>200,'notes'=>4000] as $key=>$max){
            $value=$row[$key]??'';
            if(!is_string($value)||strlen($value)>$max)throw new \InvalidArgumentException('Champ catalogue invalide : '.$key);
            $out[$key]=trim($value);
        }
        if($out['title']==='')throw new \InvalidArgumentException('Titre obligatoire');
        $duration=$row['duration']??null;
        if($duration!==null&&$duration!==''){
            if(!is_numeric($duration)||!is_finite((float)$duration)||$duration<=0||$duration>86400)throw new \InvalidArgumentException('Durée invalide');
            $duration=(float)$duration;
        }else $duration=null;
        $file=$row['file']??'';
        if(!is_string($file)||($file!==''&&(!preg_match('/^[a-zA-Z0-9_-]+\.(webm|mp4|mkv|avi|mp3|wav|flac|ogg)$/D',$file)||!$exists($file))))throw new \InvalidArgumentException('Média absent');
        $out['duration']=$duration;$out['file']=$file;
        return $out;
    }
    public static function merge(array $old,array $rows,callable $exists): array
    {
        if(!array_is_list($rows)||count($rows)>2000)throw new \InvalidArgumentException('Import catalogue limité à 2000 fiches');
        $seen=[];
        foreach($rows as $row){
            if(!is_array($row))throw new \InvalidArgumentException('Fiche invalide');
            $item=self::validate($row,$exists);$id=$item['id'];
            if(isset($seen[$id]))throw new \InvalidArgumentException('Identifiant dupliqué : '.$id);
            $seen[$id]=true;
            if($item['file']===''&&!empty($old[$id]['file'])&&$exists($old[$id]['file']))$item['file']=$old[$id]['file'];
            $old[$id]=$item;
        }
        if(count($old)>5000)throw new \InvalidArgumentException('Catalogue limité à 5000 fiches');
        ksort($old);return $old;
    }
}
