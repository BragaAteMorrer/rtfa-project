<?php
// Run on the hosting account after uploading the generated broadcast directory.
if(PHP_SAPI!=='cli')exit(1);
$root=dirname(__DIR__);
$var=$root.'/var';
$path=$argv[1]??'';
if($path===''||!is_file($path)||filesize($path)>2000000){fwrite(STDERR,"Usage: php tools/publish-broadcast.php /path/to/broadcast-index.json\n");exit(1);}
$lock=fopen($var.'/regie.lock','c+');
if(!$lock||!flock($lock,LOCK_EX)){fwrite(STDERR,"Cannot acquire lock\n");exit(1);}
try{
    $data=json_decode(file_get_contents($path),true,512,JSON_THROW_ON_ERROR);
    $id=$data['id']??null;$start=$data['start']??null;$durations=$data['durations']??null;$breaks=$data['discontinuities']??[];
    if(!is_string($id)||!preg_match('/^[a-f0-9]{32}$/D',$id)||!is_int($start)||$start<1||!is_array($durations)||!array_is_list($durations)||count($durations)<3||count($durations)>30000||!is_array($breaks)||!array_is_list($breaks))throw new RuntimeException('Invalid broadcast index');
    $hash=is_file($var.'/schedule.json')?hash_file('sha256',$var.'/schedule.json'):hash('sha256','[]');
    if(($data['scheduleHash']??null)!==$hash)throw new RuntimeException('Published schedule changed: prepare again');
    $dir=$root.'/public/broadcast/'.$id;
    if(!is_dir($dir)||is_link($dir))throw new RuntimeException('Missing broadcast directory');
    $total=0;
    foreach($durations as $i=>$d){
        if(!is_numeric($d)||!is_finite((float)$d)||$d<=0||$d>10)throw new RuntimeException('Invalid segment duration');
        $file=$dir.'/'.sprintf('seg%06d.ts',$i);
        if(!is_file($file)||is_link($file)||filesize($file)<188)throw new RuntimeException('Missing or invalid segment '.$i);
        $fp=fopen($file,'rb');$sync=fread($fp,1);fclose($fp);
        if($sync!=="\x47")throw new RuntimeException('Invalid MPEG-TS sync byte in segment '.$i);
        $total+=(float)$d;
    }
    foreach($breaks as $i)if(!is_int($i)||$i<1||$i>=count($durations))throw new RuntimeException('Invalid discontinuity');
    if($total>86401||$start+$total<=time())throw new RuntimeException('Expired or oversized broadcast window');
    chmod($dir,0755);
    foreach($durations as $i=>$d)chmod($dir.'/'.sprintf('seg%06d.ts',$i),0644);
    // Stage future windows without replacing the currently playable window.
    $activePath=$var.'/broadcast-index.json';
    $active=is_file($activePath)?json_decode(file_get_contents($activePath),true,512,JSON_THROW_ON_ERROR):null;
    $nextPath=$var.'/broadcast-next.json';
    if(is_file($nextPath)){
        $queued=json_decode(file_get_contents($nextPath),true,512,JSON_THROW_ON_ERROR);
        if(($queued['scheduleHash']??null)===$hash&&($queued['start']??0)>($active['start']??0)&&time()>=($queued['start']??0)+array_sum(array_slice($queued['durations']??[],0,3))){
            if(!rename($nextPath,$activePath))throw new RuntimeException('Cannot promote staged window');
            $active=$queued;
        }
    }
    $destination=$activePath;
    if(is_array($active)&&($active['scheduleHash']??null)===$hash&&($active['start']??0)>=$start)throw new RuntimeException('Outdated or duplicate window; refusing backwards activation');
    if(is_array($active)&&($active['scheduleHash']??null)===$hash&&($active['start']??0)<$start&&($active['start']??0)+array_sum($active['durations']??[])>time()){
        if(is_file($nextPath)){
            $pending=json_decode(file_get_contents($nextPath),true,512,JSON_THROW_ON_ERROR);
            if(($pending['scheduleHash']??null)===$hash&&($pending['start']??0)>$start)throw new RuntimeException('A newer relay is already staged');
        }
        $destination=$nextPath;
    }
    $tmp=tempnam($var,'broadcast-');
    try{
        chmod($tmp,0600);
        if(file_put_contents($tmp,json_encode($data,JSON_THROW_ON_ERROR))===false||!rename($tmp,$destination))throw new RuntimeException('Activation failed');
    }finally{if(is_file($tmp))unlink($tmp);}
    if($destination===$activePath&&is_file($nextPath)){
        $pending=json_decode(file_get_contents($nextPath),true,512,JSON_THROW_ON_ERROR);
        if(($pending['scheduleHash']??null)!==$hash||($pending['start']??0)<=$start)unlink($nextPath);
    }
    // Record only successfully published packages; never infer expiry from directory age.
    $ledger=$var.'/broadcast-history';
    if((is_dir($ledger)||mkdir($ledger,0700))&&!is_link($ledger)){
        $record=tempnam($ledger,'record-');
        if($record!==false){
            chmod($record,0600);
            if(file_put_contents($record,json_encode(['id'=>$id,'end'=>$start+$total],JSON_THROW_ON_ERROR))===false||!rename($record,$ledger.'/'.$id.'.json'))error_log('RTFA: cannot record broadcast history');
            if(is_file($record))unlink($record);
        }
    }
    echo ($destination===$activePath?"Activated HLS: ":"Staged HLS: ").count($durations)." segments, ".gmdate('c',$start)." to ".gmdate('c',(int)($start+$total))."\n";
}catch(Throwable $e){fwrite(STDERR,$e->getMessage()."\n");exit(1);}finally{flock($lock,LOCK_UN);fclose($lock);}
