<?php
namespace App\Service;
final class MediaPlayback
{
    public static function isVideo(string $file):bool {return preg_match('/^[a-zA-Z0-9_-]+\.(avi|mkv|webm|mp4)$/D',$file)===1&&!self::isDerivative($file);}
    public static function isDerivative(string $file):bool {return preg_match('/^rtfa-web-[a-f0-9]{64}\.mp4$/D',$file)===1;}
    public static function key(string $file):string {return hash('sha256',$file);}
    public static function state(string $var,string $media,string $file):array {
        if(!self::isVideo($file))return ['status'=>'native'];
        $path=$media.'/'.$file;
        if(!is_file($path))return ['status'=>'missing'];
        $data=json_decode((string)@file_get_contents($var.'/media-processing/'.self::key($file).'.json'),true);
        if(!is_array($data)||($data['size']??null)!==filesize($path)||($data['mtime']??null)!==filemtime($path))return ['status'=>'pending'];
        if(($data['status']??null)==='ready'&&(!self::isDerivative($data['output']??'')||!is_file($media.'/'.$data['output'])))return ['status'=>'pending'];
        return $data;
    }
    public static function resolve(array $p,string $var,string $media):array {
        $file=basename($p['url']??'');
        if(!self::isVideo($file))return $p;
        $state=self::state($var,$media,$file);
        $p['processing']=$state['status'];
        if($state['status']==='ready')$p['url']='/media/'.$state['output'];
        return $p;
    }
}
