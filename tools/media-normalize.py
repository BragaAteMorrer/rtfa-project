#!/usr/bin/env python3
"""Normalize newly imported video files once; preserve source identifiers."""
import argparse, fcntl, hashlib, json, os, re, shutil, subprocess, tempfile, time
from pathlib import Path
VIDEO=re.compile(r"[a-zA-Z0-9_-]+\.(avi|mkv|webm|mp4)$")
DERIVATIVE=re.compile(r"rtfa-web-[a-f0-9]{64}\.mp4$")
def fingerprint(path):
    s=path.stat()
    return {"size":s.st_size,"mtime":int(s.st_mtime)}
def probe(path):
    return json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(path)],timeout=60))
def compatible(info):
    streams=info.get("streams",[])
    videos=[s for s in streams if s.get("codec_type")=="video"]
    audio=[s for s in streams if s.get("codec_type")=="audio"]
    return bool(videos) and videos[0].get("codec_name")=="h264" and videos[0].get("pix_fmt")=="yuv420p" and all(s.get("codec_name")=="aac" for s in audio)
def store(path,data):
    with tempfile.NamedTemporaryFile(mode="w",dir=path.parent,delete=False) as f:
        json.dump(data,f); temp=Path(f.name)
    os.replace(temp,path)
def process(src,media,state):
    fp=fingerprint(src); key=hashlib.sha256(src.name.encode()).hexdigest()
    record=state/(key+".json")
    try: old=json.loads(record.read_text())
    except (OSError,ValueError): old={}
    if all(old.get(k)==v for k,v in fp.items()):
        if old.get("status")=="native":return
        if old.get("status")=="ready" and (media/old.get("output","")).is_file():return
        if old.get("status")=="failed" and time.time()-old.get("at",0)<3600:return
    store(record,{**fp,"status":"processing","at":int(time.time())})
    tmp=None
    try:
        info=probe(src)
        if src.suffix==".mp4" and compatible(info):
            store(record,{**fp,"status":"native"});return
        ident=hashlib.sha256((src.name+":"+str(fp["size"])+":"+str(fp["mtime"])).encode()).hexdigest()
        output="rtfa-web-"+ident+".mp4"
        if shutil.disk_usage(media).free<max(fp["size"]*2,128*1024*1024):raise RuntimeError("Insufficient disk space")
        fd,temp=tempfile.mkstemp(prefix=".normalize-",suffix=".part",dir=media);os.close(fd);tmp=Path(temp)
        args=["ffmpeg","-nostdin","-hide_banner","-loglevel","error","-y","-i",str(src),"-map","0:v:0","-map","0:a:0?"]
        if compatible(info):args+=["-c","copy"]
        else:args+=["-c:v","libx264","-preset","veryfast","-crf","20","-vf","scale=trunc(iw/2)*2:trunc(ih/2)*2","-pix_fmt","yuv420p","-threads","2","-c:a","aac","-b:a","128k"]
        args+=["-movflags","+faststart","-f","mp4",str(tmp)]
        print("Normalizing",src.name,flush=True)
        subprocess.run(args,check=True,timeout=7200)
        result=probe(tmp)
        if not compatible(result):raise RuntimeError("Incompatible output")
        original_duration=float(info["format"]["duration"]); output_duration=float(result["format"]["duration"])
        if abs(original_duration-output_duration)>max(1,original_duration*.005):raise RuntimeError("Duration mismatch")
        if fingerprint(src)!=fp:raise RuntimeError("Source changed during conversion")
        os.chmod(tmp,0o644);os.replace(tmp,media/output)
        store(record,{**fp,"status":"ready","output":output})
        print("Ready",src.name,flush=True)
    except Exception as e:
        store(record,{**fp,"status":"failed","at":int(time.time())})
        print("Conversion failed",src.name,str(e),flush=True)
    finally:
        if tmp is not None:tmp.unlink(missing_ok=True)
def main():
    p=argparse.ArgumentParser();p.add_argument("--root",type=Path,required=True);p.add_argument("--limit",type=int,default=2);a=p.parse_args()
    media=a.root/"shared/media";var=a.root/"shared/var";state=var/"media-processing";state.mkdir(mode=0o700,exist_ok=True)
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):raise SystemExit("FFmpeg/FFprobe unavailable")
    with (state/"worker.lock").open("a") as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:return
        # The library is the commit marker for completed uploads.
        library=json.loads((var/"library.json").read_text()) if (var/"library.json").exists() else {}
        count=0
        for name in library:
            if not VIDEO.fullmatch(name) or DERIVATIVE.fullmatch(name):continue
            src=media/name
            if not src.is_file():continue
            fp=fingerprint(src);record=state/(hashlib.sha256(name.encode()).hexdigest()+".json")
            try:old=json.loads(record.read_text())
            except (OSError,ValueError):old={}
            if all(old.get(k)==v for k,v in fp.items()) and (old.get("status")=="native" or (old.get("status")=="ready" and (media/old.get("output","")).is_file()) or (old.get("status")=="failed" and time.time()-old.get("at",0)<3600)):continue
            process(src,media,state);count+=1
            if count>=a.limit:break
if __name__=="__main__":main()
