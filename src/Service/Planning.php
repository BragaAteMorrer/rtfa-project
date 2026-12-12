<?php
namespace App\Service;
final class Planning
{
    public static function revision(array $project):string
    {
        return hash('sha256',json_encode($project,JSON_THROW_ON_ERROR));
    }
    public static function matchesRevision(array $projects,string $id,array $body):bool
    {
        if(array_key_exists('projectRevision',$body)&&$id!==''){
            return isset($projects[$id])&&is_string($body['projectRevision'])&&hash_equals(self::revision($projects[$id]),$body['projectRevision']);
        }
        return is_string($body['revision']??null)&&hash_equals(self::revision($projects),$body['revision']);
    }
    public static function settings(array $v,callable $exists):array{
        $out=[];
        foreach(['fallback','opening','closing','adIntro','adOutro'] as $k){
            $file=$v[$k]??'';
            if(!is_string($file)||($file!==''&&(!preg_match('/^[a-zA-Z0-9_-]+\.(mp4|webm|mkv|avi|mp3|wav|flac|ogg)$/D',$file)||!$exists($file))))throw new \InvalidArgumentException('Média de configuration absent : '.$k);
            $out[$k]=$file;
        }
        foreach(['guide'=>[5,600,60],'clock'=>[1,600,15],'fade'=>[0,5,1],'breakEvery'=>[0,10800,900],'adMax'=>[0,600,120]] as $k=>[$min,$max,$default]){
            $n=filter_var($v[$k]??$default,FILTER_VALIDATE_INT);
            if($n===false||$n<$min||$n>$max)throw new \InvalidArgumentException('Paramètre invalide : '.$k);
            $out[$k]=$n;
        }
        return $out;
    }
    public static function slots(array $rows,callable $exists):array{
        if(!array_is_list($rows)||count($rows)>5000)throw new \InvalidArgumentException('Grille invalide');
        $out=[];
        foreach($rows as $r){
            if(!is_array($r)||!is_string($r['title']??null)||trim($r['title'])===''||strlen($r['title'])>200||!is_string($r['start']??null)||!preg_match('/T.*(?:Z|[+-]\d{2}:\d{2})$/D',$r['start'])||strtotime($r['start'])===false||!is_numeric($r['duration']??null)||!is_finite((float)$r['duration'])||$r['duration']<1||$r['duration']>86400)throw new \InvalidArgumentException('Créneau invalide');
            $item=['title'=>$r['title'],'start'=>gmdate('c',strtotime($r['start'])),'duration'=>(int)$r['duration']];
            foreach(['category','catalogId','rights','type','file'] as $k){$v=$r[$k]??'';if(!is_string($v)||strlen($v)>200)throw new \InvalidArgumentException('Champ invalide');$item[$k]=$v;}
            if($item['file']!==''&&(!preg_match('/^[a-zA-Z0-9_-]+\.(mp4|webm|mkv|avi|mp3|wav|flac|ogg)$/D',$item['file'])||!$exists($item['file'])))throw new \InvalidArgumentException('Média associé absent');
            if(!in_array($item['type'],['','program','opening','closing'],true))throw new \InvalidArgumentException('Type invalide');
            $out[]=$item;
        }
        return $out;
    }
}
