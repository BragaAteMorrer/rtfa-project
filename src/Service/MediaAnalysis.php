<?php
namespace App\Service;
final class MediaAnalysis {
 public static function probe(array $v,int $bytes):array {
  if(($v['bytes']??null)!==$bytes)throw new \InvalidArgumentException('Taille différente du média importé');
  $out=['bytes'=>$bytes];
  foreach(['videoCodec','audioCodec','pixelFormat'] as $k){$s=$v[$k]??'';if(!is_string($s)||!preg_match('/^[a-zA-Z0-9_]{0,40}$/D',$s))throw new \InvalidArgumentException('Codec invalide');$out[$k]=$s;}
  foreach(['duration'=>86400,'width'=>16384,'height'=>16384,'fps'=>240,'bitrate'=>2000000000,'channels'=>64,'sampleRate'=>768000] as $k=>$max){$n=$v[$k]??null;if(!is_numeric($n)||!is_finite((float)$n)||$n<0||$n>$max)throw new \InvalidArgumentException('Mesure invalide : '.$k);$out[$k]=(float)$n;}
  if($out['duration']<=0)throw new \InvalidArgumentException('Durée inconnue');
  return $out;
 }
 public static function markers(array $v,float $duration):array {
  if(!array_is_list($v)||count($v)>200)throw new \InvalidArgumentException('Liste de marqueurs invalide');
  $out=[];foreach($v as $n){if(!is_int($n)||$n<=0||$n>=$duration)throw new \InvalidArgumentException('Marqueur hors média');$out[]=$n;}
  $out=array_values(array_unique($out));sort($out,SORT_NUMERIC);return $out;
 }
}
