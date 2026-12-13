<?php
namespace App\Controller;

use Symfony\Component\HttpFoundation\{BinaryFileResponse,Response};

final class IdentityController
{
    public function __invoke(string $id): Response
    {
        if(!preg_match('/^[a-f0-9]{32}\.(png|jpg|webp|mp3|wav|ogg|mp4)$/D',$id))return new Response('',404);
        $var=dirname(__DIR__,2).'/var';
        try{
            $branding=is_file($var.'/branding.json')?json_decode(file_get_contents($var.'/branding.json'),true,512,JSON_THROW_ON_ERROR):[];
            if(!in_array($id,[$branding['logoImage']??null,$branding['guideLogoMono']??null,$branding['mireImage']??null,$branding['guideAudio']??null,$branding['guideBackground']??null,$branding['clockBackground']??null,$branding['analogVideo']??null],true))return new Response('',404);
            $path=$var.'/identity/'.$id;
            if(!is_file($path)||is_link($path))return new Response('',404);
            $mime=match(pathinfo($id,PATHINFO_EXTENSION)){'png'=>'image/png','jpg'=>'image/jpeg','webp'=>'image/webp','mp3'=>'audio/mpeg','wav'=>'audio/wav','ogg'=>'audio/ogg','mp4'=>'video/mp4'};
            return new BinaryFileResponse($path,200,['Content-Type'=>$mime,'Cache-Control'=>'public, max-age=86400, immutable','X-Content-Type-Options'=>'nosniff','Content-Security-Policy'=>"default-src 'none'; sandbox"],true);
        }catch(\Throwable $e){error_log((string)$e);return new Response('',503);}
    }
}
