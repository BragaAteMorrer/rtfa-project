<?php
namespace App\Controller;

use App\Service\Schedule;
use App\Service\Planning;
use App\Service\Production;
use App\Service\Catalogue;
use App\Service\TrafficImport;
use App\Service\Audience;
use Symfony\Component\HttpFoundation\{Request,JsonResponse};

final class RegieController
{
    private function response(array $data, int $status=200): JsonResponse
    {
        return new JsonResponse($data,$status,['Cache-Control'=>'no-store','X-Content-Type-Options'=>'nosniff']);
    }

    private function store(string $path,array $data): void
    {
        $tmp=tempnam(dirname($path),'regie-');
        if($tmp===false) throw new \RuntimeException('Stockage indisponible');
        try {
            chmod($tmp,0600);
            if(file_put_contents($tmp,json_encode($data,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT))===false || !rename($tmp,$path))
                throw new \RuntimeException('Écriture impossible');
        } finally { if(is_file($tmp)) unlink($tmp); }
    }

    private function library(string $path): array
    {
        return is_file($path) ? json_decode(file_get_contents($path),true,512,JSON_THROW_ON_ERROR) : [];
    }

    private function mediaHeader(string $data,string $format): bool
    {
        if(in_array($format,['webm','mkv'],true))return substr($data,0,4)==="\x1a\x45\xdf\xa3";
        if($format==='mp3')return substr($data,0,3)==='ID3'||(strlen($data)>=2&&ord($data[0])===255&&(ord($data[1])&0xe0)===0xe0);
        if($format==='avi')return strlen($data)>=12&&substr($data,0,4)==='RIFF'&&substr($data,8,4)==='AVI ';
        if($format==='wav')return substr($data,0,4)==='RIFF'&&substr($data,8,4)==='WAVE';
        if($format==='flac')return substr($data,0,4)==='fLaC';
        if($format==='ogg')return substr($data,0,4)==='OggS';
        return $format==='mp4'&&strlen($data)>=12&&substr($data,4,4)==='ftyp'&&unpack('N',substr($data,0,4))[1]>=16;
    }
    private const MEDIA_CATEGORIES=['JT','Flash info','Météo du Front','Reportage','Interview','Communiqué','Émission','Jeu télévisé','Magazine','Talk-show','Humour','Clip musical','Morceau audio','Concert','Variétés','Session DJ','Film','Téléfilm','Série','Dessin animé','Documentaire','Histoire','Découverte','Sport','Archives','Publicité','Autopromotion','Sponsoring','Générique d\'ouverture','Générique de fermeture','Générique d\'émission','Jingle','Bande-annonce','Interlude','Programme de remplacement','Boucle d\'attente','Autre'];
    private const ROLES=['director','programmer','operator','editor','journalist','technician','observer'];
    private const RIGHTS=[
        'director'=>['*'],
        'programmer'=>['schedule-submit','collaboration-heartbeat','collaboration-release','advertising-save','media-markers','weekly-grid','schedule','history','template-save','template-delete','traffic-import','catalogue-save','catalogue-import','catalogue-delete','planning-save','planning-delete','profile-save','production-save','production-delete','production-import'],
        'operator'=>['take','mode'],
        'editor'=>['news-save','production-save','production-delete','production-import'],
        'journalist'=>['news-save','production-save','production-import'],
        'technician'=>['media-probe','media-markers','upload','metadata','delete','upload-begin','upload-chunk','upload-status','upload-finish','upload-cancel','branding','overlay-begin','overlay-chunk','overlay-cancel'],
        'observer'=>[],
    ];
    private function identity(string $var,string $username): ?array
    {
        if($username==='')return ['username'=>'','name'=>'Administration principale','role'=>'director','hash'=>trim(file_get_contents($var.'/regie-password'))];
        $users=$this->library($var.'/accounts.json');
        $u=$users[$username]??null;
        return is_array($u)&&($u['enabled']??false)&&in_array($u['role']??'',self::ROLES,true)?$u:null;
    }
    private function stamp(array $u): string
    {
        return hash('sha256',json_encode([$u['username'],$u['hash'],$u['role'],$u['name']],JSON_THROW_ON_ERROR));
    }
    public function __invoke(Request $request): JsonResponse
    {
        $root=dirname(__DIR__,2);
        $var=$root.'/var';
        $media=$root.'/public/media';
        $auth=$var.'/regie-password';
        if(!is_file($auth)) return $this->response(['error'=>'Régie non initialisée. Utiliser tools/regie-password.php en SSH.'],503);
        if(!is_dir($var.'/sessions') && !mkdir($var.'/sessions',0700,true) && !is_dir($var.'/sessions')) return $this->response(['error'=>'Sessions indisponibles'],503);
        session_save_path($var.'/sessions');
        ini_set('session.use_strict_mode','1');
        ini_set('session.use_only_cookies','1');
        session_name('RTFAREGIE');
        session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>$request->isSecure(),'httponly'=>true,'samesite'=>'Strict']);
        ini_set('session.gc_maxlifetime','7200');
        if(!session_start())return $this->response(['error'=>'Session indisponible'],503);
        $action=$request->query->get('action','state');
        if($request->isMethod('POST') && $request->headers->get('X-RTFA-Request')!=='regie')return $this->response(['error'=>'Requête refusée'],403);
        if($request->isMethod('POST') && $action==='login'){
            $lock=fopen($var.'/login.lock','c+');
            if(!$lock || !flock($lock,LOCK_EX)) return $this->response(['error'=>'Indisponible'],503);
            try {
                $attempts=$this->library($var.'/login-attempts.json');
                $now=time();
                $attempts=array_values(array_filter($attempts,fn($t)=>is_int($t)&&$t>$now-300));
                if(count($attempts)>=10) return $this->response(['error'=>'Trop de tentatives. Réessayer dans cinq minutes.'],429);
                $password=$request->request->get('password','');
                $username=strtolower(trim($request->request->get('username','')));
                $user=$this->identity($var,$username);
                $hash=$user['hash']??'$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi.';
                $valid=strlen($password)<=72&&password_verify($password,$hash);
                if(!$user||!$valid){
                    $attempts[]=$now;$this->store($var.'/login-attempts.json',$attempts);
                    return $this->response(['error'=>'Identifiants invalides'],401);
                }
                $this->store($var.'/login-attempts.json',[]);
                session_regenerate_id(true);
                $_SESSION=['auth'=>$this->stamp($user),'username'=>$username,'csrf'=>bin2hex(random_bytes(32)),'seen'=>$now];
                return $this->response(['ok'=>true,'csrf'=>$_SESSION['csrf']]);
            } finally { flock($lock,LOCK_UN);fclose($lock); }
        }
        $user=$this->identity($var,$_SESSION['username']??'');
        $legacy=isset($_SESSION['auth'])&&!isset($_SESSION['username'])&&hash_equals(hash_file('sha256',$auth),$_SESSION['auth']);
        if(!$user||!isset($_SESSION['auth'],$_SESSION['seen']) || (!$legacy&&!hash_equals($this->stamp($user),$_SESSION['auth'])) || time()-$_SESSION['seen']>7200){
            $_SESSION=[];
            return $this->response(['error'=>'Connexion requise'],401);
        }
        $_SESSION['seen']=time();
        $role=$user['role'];$rights=self::RIGHTS[$role];
        if($request->isMethod('POST') && !hash_equals($_SESSION['csrf'],$request->headers->get('X-CSRF-Token',''))) return $this->response(['error'=>'Jeton de sécurité invalide'],403);
        if($request->isMethod('POST') && $action==='logout'){
            $_SESSION=[];session_destroy();return $this->response(['ok'=>true]);
        }
        $csrf=$_SESSION['csrf'];
        $collaborationOwner=hash('sha256',session_id());
        session_write_close();
        $lock=fopen($var.'/regie.lock','c+');
        if(!$lock||!flock($lock,LOCK_EX)) return $this->response(['error'=>'Stockage indisponible'],503);
        try {
            // Revalidate after taking the mutation lock to prevent stale privileges.
            $fresh=$this->identity($var,$user['username']);
            if(!$fresh||!hash_equals($this->stamp($fresh),$this->stamp($user)))return $this->response(['error'=>'Session révoquée'],401);
            if($request->isMethod('POST')&&!in_array('*',$rights,true)&&!in_array($action,$rights,true)&&$action!=='password')return $this->response(['error'=>'Permission insuffisante'],403);
            $accounts=$this->library($var.'/accounts.json');
            $entries=Schedule::read($var.'/schedule.json');
            $library=$this->library($var.'/library.json');
            $control=$this->library($var.'/antenna-mode.json');
            $mode=$control['mode']??'auto';
            if($mode==='manual' && ($control['program']['end']??0)<=microtime(true))$mode='auto';
            $branding=$this->library($var.'/branding.json');
            $news=$this->library($var.'/newsroom.json');
            $audit=$this->library($var.'/audit.json');
            $templates=$this->library($var.'/templates.json');
            $catalogue=$this->library($var.'/catalogue.json');
            $production=$this->library($var.'/production.json');
            $projects=$this->library($var.'/planning.json');$profile=$this->library($var.'/traffic-profile.json');
            $history=$this->library($var.'/schedule-history.json');
            $revision=hash('sha256',json_encode($entries,JSON_THROW_ON_ERROR));
            $reviews=$this->library($var.'/schedule-reviews.json');
            if($request->isMethod('POST')&&in_array($action,['collaboration-heartbeat','collaboration-release'],true)){
                $body=json_decode($request->getContent(),true,512,JSON_THROW_ON_ERROR);
                $id=$body['id']??'';
                if(!is_string($id)||($id!==''&&!isset($projects[$id])))throw new \InvalidArgumentException('Projet inconnu');
                $now=time();$leases=\App\Service\Collaboration::active($this->library($var.'/project-leases.json'),$now);
                $presence=\App\Service\Collaboration::active($this->library($var.'/operator-presence.json'),$now);
                if($action==='collaboration-release'){
                    $leases=\App\Service\Collaboration::release($leases,$id,$collaborationOwner,$now);
                    unset($presence[$collaborationOwner]);
                }else{
                    if($id!==''&&!\App\Service\Collaboration::permits($leases,$id,$collaborationOwner,$now))return $this->response(['error'=>'Projet réservé par un autre opérateur'],409);
                    foreach($leases as $key=>$lease)if($key!==$id&&$lease['owner']===$collaborationOwner)unset($leases[$key]);
                    if($id!=='')$leases=\App\Service\Collaboration::acquire($leases,$id,$collaborationOwner,$user['name'],$now);
                    $presence[$collaborationOwner]=['name'=>$user['name'],'project'=>$id,'expires'=>$now+120];
                }
                $this->store($var.'/project-leases.json',$leases);$this->store($var.'/operator-presence.json',$presence);
                return $this->response(['ok'=>true,'operators'=>array_values($presence),'leases'=>array_map(fn($l)=>['name'=>$l['name'],'expires'=>$l['expires'],'mine'=>$l['owner']===$collaborationOwner],$leases)]);
            }
            if($request->isMethod('GET')&&$action==='schedule-reviews'){
                if(!in_array($role,['director','programmer'],true))return $this->response(['error'=>'Permission insuffisante'],403);
                $actor=$user['username']?:'root';
                $visible=array_filter($reviews,fn($r)=>$role==='director'||$r['actor']===$actor);
                return $this->response(['reviews'=>array_values(array_map(fn($r)=>\App\Service\ScheduleReview::summary($r),array_reverse($visible)))]);
            }
            if($request->isMethod('GET')&&$action==='schedule-review-detail'){
                if($role!=='director')return $this->response(['error'=>'Permission insuffisante'],403);
                $id=$request->query->get('id','');
                if(!isset($reviews[$id]))return $this->response(['error'=>'Demande inconnue'],404);
                return $this->response(['review'=>$reviews[$id]]);
            }
            if($request->isMethod('GET') && $action==='broadcast-status'){
                if(!in_array($role,['director','operator','technician','programmer'],true))return $this->response(['error'=>'Permission insuffisante'],403);
                $hash=is_file($var.'/schedule.json')?hash_file('sha256',$var.'/schedule.json'):hash('sha256','[]');
                $now=microtime(true);$windows=\App\Service\BroadcastWindow::inspect($var,$hash,$now);$index=$windows['selected'];
                $start=$index['start']??null;$end=$index['end']??null;$durations=$index['durations']??[];
                $control=$this->library($var.'/antenna-mode.json');
                $suspended=$mode==='mire'||($mode==='manual'&&($control['program']['end']??0)>$now);
                $state=$suspended?'suspended':(!$index?(is_file($var.'/broadcast-index.json')?'stale':'unprepared'):($now<$start?'scheduled':($now>=$end?'expired':($now<$index['readyAt']?'warming':'ready'))));
                return $this->response(['state'=>$state,'start'=>$start,'end'=>$end,'segments'=>count($durations),'mode'=>$mode,'serverTime'=>$now,'active'=>$windows['active'],'queued'=>$windows['queued'],'gapSeconds'=>$windows['gapSeconds'],'remainingSeconds'=>$windows['remainingSeconds'],'url'=>'/live/index.m3u8']);
            }
            if($request->isMethod('GET') && $action==='supervision'){
                if(!in_array($role,['director','operator','technician'],true))return $this->response(['error'=>'Permission insuffisante'],403);
                $audience=Audience::snapshot($var);
                $now=microtime(true);
                $current=Schedule::current($entries,$now,fn($file)=>is_file($media.'/'.$file));
                $missing=[];foreach($entries as $e)if(!Schedule::generated($e['file'])&&!is_file($media.'/'.$e['file']))$missing[$e['file']]=true;
                $backupFiles=glob($var.'/backups/rtfa-*.tar.gz')?:[];
                $backupTimes=array_map('filemtime',$backupFiles);
                return $this->response(['audience'=>$audience,'health'=>['php'=>PHP_VERSION,'mode'=>$mode,'scheduleCount'=>count($entries),'missingMedia'=>array_keys($missing),'diskFree'=>disk_free_space($var),'diskTotal'=>disk_total_space($var),'lastBackup'=>$backupTimes?max($backupTimes):null,'scheduledProgram'=>$current,'release'=>is_file($root.'/public/release.txt')?trim(file_get_contents($root.'/public/release.txt')):null]]);
            }
            if($request->isMethod('GET') && $action==='airlog'){
                if(!in_array($role,['director','programmer','operator','technician'],true))return $this->response(['error'=>'Permission insuffisante'],403);
                return $this->response(['rows'=>array_reverse(array_slice(\App\Service\AirLog::read($var),-2000))]);
            }
            if($request->isMethod('GET') && $action==='state'){
                $files=[];
                foreach(glob($media.'/*.{webm,mp4,mkv,avi,mp3,wav,flac,ogg}',GLOB_BRACE)?:[] as $path){
                    $name=basename($path);if(\App\Service\MediaPlayback::isDerivative($name))continue;
                    if(!preg_match('/^[a-zA-Z0-9_-]+\.(webm|mp4|mkv|avi|mp3|wav|flac|ogg)$/D',$name)||!is_file($path))continue;
                    $files[]=['file'=>$name,'title'=>$library[$name]['title']??$name,'category'=>$library[$name]['category']??'Autre','duration'=>$library[$name]['duration']??null,'bytes'=>filesize($path),'processing'=>\App\Service\MediaPlayback::state($var,$media,$name)['status'],'probe'=>$library[$name]['probe']??null,'markers'=>$library[$name]['markers']??[],'campaign'=>$library[$name]['advertising']['campaign']??'','adWeight'=>$library[$name]['advertising']['adWeight']??1,'adEnabled'=>$library[$name]['advertising']['enabled']??true,'adPolicy'=>$library[$name]['advertising']??[]];
                }
                return $this->response(['csrf'=>$csrf,'revision'=>$revision,'entries'=>$entries,'media'=>$files,'serverTime'=>microtime(true),'uploadLimit'=>ini_get('upload_max_filesize'),'mode'=>$mode,'history'=>array_map(fn($h)=>['id'=>$h['id'],'at'=>$h['at'],'count'=>count($h['entries']),'actor'=>$h['actor']??''],$history),'storageBytes'=>array_sum(array_column($files,'bytes')),'branding'=>$branding,'news'=>in_array($role,['director','editor','journalist'],true)?$news:[],'audit'=>$role==='director'?$audit:[],'templates'=>array_values($templates),'production'=>array_values($production),'productionRevision'=>hash('sha256',json_encode($production,JSON_THROW_ON_ERROR)),'projects'=>in_array('schedule',$rights,true)||in_array('*',$rights,true)?array_values(array_map(fn($p)=>array_merge($p,['projectRevision'=>Planning::revision($p)]),$projects)):[],'planningRevision'=>hash('sha256',json_encode($projects,JSON_THROW_ON_ERROR)),'trafficProfile'=>$profile,'catalogue'=>array_values($catalogue),'catalogueRevision'=>hash('sha256',json_encode($catalogue,JSON_THROW_ON_ERROR)),'user'=>['username'=>$user['username'],'name'=>$user['name'],'role'=>$role,'rights'=>$rights],'accounts'=>$role==='director'?array_values(array_map(fn($u)=>array_intersect_key($u,array_flip(['username','name','role','enabled'])),$accounts)):[]]);
            }
            if(!$request->isMethod('POST'))return $this->response(['error'=>'Méthode interdite'],405);
            $record=function(string $event,string $detail)use($var,&$audit,$user):void{
                array_unshift($audit,['at'=>gmdate('c'),'event'=>$event,'detail'=>$detail,'actor'=>$user['username']?:'root']);
                $this->store($var.'/audit.json',array_slice($audit,0,500));
            };
            if($action==='advertising-save'){
                $body=json_decode($request->getContent(),true,512,JSON_THROW_ON_ERROR);
                if(!is_array($body))throw new \InvalidArgumentException('Campagne invalide');
                $name=$body['file']??null;
                if(!is_string($name)||!isset($library[$name])||!is_file($media.'/'.$name)||!in_array($library[$name]['category']??'',\App\Service\Advertising::CATEGORIES,true))throw new \InvalidArgumentException('Spot inconnu');
                $item=\App\Service\Advertising::validate($body);
                $library[$name]['advertising']=$item;
                $this->store($var.'/library.json',$library);
                $record('PUBLICITÉ',$name);
                return $this->response(['ok'=>true,'advertising'=>$item]);
            }
            if(in_array($action,['catalogue-save','catalogue-import','catalogue-delete'],true)){
                $body=json_decode($request->getContent(),true,512,JSON_THROW_ON_ERROR);
                if(!is_array($body)||($body['revision']??null)!==hash('sha256',json_encode($catalogue,JSON_THROW_ON_ERROR)))return $this->response(['error'=>'Catalogue modifié : actualiser avant de sauvegarder'],409);
                $exists=fn($file)=>is_file($media.'/'.$file);
                if($action==='catalogue-delete'){
                    $id=$body['id']??'';
                    if(!is_string($id)||!isset($catalogue[$id]))throw new \InvalidArgumentException('Fiche inconnue');
                    foreach($production as $p)if($p['catalogId']===$id)throw new \InvalidArgumentException('Émission référencée dans la production');unset($catalogue[$id]);
                }elseif($action==='catalogue-save'){
                    $item=Catalogue::validate($body['item']??[],$exists);$catalogue[$item['id']]=$item;
                    if(count($catalogue)>5000)throw new \InvalidArgumentException('Catalogue complet');
                    ksort($catalogue);
                }else $catalogue=Catalogue::merge($catalogue,$body['items']??[],$exists);
                $this->store($var.'/catalogue.json',$catalogue);
                $record('CATALOGUE',$action.' / '.count($catalogue).' fiches');
                return $this->response(['ok'=>true,'catalogue'=>array_values($catalogue),'catalogueRevision'=>hash('sha256',json_encode($catalogue,JSON_THROW_ON_ERROR))]);
            }
            if($action==='production-import'){
                $body=json_decode($request->getContent(),true,512,JSON_THROW_ON_ERROR);
                if(!is_array($body)||($body['revision']??null)!==hash('sha256',json_encode($production,JSON_THROW_ON_ERROR)))return $this->response(['error'=>'Production modifiée : actualiser'],409);
                $items=$body['items']??null;
                if(!is_array($items)||!array_is_list($items)||count($items)<1||count($items)>500||count($production)+count($items)>5000)throw new \InvalidArgumentException('Lot invalide ou limite atteinte');
                $known=[];$used=[];
                foreach($production as $p){$known[$p['catalogId'].'/'.$p['season'].'/'.$p['episode']]=true;if($p['file']!=='')$used[$p['catalogId'].'/'.$p['file']]=true;}
                foreach($items as $raw){
                    if(!is_array($raw))throw new \InvalidArgumentException('Épisode invalide');
                    $item=Production::validate($raw,$catalogue,fn($file)=>is_file($media.'/'.$file));
                    if($item['file']===''||!in_array($item['status'],['review','approved'],true))throw new \InvalidArgumentException('Média final et état à valider ou validé requis');
                    if($item['status']==='approved'&&!in_array($role,['director','editor'],true))return $this->response(['error'=>'Validation réservée à la direction et à la rédaction en chef'],403);
                    $key=$item['catalogId'].'/'.$item['season'].'/'.$item['episode'];$fileKey=$item['catalogId'].'/'.$item['file'];
                    if(isset($known[$key])||isset($used[$fileKey]))throw new \InvalidArgumentException('Doublon : '.$item['title']);
                    $known[$key]=true;$used[$fileKey]=true;$id=bin2hex(random_bytes(12));
                    $production[$id]=$item+['id'=>$id,'updated'=>gmdate('c'),'actor'=>$user['username']?:'root'];
                }
                $this->store($var.'/production.json',$production);$record('PRODUCTION','production-import / '.count($items));
                return $this->response(['ok'=>true,'production'=>array_values($production),'productionRevision'=>hash('sha256',json_encode($production,JSON_THROW_ON_ERROR))]);
            }
            if(in_array($action,['production-save','production-delete'],true)){
                $body=json_decode($request->getContent(),true,512,JSON_THROW_ON_ERROR);
                if(!is_array($body)||($body['revision']??null)!==hash('sha256',json_encode($production,JSON_THROW_ON_ERROR)))return $this->response(['error'=>'Production modifiée : actualiser'],409);
                $id=$body['id']??'';
                if(!is_string($id)||($id!==''&&!preg_match('/^[a-f0-9]{24}$/D',$id)))throw new \InvalidArgumentException('Identifiant invalide');
                if($action==='production-delete'){
                    if(!isset($production[$id]))throw new \InvalidArgumentException('Épisode inconnu');
                    if($production[$id]['status']==='approved'&&$role!=='director')return $this->response(['error'=>'Validation protégée'],403);
                    unset($production[$id]);
                }else{
                    $item=Production::validate($body['item']??[],$catalogue,fn($file)=>is_file($media.'/'.$file));
                    $previous=$production[$id]??null;
                    if(($item['status']==='approved'||($previous['status']??'')==='approved')&&!in_array($role,['director','editor'],true))return $this->response(['error'=>'Validation réservée à la direction et à la rédaction en chef'],403);
                    if($id!==''&&!$previous)throw new \InvalidArgumentException('Épisode inconnu');
                    foreach($production as $k=>$p)if($k!==$id&&$p['catalogId']===$item['catalogId']&&$p['season']===$item['season']&&$p['episode']===$item['episode'])throw new \InvalidArgumentException('Saison et épisode déjà existants');
                    if($id===''){if(count($production)>=5000)throw new \InvalidArgumentException('Limite de production atteinte');$id=bin2hex(random_bytes(12));}
                    $production[$id]=$item+['id'=>$id,'updated'=>gmdate('c'),'actor'=>$user['username']?:'root'];
                }
                $this->store($var.'/production.json',$production);$record('PRODUCTION',$action.' / '.$id);
                return $this->response(['ok'=>true,'id'=>$id,'production'=>array_values($production),'productionRevision'=>hash('sha256',json_encode($production,JSON_THROW_ON_ERROR))]);
            }
            if($action==='weekly-grid'){
                $body=json_decode($request->getContent(),true,512,JSON_THROW_ON_ERROR);
                $days=filter_var($body['days']??null,FILTER_VALIDATE_INT);
                if($days===false||!is_string($body['from']??null))throw new \InvalidArgumentException('Période invalide');
                $template=json_decode(file_get_contents($root.'/config/weekly-grid.json'),true,512,JSON_THROW_ON_ERROR);
                return $this->response(['slots'=>\App\Service\WeeklyGrid::slots($template,$body['from'],$days)]);
            }
            if(in_array($action,['planning-save','planning-delete','profile-save'],true)){
                $body=json_decode($request->getContent(),true,512,JSON_THROW_ON_ERROR);
                if(!is_array($body))throw new \InvalidArgumentException('Projet invalide');
                $exists=fn($file)=>is_file($media.'/'.$file);
                if($action==='profile-save'){
                    $profile=Planning::settings($body,$exists);$this->store($var.'/traffic-profile.json',$profile);
                    return $this->response(['ok'=>true,'trafficProfile'=>$profile]);
                }
                $id=$body['id']??'';
                if(!is_string($id)||($id!==''&&!preg_match('/^[a-f0-9]{24}$/D',$id)))throw new \InvalidArgumentException('Identifiant invalide');
                if($id!==''&&!\App\Service\Collaboration::permits($this->library($var.'/project-leases.json'),$id,$collaborationOwner,time()))return $this->response(['error'=>'Projet réservé par un autre opérateur'],409);
                if(!Planning::matchesRevision($projects,$id,$body))return $this->response(['error'=>'Ce projet a changé : conserver votre brouillon et rouvrir le projet avant de sauvegarder'],409);
                if($action==='planning-delete'){if(!isset($projects[$id]))throw new \InvalidArgumentException('Projet inconnu');unset($projects[$id]);}
                else{
                    $name=$body['name']??'';
                    if(!is_string($name)||trim($name)===''||strlen($name)>100||(!isset($projects[$id])&&count($projects)>=30))throw new \InvalidArgumentException('Nom ou limite de projets invalide');
                    $slots=Planning::slots($body['slots']??[],$exists);$draft=Schedule::validate($body['entries']??[]);
                    if(count($draft)>5000)throw new \InvalidArgumentException('Conducteur trop volumineux');
                    foreach($draft as $e)if(!Schedule::generated($e['file'])&&!$exists($e['file']))throw new \InvalidArgumentException('Média absent du brouillon');
                    if($id==='')$id=bin2hex(random_bytes(12));elseif(!isset($projects[$id]))throw new \InvalidArgumentException('Projet inconnu');
                    $projects[$id]=['id'=>$id,'name'=>trim($name),'slots'=>$slots,'entries'=>$draft,'settings'=>Planning::settings($body['settings']??[],$exists),'baseRevision'=>$body['baseRevision']??'','updated'=>gmdate('c'),'updatedBy'=>$user['username']?:'root','version'=>bin2hex(random_bytes(16))];
                }
                $this->store($var.'/planning.json',$projects);$record('PROJET',$action.' / '.$id);
                return $this->response(['ok'=>true,'id'=>$id,'projects'=>array_values(array_map(fn($p)=>array_merge($p,['projectRevision'=>Planning::revision($p)]),$projects)),'planningRevision'=>hash('sha256',json_encode($projects,JSON_THROW_ON_ERROR))]);
            }
            if($action==='traffic-import'){
                $file=$request->files->get('table');
                $sheet=filter_var($request->request->get('sheet','1'),FILTER_VALIDATE_INT);
                if(!$file instanceof \Symfony\Component\HttpFoundation\File\UploadedFile||!$file->isValid()||$sheet===false||$sheet<0||$sheet>100)throw new \InvalidArgumentException('Tableau invalide');
                $format=strtolower($file->getClientOriginalExtension());
                if($sheet===0&&$format==='xlsx'){
                    $best=null;$score=0;
                    for($i=1;$i<=20;$i++){
                        try{$rows=TrafficImport::read($file->getPathname(),$format,$i);}catch(\InvalidArgumentException $e){if($e->getMessage()==='Feuille introuvable')break;continue;}
                        foreach(array_slice($rows,0,20) as $row){
                            $head=array_map(fn($v)=>strtolower(strtr(trim($v),['é'=>'e','è'=>'e','ê'=>'e','É'=>'e','û'=>'u','à'=>'a','ô'=>'o'])),$row);
                            $n=in_array('jour modele',$head,true)&&in_array('titre / element',$head,true)?10:count(array_intersect($head,['date','heure','titre','duree','programme','duration','title']));
                            if($n>$score){$best=['rows'=>$rows,'sheet'=>$i];$score=$n;}
                        }
                        if($score===10)break;
                    }
                    if($best===null||$score<3)throw new \InvalidArgumentException('Aucune feuille de programmation reconnue. Choisir la feuille manuellement.');
                    return $this->response($best);
                }
                return $this->response(['rows'=>TrafficImport::read($file->getPathname(),$format,max(1,$sheet)),'sheet'=>max(1,$sheet)]);
            }
            if($action==='account-save'){
                $username=strtolower(trim($request->request->get('username','')));
                $name=trim($request->request->get('name',''));
                $newRole=$request->request->get('role','');
                $password=$request->request->get('password','');
                $enabled=$request->request->get('enabled','0')==='1';
                if(!preg_match('/^[a-z0-9][a-z0-9_.-]{2,39}$/D',$username)||$name===''||strlen($name)>100||!in_array($newRole,self::ROLES,true)||($password!==''&&(strlen($password)<14||strlen($password)>72)))throw new \InvalidArgumentException('Compte invalide (mot de passe de 14 à 72 octets)');
                $existing=$accounts[$username]??null;
                if(!$existing&&($password===''||count($accounts)>=100))throw new \InvalidArgumentException('Mot de passe obligatoire ou limite atteinte');
                if($username===$user['username']&&(!$enabled||$newRole!==$role))throw new \InvalidArgumentException('Impossible de retirer ses propres droits');
                $accounts[$username]=['username'=>$username,'name'=>$name,'role'=>$newRole,'enabled'=>$enabled,'hash'=>$password!==''?password_hash($password,PASSWORD_DEFAULT):$existing['hash']];
                $this->store($var.'/accounts.json',$accounts);
                $record('COMPTE',$username.' / '.$newRole);
                return $this->response(['ok'=>true]);
            }
            if($action==='password'){
                if($user['username']==='')throw new \InvalidArgumentException('Utiliser le terminal pour le compte principal');
                $old=$request->request->get('old','');$password=$request->request->get('password','');
                if(!password_verify($old,$user['hash'])||strlen($password)<14||strlen($password)>72)throw new \InvalidArgumentException('Mot de passe actuel incorrect ou nouveau mot de passe invalide');
                $accounts[$user['username']]['hash']=password_hash($password,PASSWORD_DEFAULT);
                $this->store($var.'/accounts.json',$accounts);
                $record('MOT DE PASSE','Modifié');
                return $this->response(['ok'=>true]);
            }
            if($action==='template-save'){
                $body=json_decode($request->getContent(),true,512,JSON_THROW_ON_ERROR);
                $name=trim($body['name']??'');
                if($name===''||strlen($name)>100||!is_array($body['entries']??null)||!array_is_list($body['entries'])||count($body['entries'])<1||count($body['entries'])>500||count($templates)>=100)throw new \InvalidArgumentException('Modèle invalide ou limite atteinte');
                $items=Schedule::validate($body['entries']);
                $origin=strtotime($items[0]['start']);
                $relative=[];
                foreach($items as $item){
                    if(!Schedule::generated($item['file'])&&!is_file($media.'/'.$item['file']))throw new \InvalidArgumentException('Média absent');
                    if(isset($library[$item['file']]['duration'])&&($item['offset']??0)+$item['duration']>$library[$item['file']]['duration']+0.5)throw new \InvalidArgumentException('Durée média dépassée');
                    $offset=strtotime($item['start'])-$origin;
                    if($offset+$item['duration']>86400)throw new \InvalidArgumentException('Un modèle est limité à 24 heures');
                    $relative[]=['file'=>$item['file'],'title'=>$item['title'],'duration'=>$item['duration'],'offset'=>$offset,'sourceOffset'=>$item['offset']??0,'fade'=>$item['fade']??0,'lines'=>$item['lines']??[]];
                }
                $id=bin2hex(random_bytes(12));
                $templates[$id]=['id'=>$id,'name'=>$name,'entries'=>$relative,'created'=>gmdate('c')];
                $this->store($var.'/templates.json',$templates);
                $record('MODÈLE',$name);
                return $this->response(['ok'=>true,'id'=>$id]);
            }
            if($action==='template-delete'){
                $id=$request->request->get('id','');
                if(!isset($templates[$id]))throw new \InvalidArgumentException('Modèle inconnu');
                $name=$templates[$id]['name'];unset($templates[$id]);
                $this->store($var.'/templates.json',$templates);
                $record('MODÈLE SUPPRIMÉ',$name);
                return $this->response(['ok'=>true]);
            }
            if(in_array($action,['upload-begin','upload-chunk','upload-status','upload-finish','upload-cancel'],true)){
                $dir=$var.'/uploads';
                if(!is_dir($dir)&&!mkdir($dir,0700,true)&&!is_dir($dir))throw new \RuntimeException('Stockage temporaire indisponible');
                // All operations are already serialized by the regie lock.
                foreach(glob($dir.'/*.json')?:[] as $old){
                    if(filemtime($old)<time()-86400){$key=basename($old,'.json');if(preg_match('/^[a-f0-9]{32}$/D',$key)){@unlink($dir.'/'.$key.'.part');@unlink($old);}}
                }
                if($action==='upload-begin'){
                    $title=trim($request->request->get('title',''));
                    $category=$request->request->get('category','Autre');
                    $duration=filter_var($request->request->get('duration'),FILTER_VALIDATE_FLOAT);
                    $size=filter_var($request->request->get('size'),FILTER_VALIDATE_INT);
                    $format=$request->request->get('format','webm');
                    if(!in_array($format,['webm','mp4','mkv','avi','mp3','wav','flac','ogg'],true))throw new \InvalidArgumentException('Format invalide');
                    if($title===''||strlen($title)>200||!in_array($category,self::MEDIA_CATEGORIES,true)||$duration===false||!is_finite($duration)||$duration<=0||$duration>86400||$size===false||$size<4||$size>1073741824)throw new \InvalidArgumentException('Métadonnées invalides ou fichier supérieur à 1 Gio');
                    $active=glob($dir.'/*.json')?:[];
                    $reserved=0;
                    foreach($active as $p)$reserved+=(int)($this->library($p)['size']??0);
                    if(count($active)>=4||$reserved+$size>2147483648)throw new \InvalidArgumentException('Limite des imports temporaires atteinte');
                    if(disk_free_space($dir)<$size+67108864)throw new \InvalidArgumentException('Espace disque insuffisant');
                    $id=bin2hex(random_bytes(16));
                    $this->store($dir.'/'.$id.'.json',['title'=>$title,'category'=>$category,'duration'=>$duration,'size'=>$size,'format'=>$format]);
                    return $this->response(['id'=>$id,'offset'=>0]);
                }
                $id=$request->request->get('id','');
                if(!preg_match('/^[a-f0-9]{32}$/D',$id))throw new \InvalidArgumentException('Import inconnu');
                $metaPath=$dir.'/'.$id.'.json';$part=$dir.'/'.$id.'.part';
                if(!is_file($metaPath))return $this->response(['error'=>'Import expiré ou inconnu'],404);
                $meta=$this->library($metaPath);
                clearstatcache(true,$part);$offset=is_file($part)?filesize($part):0;
                if($action==='upload-status')return $this->response(['offset'=>$offset,'size'=>$meta['size']]);
                if($action==='upload-cancel'){@unlink($part);unlink($metaPath);return $this->response(['ok'=>true]);}
                if($action==='upload-chunk'){
                    $chunk=$request->files->get('chunk');
                    $position=filter_var($request->request->get('offset'),FILTER_VALIDATE_INT);
                    if(!$chunk instanceof \Symfony\Component\HttpFoundation\File\UploadedFile||!$chunk->isValid()||$position===false||$position<0||$chunk->getSize()<1||$chunk->getSize()>2097152)throw new \InvalidArgumentException('Bloc invalide');
                    if($position!==$offset)return $this->response(['error'=>'Position incorrecte','offset'=>$offset],409);
                    $data=file_get_contents($chunk->getPathname());
                    if($data===false||$offset+strlen($data)>$meta['size'])throw new \InvalidArgumentException('Bloc hors limites');
                    if($offset===0&&!$this->mediaHeader($data,$meta['format']??'webm'))throw new \InvalidArgumentException('Conteneur audiovisuel invalide');
                    $handle=fopen($part,'c+b');
                    if(!$handle)throw new \RuntimeException('Écriture impossible');
                    try {
                        if(fseek($handle,$offset)!==0||fwrite($handle,$data)!==strlen($data)||!fflush($handle)){ftruncate($handle,$offset);throw new \RuntimeException('Écriture incomplète');}
                    }finally{fclose($handle);}
                    chmod($part,0600);touch($metaPath);
                    return $this->response(['offset'=>$offset+strlen($data)]);
                }
                if($offset!==$meta['size']||!is_file($part))throw new \InvalidArgumentException('Import incomplet');
                $name=$id.'.'.($meta['format']??'webm');
                if(is_file($media.'/'.$name))throw new \RuntimeException('Collision de média');
                if(!rename($part,$media.'/'.$name))throw new \RuntimeException('Publication du média impossible');
                chmod($media.'/'.$name,0644);
                $library[$name]=['title'=>$meta['title'],'category'=>$meta['category'],'duration'=>$meta['duration']];
                try{$this->store($var.'/library.json',$library);}catch(\Throwable $e){rename($media.'/'.$name,$part);chmod($part,0600);throw $e;}
                unlink($metaPath);$record('IMPORT SEGMENTÉ',$meta['title']);
                return $this->response(['ok'=>true,'file'=>$name,'processing'=>\App\Service\MediaPlayback::state($var,$media,$name)['status']]);
            }
            if($action==='take'){
                $file=$request->request->get('file','');
                $title=trim($request->request->get('title',''));
                $duration=filter_var($request->request->get('duration'),FILTER_VALIDATE_FLOAT);
                if(!preg_match('/^[a-zA-Z0-9_-]+\.(webm|mp4|mkv|avi|mp3|wav|flac|ogg)$/D',$file)||!is_file($media.'/'.$file)||$title===''||strlen($title)>200||$duration===false||!is_finite($duration)||$duration<=0||$duration>86400)throw new \InvalidArgumentException('Média ou durée invalide');
                if(!isset($library[$file]['duration'])||$duration>$library[$file]['duration'])throw new \InvalidArgumentException('Durée média non vérifiée ou dépassée');
                $now=microtime(true);
                $this->store($var.'/antenna-mode.json',['mode'=>'manual','program'=>['file'=>$file,'title'=>$title,'start'=>$now,'end'=>$now+$duration]]);
                $record('TAKE',$title);
                return $this->response(['ok'=>true]);
            }
            if(in_array($action,['overlay-begin','overlay-chunk','overlay-cancel'],true)){
                $dir=$var.'/overlay-uploads';
                if(!is_dir($dir)&&!mkdir($dir,0700,true)&&!is_dir($dir))throw new \RuntimeException('Stockage temporaire indisponible');
                foreach(glob($dir.'/*.json')?:[] as $old){
                    if(filemtime($old)<time()-86400){$key=basename($old,'.json');if(preg_match('/^[a-f0-9]{32}$/D',$key)){@unlink($dir.'/'.$key.'.part');@unlink($old);}}
                }
                $owner=$user['username'];
                if($action==='overlay-begin'){
                    $size=filter_var($request->request->get('size'),FILTER_VALIDATE_INT);
                    if($size===false||$size<16||$size>209715200)throw new \InvalidArgumentException('Vidéo MP4 limitée à 200 Mio');
                    if(count(glob($dir.'/*.json')?:[])>=4||disk_free_space($dir)<$size+67108864)throw new \InvalidArgumentException('Stockage temporaire insuffisant');
                    $id=bin2hex(random_bytes(16));$this->store($dir.'/'.$id.'.json',['size'=>$size,'owner'=>$owner]);
                    return $this->response(['id'=>$id,'offset'=>0]);
                }
                $id=$request->request->get('id','');
                if(!preg_match('/^[a-f0-9]{32}$/D',$id))throw new \InvalidArgumentException('Import inconnu');
                $metaPath=$dir.'/'.$id.'.json';$part=$dir.'/'.$id.'.part';$meta=$this->library($metaPath);
                if(!$meta||($meta['owner']??null)!==$owner)return $this->response(['error'=>'Import expiré ou inconnu'],404);
                if($action==='overlay-cancel'){@unlink($part);@unlink($metaPath);return $this->response(['ok'=>true]);}
                clearstatcache(true,$part);$offset=is_file($part)?filesize($part):0;
                $position=filter_var($request->request->get('offset'),FILTER_VALIDATE_INT);
                if($position!==$offset)return $this->response(['error'=>'Position incorrecte','offset'=>$offset],409);
                $chunk=$request->files->get('chunk');
                if(!$chunk instanceof \Symfony\Component\HttpFoundation\File\UploadedFile||!$chunk->isValid()||$chunk->getSize()<1||$chunk->getSize()>524288)throw new \InvalidArgumentException('Bloc invalide');
                $data=file_get_contents($chunk->getPathname());
                if($data===false||$offset+strlen($data)>$meta['size']||($offset===0&&!$this->mediaHeader($data,'mp4')))throw new \InvalidArgumentException('Bloc MP4 invalide');
                $handle=fopen($part,'c+b');if(!$handle)throw new \RuntimeException('Écriture impossible');
                try{if(fseek($handle,$offset)!==0||fwrite($handle,$data)!==strlen($data)||!fflush($handle)){ftruncate($handle,$offset);throw new \RuntimeException('Écriture incomplète');}}finally{fclose($handle);}
                chmod($part,0600);touch($metaPath);
                return $this->response(['offset'=>$offset+strlen($data)]);
            }
            if($action==='branding'){
                $name=trim($request->request->get('name',''));
                $ticker=trim($request->request->get('ticker',''));
                $logo=trim($request->request->get('logo',''));
                $position=$request->request->get('position','top-right');
                $width=filter_var($request->request->get('width','12'),FILTER_VALIDATE_INT);
                if(strlen($name)>80||strlen($ticker)>500||strlen($logo)>24||!in_array($position,['top-right','top-left','bottom-right','bottom-left'],true)||$width===false||$width<5||$width>25)throw new \InvalidArgumentException('Habillage invalide');
                $next=['name'=>$name,'ticker'=>$ticker,'logo'=>$logo,'position'=>$position,'width'=>$width,'logoImage'=>$branding['logoImage']??null,'mireImage'=>$branding['mireImage']??null];
                $audioMode=$request->request->get('mireAudio',$branding['mireAudio']??'silent');
                $radio=trim($request->request->get('mireRadio',$branding['mireRadio']??''));
                $frequency=filter_var($request->request->get('mireFrequency',(string)($branding['mireFrequency']??1000)),FILTER_VALIDATE_INT);
                $volume=filter_var($request->request->get('mireVolume',(string)($branding['mireVolume']??15)),FILTER_VALIDATE_INT);
                if(!in_array($audioMode,['silent','tone','radio'],true)||!in_array($frequency,[400,440,800,1000],true)||$volume===false||$volume<0||$volume>100)throw new \InvalidArgumentException('Son de mire invalide');
                if($radio!==''||$audioMode==='radio'){
                    $url=parse_url($radio);
                    if(strlen($radio)>2048||!filter_var($radio,FILTER_VALIDATE_URL)||!is_array($url)||($url['scheme']??'')!=='https'||empty($url['host'])||isset($url['user'])||isset($url['pass'])||isset($url['fragment']))throw new \InvalidArgumentException('Flux radio HTTPS direct attendu, sans identifiants');
                }
                $next+=['guideLogoMono'=>$branding['guideLogoMono']??null,'guideAudio'=>$branding['guideAudio']??null,'guideBackground'=>$branding['guideBackground']??null,'clockBackground'=>$branding['clockBackground']??null];
                foreach(['guideColor'=>'#ffffff','guideAccent'=>'#f2d89b','clockColor'=>'#ebebeb','clockAccent'=>'#b53838','continuityBg'=>'#141b35'] as $key=>$default){
                    $value=$request->request->get($key,$branding[$key]??$default);
                    if(!preg_match('/^#[0-9a-fA-F]{6}$/D',$value))throw new \InvalidArgumentException('Couleur invalide');
                    $next[$key]=$value;
                }
                foreach(['guideFont'=>['eurostile','serif','sans-serif','monospace'],'clockStyle'=>['classic','minimal','numbers']] as $key=>$choices){
                    $value=$request->request->get($key,$branding[$key]??$choices[0]);
                    if(!in_array($value,$choices,true))throw new \InvalidArgumentException('Style invalide');
                    $next[$key]=$value;
                }
                foreach(['guideSize'=>[80,130,100],'clockSize'=>[50,85,85],'guideVolume'=>[0,100,80],'clockVolume'=>[0,100,55]] as $key=>[$min,$max,$default]){
                    $value=filter_var($request->request->get($key,(string)($branding[$key]??$default)),FILTER_VALIDATE_INT);
                    if($value===false||$value<$min||$value>$max)throw new \InvalidArgumentException('Réglage hors limites');
                    $next[$key]=$value;
                }
                $next+=['mireAudio'=>$audioMode,'mireRadio'=>$radio,'mireFrequency'=>$frequency,'mireVolume'=>$volume];
                $next['analogVideo']=$branding['analogVideo']??null;
                $next['analogEnabled']=$request->request->get('analogEnabled',($branding['analogEnabled']??false)?'1':'0')==='1';
                $opacity=filter_var($request->request->get('analogOpacity',(string)($branding['analogOpacity']??15)),FILTER_VALIDATE_INT);
                $blend=$request->request->get('analogBlend',$branding['analogBlend']??'screen');
                $targets=explode(',',$request->request->get('analogTargets',implode(',',$branding['analogTargets']??['video','news','ads','generics','clock','guide','mire'])));
                $targets=array_values(array_unique(array_filter($targets,fn($v)=>$v!=='')));
                if($opacity===false||$opacity<0||$opacity>100||!in_array($blend,['screen','normal','overlay','multiply'],true)||array_diff($targets,['video','news','ads','generics','clock','guide','mire']))throw new \InvalidArgumentException('Effet analogique invalide');
                $next+=['analogOpacity'=>$opacity,'analogBlend'=>$blend,'analogTargets'=>$targets];
                $dir=$var.'/identity';
                if(!is_dir($dir)&&!mkdir($dir,0700,true)&&!is_dir($dir))throw new \RuntimeException('Stockage indisponible');
                $new=[];
                try{
                    foreach(['logoImage','guideLogoMono','mireImage','guideBackground','clockBackground'] as $field){
                        if($request->request->get('remove_'.$field)==='1')$next[$field]=null;
                        $file=$request->files->get($field);
                        if(!$file)continue;
                        if(!$file instanceof \Symfony\Component\HttpFoundation\File\UploadedFile||!$file->isValid()||$file->getSize()>5242880)throw new \InvalidArgumentException('Image trop volumineuse (5 Mio maximum)');
                        $info=@getimagesize($file->getPathname());
                        if(!$info||!in_array($info[2],[IMAGETYPE_PNG,IMAGETYPE_JPEG,IMAGETYPE_WEBP],true)||$info[0]<1||$info[1]<1||$info[0]>4096||$info[1]>4096||$info[0]*$info[1]>10000000)throw new \InvalidArgumentException('Image PNG, JPEG ou WebP valide attendue');
                        $ext=match($info[2]){IMAGETYPE_PNG=>'png',IMAGETYPE_JPEG=>'jpg',IMAGETYPE_WEBP=>'webp'};
                        $id=bin2hex(random_bytes(16)).'.'.$ext;
                        $file->move($dir,$id);chmod($dir.'/'.$id,0600);$new[]=$id;
                        $next[$field]=$id;
                    }
                    if($request->request->get('remove_guideAudio')==='1')$next['guideAudio']=null;
                    $audio=$request->files->get('guideAudio');
                    if($audio){
                        if(!$audio instanceof \Symfony\Component\HttpFoundation\File\UploadedFile||!$audio->isValid()||$audio->getSize()>20971520)throw new \InvalidArgumentException('Audio limité à 20 Mio');
                        $mime=(new \finfo(FILEINFO_MIME_TYPE))->file($audio->getPathname());
                        $ext=match($mime){'audio/mpeg'=>'mp3','audio/wav','audio/x-wav','audio/vnd.wave'=>'wav','audio/ogg','application/ogg'=>'ogg',default=>null};
                        if(!$ext)throw new \InvalidArgumentException('Audio MP3, WAV ou OGG attendu');
                        $id=bin2hex(random_bytes(16)).'.'.$ext;$audio->move($dir,$id);chmod($dir.'/'.$id,0600);$new[]=$id;$next['guideAudio']=$id;
                    }
                    if($request->request->get('remove_analogVideo')==='1')$next['analogVideo']=null;
                    $video=$request->files->get('analogVideo');
                    if($video){
                        if(!$video instanceof \Symfony\Component\HttpFoundation\File\UploadedFile||!$video->isValid()||$video->getSize()>209715200||$video->getSize()<12)throw new \InvalidArgumentException('Vidéo MP4 limitée à 200 Mio');
                        $header=file_get_contents($video->getPathname(),false,null,0,12);
                        $mime=(new \finfo(FILEINFO_MIME_TYPE))->file($video->getPathname());
                        if(substr($header,4,4)!=='ftyp'||$mime!=='video/mp4')throw new \InvalidArgumentException('Vidéo MP4 valide attendue');
                        $id=bin2hex(random_bytes(16)).'.mp4';$video->move($dir,$id);chmod($dir.'/'.$id,0600);$new[]=$id;$next['analogVideo']=$id;
                    }
                    $staged=$request->request->get('analogUpload','');
                    if($staged!==''){
                        if(!preg_match('/^[a-f0-9]{32}$/D',$staged)||$video)throw new \InvalidArgumentException('Import vidéo invalide');
                        $metaPath=$var.'/overlay-uploads/'.$staged.'.json';$part=$var.'/overlay-uploads/'.$staged.'.part';$meta=$this->library($metaPath);
                        if(!$meta||($meta['owner']??null)!==$user['username']||!is_file($part)||filesize($part)!==$meta['size']||$meta['size']>209715200)throw new \InvalidArgumentException('Import vidéo incomplet');
                        if((new \finfo(FILEINFO_MIME_TYPE))->file($part)!=='video/mp4')throw new \InvalidArgumentException('Vidéo MP4 valide attendue');
                        $id=bin2hex(random_bytes(16)).'.mp4';if(!rename($part,$dir.'/'.$id))throw new \RuntimeException('Stockage vidéo indisponible');
                        chmod($dir.'/'.$id,0600);$new[]=$id;$next['analogVideo']=$id;@unlink($metaPath);
                    }
                    if(!$next['analogVideo'])$next['analogEnabled']=false;
                    $this->store($var.'/branding.json',$next);
                }catch(\Throwable $e){foreach($new as $id)@unlink($dir.'/'.$id);throw $e;}
                foreach(['logoImage','guideLogoMono','mireImage','guideAudio','guideBackground','clockBackground','analogVideo'] as $field){
                    $old=$branding[$field]??null;
                    if(is_string($old)&&$old!==$next[$field]&&preg_match('/^[a-f0-9]{32}\.(png|jpg|webp|mp3|wav|ogg|mp4)$/D',$old)&&!in_array($old,[$next['logoImage'],$next['guideLogoMono'],$next['mireImage'],$next['guideAudio'],$next['guideBackground'],$next['clockBackground'],$next['analogVideo']],true))@unlink($dir.'/'.$old);
                }
                $record('HABILLAGE','Paramètres publiés');
                return $this->response(['ok'=>true]);
            }
            if($action==='news-save'){
                $id=$request->request->get('id','');
                $title=trim($request->request->get('title',''));
                $script=$request->request->get('script','');
                $kind=$request->request->get('kind','JT');
                $status=$request->request->get('status','draft');
                if($title===''||strlen($title)>200||strlen($script)>50000||!in_array($kind,['JT','Météo du Front','Communiqué','Reportage'],true)||!in_array($status,['draft','review','approved','archived'],true))throw new \InvalidArgumentException('Sujet invalide');
                if($role==='journalist'&&(!in_array($status,['draft','review'],true)||($id!==''&&(!in_array($news[$id]['status']??'',['draft','review'],true)||($news[$id]['author']??'')!==$user['username']))))return $this->response(['error'=>'Validation réservée à la rédaction en chef ou sujet non attribué'],403);
                if($id===''){if(count($news)>=1000)throw new \InvalidArgumentException('Limite de sujets atteinte');$id=bin2hex(random_bytes(12));}
                elseif(!isset($news[$id]))throw new \InvalidArgumentException('Sujet inconnu');
                $news[$id]=['id'=>$id,'title'=>$title,'script'=>$script,'kind'=>$kind,'status'=>$status,'author'=>$news[$id]['author']??$user['username'],'updated'=>gmdate('c')];
                $this->store($var.'/newsroom.json',$news);
                $record('RÉDACTION',$title.' / '.$status);
                return $this->response(['ok'=>true,'id'=>$id]);
            }
            if($action==='mode'){
                $nextMode=$request->request->get('mode','');
                if(!in_array($nextMode,['auto','mire'],true))throw new \InvalidArgumentException('Mode invalide');
                $this->store($var.'/antenna-mode.json',['mode'=>$nextMode,'at'=>gmdate('c')]);
                $record('MODE',$nextMode);
                return $this->response(['ok'=>true]);
            }
            if($action==='history'){
                $id=$request->request->get('id','');
                foreach($history as $h)if($h['id']===$id)return $this->response(['entries'=>$h['entries'],'revision'=>$revision]);
                return $this->response(['error'=>'Version inconnue'],404);
            }
            if(in_array($action,['schedule','schedule-submit','schedule-approve','schedule-reject'],true)){
                $body=json_decode($request->getContent(),true,512,JSON_THROW_ON_ERROR);
                if(!is_array($body))throw new \InvalidArgumentException('Conducteur invalide');
                if($action!=='schedule-submit'&&$role!=='director')return $this->response(['error'=>'Publication réservée au directeur'],403);
                $reviewId=null;
                if(in_array($action,['schedule-approve','schedule-reject'],true)){
                    $reviewId=$body['id']??'';
                    if(!is_string($reviewId)||!isset($reviews[$reviewId])||$reviews[$reviewId]['status']!=='pending')return $this->response(['error'=>'Demande indisponible'],409);
                    if($action==='schedule-reject'){
                        $reviews[$reviewId]['status']='rejected';$reviews[$reviewId]['reviewedBy']=$user['username']?:'root';$reviews[$reviewId]['reviewedAt']=gmdate('c');
                        $this->store($var.'/schedule-reviews.json',$reviews);$record('VALIDATION','Refus / '.$reviewId);
                        return $this->response(['ok'=>true]);
                    }
                    if(!\App\Service\ScheduleReview::canPublish($reviews[$reviewId],$revision))return $this->response(['error'=>'Conducteur de base modifié : soumettre une nouvelle version'],409);
                    $body=$reviews[$reviewId];
                }
                if(($body['revision']??null)!==$revision)return $this->response(['error'=>'Le conducteur a changé. Recharger avant de modifier.'],409);
                if(!is_array($body['entries']??null)||!array_is_list($body['entries'])||count($body['entries'])>5000)throw new \InvalidArgumentException('Conducteur invalide');
                $next=Schedule::validate($body['entries']);
                foreach($next as $e){
                    if(!Schedule::generated($e['file'])&&!is_file($media.'/'.$e['file']))throw new \InvalidArgumentException('Média absent : '.$e['file']);
                    if(isset($library[$e['file']]['duration']) && ($e['offset']??0)+$e['duration']>$library[$e['file']]['duration']+0.5)throw new \InvalidArgumentException('Durée supérieure au média : '.$e['file']);
                }
                if($action==='schedule-submit'){
                    if(count(array_filter($reviews,fn($r)=>$r['status']==='pending'))>=30)throw new \InvalidArgumentException('Trop de demandes en attente');
                    $review=\App\Service\ScheduleReview::submit($next,$revision,$user['username']?:'root',time());
                    $reviews[$review['id']]=$review;
                    while(count($reviews)>100){foreach($reviews as $key=>$item)if($item['status']!=='pending'){unset($reviews[$key]);break;}}
                    $this->store($var.'/schedule-reviews.json',$reviews);$record('VALIDATION','Soumission / '.$review['id']);
                    return $this->response(['ok'=>true,'id'=>$review['id']]);
                }
                if($next!==$entries){
                    array_unshift($history,['id'=>bin2hex(random_bytes(12)),'at'=>gmdate('c'),'actor'=>$user['username']?:'root','entries'=>$entries]);
                    $this->store($var.'/schedule-history.json',array_slice($history,0,20));
                    Schedule::save($var.'/schedule.json',$next);
                    $record('CONDUCTEUR',count($next).' programmes');
                }
                if($reviewId!==null){
                    $reviews[$reviewId]['status']='published';$reviews[$reviewId]['reviewedBy']=$user['username']?:'root';$reviews[$reviewId]['reviewedAt']=gmdate('c');
                    $this->store($var.'/schedule-reviews.json',$reviews);$record('VALIDATION','Publication / '.$reviewId);
                }
                return $this->response(['ok'=>true]);
            }
            if($action==='delete'){
                $name=$request->request->get('file','');
                if(!preg_match('/^[a-zA-Z0-9_-]+\.(webm|mp4|mkv|avi|mp3|wav|flac|ogg)$/D',$name)||!is_file($media.'/'.$name))throw new \InvalidArgumentException('Média inconnu');
                foreach($production as $p)if($p['file']===$name)throw new \InvalidArgumentException('Média référencé dans la production');
                foreach($projects as $project){foreach(array_merge($project['slots'],$project['entries']) as $item)if(($item['file']??null)===$name)throw new \InvalidArgumentException('Média utilisé dans un projet');if(in_array($name,$project['settings'],true))throw new \InvalidArgumentException('Média utilisé dans un profil de projet');}
                if(in_array($name,$profile,true))throw new \InvalidArgumentException('Média utilisé dans la configuration');
                foreach($catalogue as $item)if(($item['file']??null)===$name)throw new \InvalidArgumentException('Média associé au catalogue');
                if($mode==='manual'&&($control['program']['file']??null)===$name)throw new \InvalidArgumentException('Média en diffusion');
                foreach($entries as $e)if($e['file']===$name)throw new \InvalidArgumentException('Média référencé dans le conducteur');
                foreach($history as $h)foreach($h['entries'] as $e)if($e['file']===$name)throw new \InvalidArgumentException('Média conservé par une version historique');
                foreach($templates as $template)foreach($template['entries'] as $e)if($e['file']===$name)throw new \InvalidArgumentException('Média référencé dans un modèle');
                if(!unlink($media.'/'.$name))throw new \RuntimeException('Suppression impossible');
                unset($library[$name]);$this->store($var.'/library.json',$library);
                return $this->response(['ok'=>true]);
            }
            if($action==='media-probe'||$action==='media-markers'){
                $body=json_decode($request->getContent(),true,512,JSON_THROW_ON_ERROR);
                if($action==='media-markers'){
                    $name=$body['file']??'';
                    if(!is_string($name)||!isset($library[$name])||!is_file($media.'/'.$name))throw new \InvalidArgumentException('Média inconnu');
                    $library[$name]['markers']=\App\Service\MediaAnalysis::markers($body['markers']??[],(float)$library[$name]['duration']);
                }else{
                    $rows=$body['media']??null;
                    if(!is_array($rows)||!array_is_list($rows)||count($rows)>5000)throw new \InvalidArgumentException('Rapport invalide');
                    $count=0;$skipped=0;
                    foreach($rows as $row){
                        $name=$row['file']??'';
                        if(!is_string($name)||!isset($library[$name])||!is_file($media.'/'.$name)){$skipped++;continue;}
                        $library[$name]['probe']=\App\Service\MediaAnalysis::probe($row,filesize($media.'/'.$name));$count++;
                    }
                }
                $this->store($var.'/library.json',$library);$record('ANALYSE MÉDIA',$action);
                return $this->response(['ok'=>true,'count'=>$count??1,'skipped'=>$skipped??0]);
            }
            if($action==='upload'||$action==='metadata'){
                $title=trim($request->request->get('title',''));
                $category=$request->request->get('category','Autre');
                $duration=filter_var($request->request->get('duration'),FILTER_VALIDATE_FLOAT);
                if($title===''||strlen($title)>200||!in_array($category,self::MEDIA_CATEGORIES,true)||$duration===false||!is_finite($duration)||$duration<=0||$duration>86400)throw new \InvalidArgumentException('Métadonnées invalides');
                if($action==='upload'){
                    $file=$request->files->get('media');
                    if(!$file instanceof \Symfony\Component\HttpFoundation\File\UploadedFile||!$file->isValid())throw new \InvalidArgumentException('Envoi invalide ou trop volumineux');
                    $size=$file->getSize();
                    $format=strtolower($file->getClientOriginalExtension());
                    if($size<4||$size>536870912||!$this->mediaHeader((string)file_get_contents($file->getPathname(),false,null,0,16),$format))throw new \InvalidArgumentException('Conteneur audiovisuel attendu (512 Mio maximum)');
                    $name=bin2hex(random_bytes(16)).'.'.$format;
                    if(!is_dir($media))throw new \RuntimeException('Médiathèque indisponible');
                    $file->move($media,$name);chmod($media.'/'.$name,0644);
                }else{
                    $name=$request->request->get('file','');
                    if(!preg_match('/^[a-zA-Z0-9_-]+\.(webm|mp4|mkv|avi|mp3|wav|flac|ogg)$/D',$name)||!is_file($media.'/'.$name))throw new \InvalidArgumentException('Média inconnu');
                    foreach($entries as $e)if($e['file']===$name && ($e['offset']??0)+$e['duration']>$duration+0.5)throw new \InvalidArgumentException('Durée incompatible avec le conducteur');
                }
                $library[$name]=array_replace($library[$name]??[],['title'=>$title,'category'=>$category,'duration'=>$duration]);
                $this->store($var.'/library.json',$library);
                $record($action==='upload'?'IMPORT MÉDIA':'MÉTADONNÉES',$title);
                return $this->response(['ok'=>true,'file'=>$name,'processing'=>\App\Service\MediaPlayback::state($var,$media,$name)['status']]);
            }
            return $this->response(['error'=>'Action inconnue'],404);
        } catch(\InvalidArgumentException|\JsonException $e){return $this->response(['error'=>$e->getMessage()],422);}
        catch(\Throwable $e){error_log((string)$e);return $this->response(['error'=>'Erreur interne de la régie'],500);}
        finally{flock($lock,LOCK_UN);fclose($lock);}
    }
}
