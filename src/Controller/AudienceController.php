<?php
namespace App\Controller;
use App\Service\Audience;
use Symfony\Component\HttpFoundation\{Request,JsonResponse};
final class AudienceController
{
    public function __invoke(Request $request): JsonResponse
    {
        $headers=['Cache-Control'=>'no-store','X-Content-Type-Options'=>'nosniff'];
        if($request->headers->get('X-RTFA-Request')!=='player')return new JsonResponse(['error'=>'Forbidden'],403,$headers);
        if(strlen($request->getContent())>512)return new JsonResponse(['error'=>'Payload too large'],413,$headers);
        try{
            $data=json_decode($request->getContent(),true,8,JSON_THROW_ON_ERROR);
            if(!is_array($data)||!is_string($data['token']??null)||!is_string($data['state']??null)||!is_string($data['source']??null))throw new \InvalidArgumentException();
            $result=Audience::snapshot(dirname(__DIR__,2).'/var',$data['token'],$data['state'],$data['source']);
            return new JsonResponse(['ok'=>true,'accepted'=>$result['accepted']],200,$headers);
        }catch(\InvalidArgumentException|\JsonException){return new JsonResponse(['error'=>'Invalid heartbeat'],422,$headers);}
        catch(\Throwable $e){error_log((string)$e);return new JsonResponse(['error'=>'Unavailable'],503,$headers);}
    }
}
