<?php
namespace App\Service;
final class Production
{
    public static function validate(array $v,array $catalogue,callable $exists):array
    {
        $out=[];
        foreach(['catalogId'=>40,'title'=>200,'responsible'=>100,'location'=>200,'notes'=>8000,'file'=>100] as $k=>$max){
            $s=$v[$k]??'';if(!is_string($s)||strlen($s)>$max)throw new \InvalidArgumentException('Champ invalide : '.$k);$out[$k]=trim($s);
        }
        if($out['title']===''||!isset($catalogue[$out['catalogId']]))throw new \InvalidArgumentException('Choisir une émission du catalogue et un titre');
        foreach(['season','episode'] as $k){$n=filter_var($v[$k]??1,FILTER_VALIDATE_INT);if($n===false||$n<1||$n>9999)throw new \InvalidArgumentException('Numéro invalide');$out[$k]=$n;}
        foreach(['shootDate','dueDate'] as $k){$s=$v[$k]??'';if(!is_string($s)||($s!==''&&(!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D',$s,$m)||!checkdate((int)$m[2],(int)$m[3],(int)$m[1]))))throw new \InvalidArgumentException('Date invalide');$out[$k]=$s;}
        $status=$v['status']??'planned';
        if(!in_array($status,['planned','shooting','editing','review','approved','archived'],true))throw new \InvalidArgumentException('Statut invalide');
        if($out['file']!==''&&(!preg_match('/^[a-zA-Z0-9_-]+\.(mp4|webm|mkv|avi|mp3|wav|flac|ogg)$/D',$out['file'])||!$exists($out['file'])))throw new \InvalidArgumentException('Média absent');
        if($status==='approved'&&$out['file']==='')throw new \InvalidArgumentException('Un média final est obligatoire pour valider');
        $out['status']=$status;return $out;
    }
}
