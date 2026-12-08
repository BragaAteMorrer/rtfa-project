<?php
namespace App\Controller;
use Symfony\Component\HttpFoundation\Response;
final class IptvController
{
    private const BASE='https://rtfa.bragaatemorrer.fr';
    private const CHANNEL='rtfa.lapremiere';
    public function playlist(): Response
    {
        $logo=$this->logo();
        $body='#EXTM3U x-tvg-url="'.self::BASE.'/epg.xml"'."\n".
            '#EXTINF:-1 tvg-id="'.self::CHANNEL.'" tvg-name="RTFA La Première" tvg-logo="'.$logo.'" group-title="RTFA",La Première'."\n".
            self::BASE."/live/index.m3u8\n";
        return new Response($body,200,['Content-Type'=>'audio/x-mpegurl; charset=UTF-8','Cache-Control'=>'public, max-age=300']);
    }
    private function logo(): string
    {
        $file=dirname(__DIR__,2).'/var/branding.json';
        $b=is_file($file)?json_decode(file_get_contents($file),true):[];
        $id=$b['logoImage']??'';
        return is_string($id)&&preg_match('/^[a-f0-9]{32}\.(png|jpg|webp)$/D',$id)?self::BASE.'/api/identity/'.$id:'';
    }
    public function epg(): Response
    {
        $guide=(new ProgrammeController())->__invoke();
        if($guide->getStatusCode()!==200)return new Response('Guide indisponible',503);
        $data=json_decode($guide->getContent(),true,512,JSON_THROW_ON_ERROR);
        $xml=new \SimpleXMLElement('<?xml version="1.0" encoding="UTF-8"?><tv generator-info-name="RTFA"/>');
        $channel=$xml->addChild('channel');$channel->addAttribute('id',self::CHANNEL);
        $channel->addChild('display-name','La Première')->addAttribute('lang','fr');
        if($logo=$this->logo())$channel->addChild('icon')->addAttribute('src',$logo);
        foreach($data['programmes'] as $e){
            $start=strtotime($e['start']);$stop=$start+(int)$e['duration'];
            $p=$xml->addChild('programme');$p->addAttribute('channel',self::CHANNEL);
            $p->addAttribute('start',gmdate('YmdHis',$start).' +0000');$p->addAttribute('stop',gmdate('YmdHis',$stop).' +0000');
            $p->addChild('title',htmlspecialchars($e['title'],ENT_XML1|ENT_QUOTES,'UTF-8'))->addAttribute('lang','fr');
            $p->addChild('desc',$e['status']==='planned'?'Programme prévisionnel, susceptible de modification.':'Conducteur publié.')->addAttribute('lang','fr');
        }
        return new Response($xml->asXML(),200,['Content-Type'=>'application/xml; charset=UTF-8','Cache-Control'=>'public, max-age=60']);
    }
}
