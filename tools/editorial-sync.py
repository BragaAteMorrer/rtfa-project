#!/usr/bin/env python3
"""Trusted operator manifest, HTTPS/FTPS/Drive file IDs; stage only, never approve rights."""
import argparse, hashlib, json, os, re, subprocess, tempfile, fcntl
from pathlib import Path
from urllib.parse import urlsplit, quote
from urllib.request import Request, build_opener, HTTPRedirectHandler
import importlib.util
MAX=2*1024**3
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
def source_url(row):
    kind=row['kind']
    if kind=='drive':
        ident=row['id']
        if not re.fullmatch(r'[A-Za-z0-9_-]{10,200}',ident):raise ValueError('Invalid Drive ID')
        return 'https://www.googleapis.com/drive/v3/files/'+ident+'?alt=media'
    url=row['url'];p=urlsplit(url)
    if kind not in ('https','ftps') or p.scheme!=kind or not p.hostname or p.username or p.password or p.fragment:raise ValueError('Invalid source')
    return url
def download(row,target,hosts,max_bytes):
    url=source_url(row);host=urlsplit(url).hostname
    if host not in hosts:raise ValueError('Source host not allowed')
    if row['kind']=='ftps':
        # Explicit TLS, no redirect, credentials in a private curl netrc file if needed.
        cmd=['curl','--disable','--fail','--silent','--show-error','--proto','=ftps','--connect-timeout','20','--max-time','900','--max-filesize',str(max_bytes),'--output',str(target)]
        if row.get('netrc_env'):
            name=row['netrc_env']
            if not re.fullmatch(r'RTFA_[A-Z0-9_]+',name):raise ValueError('Invalid secret reference')
            cmd+=['--netrc-file',os.environ[name]]
        subprocess.run(cmd+['--',url],check=True,timeout=920)
    else:
        headers={}
        if row['kind']=='drive':headers['Authorization']='Bearer '+os.environ['RTFA_DRIVE_ACCESS_TOKEN']
        with build_opener(NoRedirect()).open(Request(url,headers=headers),timeout=30) as response,target.open('wb') as out:
            size=0
            while chunk:=response.read(1024*1024):
                size+=len(chunk)
                if size>max_bytes:raise ValueError('Size limit exceeded')
                out.write(chunk)
    if not 0<target.stat().st_size<=max_bytes:raise ValueError('Invalid size')
def digest(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda:f.read(1024*1024),b''):h.update(chunk)
    return h.hexdigest()
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--root',type=Path,required=True);p.add_argument('--manifest',type=Path,required=True);p.add_argument('--apply',action='store_true');a=p.parse_args()
    cfg=json.loads(a.manifest.read_text());hosts=set(cfg['allowedHosts']);rows=cfg['sources']
    if len(rows)>20:raise ValueError('Maximum 20 sources per pass')
    var=a.root/'shared/var';media=a.root/'shared/media';runtime=a.root/'runtime'
    for row in rows:
        url=source_url(row)
        if urlsplit(url).hostname not in hosts or row.get('authorized') is not True:raise ValueError('Source authorization required')
        if not re.fullmatch(r'[a-f0-9]{64}',row['sha256']) or row['extension'] not in ['mp4','avi','mkv','webm','mp3','wav','ogg','flac']:raise ValueError('Checksum and extension required')
    if not a.apply:print(f'{len(rows)} authorized source definitions; dry run, no downloads');return
    runtime.mkdir(exist_ok=True)
    spec=importlib.util.spec_from_file_location('probe',Path(__file__).with_name('media-probe.py'));probe=importlib.util.module_from_spec(spec);spec.loader.exec_module(probe)
    with (runtime/'editorial-sync.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        for row in rows:
            name=row['sha256'][:40]+'.'+row['extension'];dest=media/name
            with tempfile.TemporaryDirectory(dir=runtime) as td:
                tmp=Path(td)/name
                if dest.exists():
                    if digest(dest)!=row['sha256']:raise ValueError('Existing media checksum mismatch')
                    path=dest
                else:
                    download(row,tmp,hosts,min(MAX,int(row.get('maxBytes',MAX))))
                    if digest(tmp)!=row['sha256']:raise ValueError('Checksum mismatch')
                    path=tmp
                info=probe.analyze(path)
                if not info['duration'] or info['duration']>86400 or not (info['videoCodec'] or info['audioCodec']):raise ValueError('Invalid media')
                # Same filesystem, atomic move; existing library metadata preserved.
                with (var/'regie.lock').open('a') as regie:
                    fcntl.flock(regie,fcntl.LOCK_EX)
                    lp=var/'library.json';library=json.loads(lp.read_text()) if lp.exists() else {}
                    if path==tmp and not dest.exists():os.chmod(tmp,0o644);os.replace(tmp,dest)
                    if digest(dest)!=row['sha256']:raise ValueError('Destination mismatch')
                    if name not in library:
                        title=row.get('title','').strip();category=row.get('category','Autre')
                        if not title or len(title)>200 or len(category)>100:raise ValueError('Invalid metadata')
                        library[name]={'title':title,'category':category,'duration':info['duration']}
                        fd,t=tempfile.mkstemp(dir=var,prefix='library-')
                        try:
                            with os.fdopen(fd,'w') as f:json.dump(library,f,ensure_ascii=False)
                            os.replace(t,lp)
                        finally:
                            if os.path.exists(t):os.unlink(t)
                print('Available:',name,flush=True)
if __name__=='__main__':main()
