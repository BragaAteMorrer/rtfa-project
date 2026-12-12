<?php
namespace App\Controller;
use App\Service\Schedule;
use Symfony\Component\HttpFoundation\JsonResponse;
final class AntenneController
{
    public function __invoke(): JsonResponse
    {
        $now=microtime(true);$root=dirname(__DIR__,2);$var=$root.'/var';
        $read=static fn($name)=>is_file($var.'/'.$name)?json_decode(file_get_contents($var.'/'.$name),true,512,JSON_THROW_ON_ERROR):[];
        try {
            $control=$read('antenna-mode.json');
            $mode=$control['mode']??'auto';
            $branding=$read('branding.json');$library=$read('library.json');$profile=$read('traffic-profile.json');
            $hideLogo=static function(array $p)use($library,$profile):bool{
                $file=basename($p['url']??'');$category=$library[$file]['category']??'';
                return ($p['hideLogo']??false)===true||($file!==''&&in_array($file,[$profile['opening']??null,$profile['closing']??null],true))||in_array($category,["Générique d'ouverture","Générique de fermeture"],true)||preg_match('/(?:ouverture|fermeture)\s+(?:d[’\x27]\s*antenne|antenne)/iu',$p['title']??'')===1;
            };
            $entries=Schedule::read($var.'/schedule.json');
            $exists=fn($file)=>is_file($root.'/public/media/'.$file);
            $program=Schedule::current($entries,$now,$exists);
            if($mode==='mire')$program=null;
            elseif($mode==='manual'){
                $manual=$control['program']??null;
                if(is_array($manual)&&$now<$manual['end']&&$exists($manual['file'])){
                    $program=['title'=>$manual['title'],'url'=>'/media/'.$manual['file'],'start'=>$manual['start'],'end'=>$manual['end']];
                }else $mode='auto';
            }else $mode='auto';
            $next=null;
            foreach($entries as $e){
                $start=strtotime($e['start']);
                if($start>$now&&(Schedule::generated($e['file'])||$exists($e['file']))){
                    $next=Schedule::describe($e);break;
                }
            }
            $classify=static function(array $p)use($library,$hideLogo):array{
                $p['hideLogo']=$hideLogo($p);$kind=$p['kind']??'video';$category=$library[basename($p['url']??'')]['category']??'';
                $p['analogTarget']=in_array($kind,['clock','guide','blue'],true)?$kind:($p['hideLogo']?'generics':(in_array($category,['Publicité','Autopromotion','Sponsoring','Jingle','Bande-annonce','Interlude'],true)?'ads':($category==='JT'||preg_match('/\b(journal|jt)\b/iu',$p['title']??'')?'news':'video')));
                return $p;
            };
            if($program!==null)$program=$classify($program);
            if($next!==null)$next=$classify($next);
            try{\App\Service\AirLog::observe($var,$program,$mode,$now,$library);}catch(\Throwable $e){error_log('AirLog: '.$e->getMessage());}
            if($program!==null)$program=\App\Service\MediaPlayback::resolve($program,$var,$root.'/public/media');
            if($next!==null)$next=\App\Service\MediaPlayback::resolve($next,$var,$root.'/public/media');
            return new JsonResponse(['serverTime'=>$now,'program'=>$program,'mode'=>$mode,'next'=>$next,'branding'=>$branding],200,['Cache-Control'=>'no-store']);
        }catch(\Throwable $e){
            error_log((string)$e);
            return new JsonResponse(['serverTime'=>$now,'program'=>null],503,['Cache-Control'=>'no-store']);
        }
    }
}
