<?php
namespace App\Service;
final class Schedule
{
    public static function validate(array $entries): array
    {
        $out=[];
        foreach ($entries as $e) {
            if (!is_array($e) || !is_string($e['title']??null) || trim($e['title'])==='' || strlen($e['title'])>200 || !is_string($e['file']??null) || !preg_match('/^[a-zA-Z0-9_-]+\.(webm|mp4)$/D',$e['file']) || !is_string($e['start']??null) || !preg_match('/T.*(?:Z|[+-]\d{2}:\d{2})$/D',$e['start']) || !is_numeric($e['duration']??null)) throw new \InvalidArgumentException('Entrée invalide');
            $start=strtotime($e['start']); $duration=(float)$e['duration'];
            if ($start===false || !is_finite($duration) || $duration<=0 || $duration>86400) throw new \InvalidArgumentException('Horaire ou durée invalide');
            $entry=['title'=>trim($e['title']),'file'=>$e['file'],'start'=>gmdate('c',$start),'duration'=>$duration];
            $offset=$e['offset']??0;$fade=$e['fade']??0;
            if(!is_numeric($offset)||!is_finite((float)$offset)||$offset<0||$offset+$duration>86400||!is_numeric($fade)||!is_finite((float)$fade)||$fade<0||$fade>5||$fade*2>$duration)throw new \InvalidArgumentException('Point de montage invalide');
            if($offset>0)$entry['offset']=(float)$offset;
            if($fade>0)$entry['fade']=(float)$fade;
            $out[]=$entry;
        }
        usort($out,fn($a,$b)=>strcmp($a['start'],$b['start']));
        $end=-INF;
        foreach($out as $e){$start=strtotime($e['start']);if($start<$end)throw new \InvalidArgumentException('Chevauchement des programmes');$end=$start+$e['duration'];}
        return $out;
    }
    public static function current(array $entries,float $now,callable $exists): ?array
    {
        foreach($entries as $e){$start=strtotime($e['start']);$end=$start+$e['duration'];if($now >= $start && $now < $end && $exists($e['file']))return ['title'=>$e['title'],'url'=>'/media/'.$e['file'],'start'=>$start,'end'=>$end,'offset'=>$e['offset']??0,'fade'=>$e['fade']??0];}
        return null;
    }
    public static function read(string $path): array
    {
        if(!is_file($path))return [];
        $data=json_decode(file_get_contents($path),true,512,JSON_THROW_ON_ERROR);
        if(!is_array($data)||!array_is_list($data))throw new \InvalidArgumentException('Liste attendue');
        return self::validate($data);
    }
    public static function save(string $path,array $entries): void
    {
        $data=self::validate($entries);$dir=dirname($path);
        if(!is_dir($dir)&&!mkdir($dir,0750,true)&&!is_dir($dir))throw new \RuntimeException('Stockage indisponible');
        $tmp=tempnam($dir,'schedule-');if($tmp===false)throw new \RuntimeException('Stockage indisponible');
        try{if(file_put_contents($tmp,json_encode($data,JSON_THROW_ON_ERROR|JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE))===false||!rename($tmp,$path))throw new \RuntimeException('Écriture impossible');}finally{if(is_file($tmp))unlink($tmp);}
    }
}
