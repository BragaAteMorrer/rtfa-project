<?php
namespace App\Service;
final class Schedule
{
    public static function validate(array $entries): array
    {
        $out=[];
        foreach ($entries as $e) {
            if (!is_array($e) || !is_string($e['title']??null) || trim($e['title'])==='' || strlen($e['title'])>200 || !is_string($e['file']??null) || (!in_array($e['file'],['@clock','@guide','@blue'],true)&&!preg_match('/^[a-zA-Z0-9_-]+\.(webm|mp4|mkv|avi|mp3|wav|flac|ogg)$/D',$e['file'])) || !is_string($e['start']??null) || !preg_match('/T.*(?:Z|[+-]\d{2}:\d{2})$/D',$e['start']) || !is_numeric($e['duration']??null)) throw new \InvalidArgumentException('Entrée invalide');
            $start=strtotime($e['start']); $duration=(float)$e['duration'];
            if ($start===false || !is_finite($duration) || $duration<=0 || $duration>86400) throw new \InvalidArgumentException('Horaire ou durée invalide');
            $entry=['title'=>trim($e['title']),'file'=>$e['file'],'start'=>gmdate('c',$start),'duration'=>$duration];
            $offset=$e['offset']??0;$fade=$e['fade']??0;
            if(!is_numeric($offset)||!is_finite((float)$offset)||$offset<0||$offset+$duration>86400||!is_numeric($fade)||!is_finite((float)$fade)||$fade<0||$fade>5||$fade*2>$duration)throw new \InvalidArgumentException('Point de montage invalide');
            if($e['file']==='@guide'){
                $lines=$e['lines']??null;
                if(!is_array($lines)||!array_is_list($lines)||count($lines)<1||count($lines)>100)throw new \InvalidArgumentException('Présentation invalide');
                foreach($lines as $line)if(!is_array($line)||!is_string($line['title']??null)||strlen($line['title'])>200||!is_string($line['time']??null)||!preg_match('/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/D',$line['time']))throw new \InvalidArgumentException('Ligne de présentation invalide');
                $entry['lines']=array_map(fn($line)=>['title'=>$line['title'],'time'=>$line['time']],$lines);
            }
            if($e['file']==='@blue'||($e['hideLogo']??false)===true)$entry['hideLogo']=true;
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
        foreach($entries as $e){$start=strtotime($e['start']);$end=$start+$e['duration'];if($now >= $start && $now < $end && (self::generated($e['file'])||$exists($e['file'])))return self::describe($e);}
        return null;
    }
    public static function generated(string $file): bool {return in_array($file,['@clock','@guide','@blue'],true);}
    public static function describe(array $e): array
    {
        $start=strtotime($e['start']);$generated=self::generated($e['file']);
        return ['title'=>$e['title'],'url'=>$generated?null:'/media/'.$e['file'],'kind'=>$generated?substr($e['file'],1):(preg_match('/\.(mp3|wav|flac|ogg)$/D',$e['file'])?'audio':'video'),'start'=>$start,'end'=>$start+$e['duration'],'offset'=>$e['offset']??0,'fade'=>$e['fade']??0,'lines'=>$e['lines']??[],'hideLogo'=>$e['hideLogo']??false];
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
