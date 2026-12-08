<?php
namespace App\Service;
final class MediaAnalysis {
 public static function probe(array $v,int $bytes):array {
  if(($v['bytes']??null)!==$bytes)throw new \InvalidArgumentException('Taille différente du média importé');
  $out=['bytes'=>$bytes];
  foreach(['videoCodec','audioCodec','pixelFormat'] as $k){$s=$v[$k]??'';if(!is_string($s)||!preg_match('/^[a-zA-Z0-9_]{0,40}$/D',$s))throw new \InvalidArgumentException('Codec invalide');$out[$k]=$s;}
  foreach(['duration'=>86400,'width'=>16384,'height'=>16384,'fps'=>240,'bitrate'=>2000000000,'channels'=>64,'sampleRate'=>768000] as $k=>$max){$n=$v[$k]??null;if(!is_numeric($n)||!is_finite((float)$n)||$n<0||$n>$max)throw new \InvalidArgumentException('Mesure invalide : '.$k);$out[$k]=(float)$n;}
  if($out['duration']<=0)throw new \InvalidArgumentException('Durée inconnue');
  if(isset($v['quality'])){
   $q=$v['quality'];if(!is_array($q))throw new \InvalidArgumentException('Analyse qualité invalide');
   $wave=$q['waveform']??[];if(!is_array($wave)||!array_is_list($wave)||count($wave)>240)throw new \InvalidArgumentException('Forme d’onde invalide');
   foreach($wave as $n)if(!is_numeric($n)||!is_finite((float)$n)||$n<0||$n>1)throw new \InvalidArgumentException('Amplitude invalide');
   $quality=['waveform'=>array_map('floatval',$wave)];
   foreach(['silences','blackouts'] as $k){
    $rows=$q[$k]??[];if(!is_array($rows)||!array_is_list($rows)||count($rows)>200)throw new \InvalidArgumentException('Intervalles invalides');
    foreach($rows as $row)if(!is_array($row)||!array_is_list($row)||count($row)!==2||!is_numeric($row[0])||!is_numeric($row[1])||!is_finite((float)$row[0])||!is_finite((float)$row[1])||$row[0]<0||$row[1]<=$row[0]||$row[1]>$out['duration']+.001)throw new \InvalidArgumentException('Intervalle hors média');
    $quality[$k]=array_map(fn($row)=>array_map('floatval',$row),$rows);
   }
   $quality['loudness']=null;
   if(isset($q['loudness'])){
    if(!is_array($q['loudness']))throw new \InvalidArgumentException('Loudness invalide');
    foreach(['integrated'=>[-120,10],'truePeak'=>[-120,20],'range'=>[0,120]] as $k=>[$min,$max]){
     $n=$q['loudness'][$k]??null;
     if($n!==null&&(!is_numeric($n)||!is_finite((float)$n)||$n<$min||$n>$max))throw new \InvalidArgumentException('Niveau sonore invalide');
     $quality['loudness'][$k]=$n===null?null:(float)$n;
    }
   }
   $out['quality']=$quality;
  }
  return $out;
 }
 public static function markers(array $v,float $duration):array {
  if(!array_is_list($v)||count($v)>200)throw new \InvalidArgumentException('Liste de marqueurs invalide');
  $out=[];foreach($v as $n){if(!is_int($n)||$n<=0||$n>=$duration)throw new \InvalidArgumentException('Marqueur hors média');$out[]=$n;}
  $out=array_values(array_unique($out));sort($out,SORT_NUMERIC);return $out;
 }
}
