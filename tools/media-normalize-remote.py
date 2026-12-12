#!/usr/bin/env python3
"""External normalization worker for hosts without FFmpeg. Never modifies original media."""
import argparse, hashlib, importlib.util, json, re, subprocess, tempfile, time
from pathlib import Path
spec=importlib.util.spec_from_file_location("normalizer",Path(__file__).with_name("media-normalize.py"))
n=importlib.util.module_from_spec(spec);spec.loader.exec_module(n)
def main():
    p=argparse.ArgumentParser();p.add_argument("--host",required=True);p.add_argument("--identity",required=True);p.add_argument("--known-hosts",required=True);p.add_argument("--limit",type=int,default=4);a=p.parse_args()
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.@-]*",a.host):p.error("Invalid host")
    opts=["-i",a.identity,"-o","StrictHostKeyChecking=yes","-o","BatchMode=yes","-o","ConnectTimeout=20","-o","UserKnownHostsFile="+a.known_hosts]
    root="rtfa-deploy/shared";media=root+"/media";state=root+"/var/media-processing"
    def remote(cmd):return subprocess.check_output(["ssh",*opts,a.host,cmd],timeout=90)
    def copy(src,dst):subprocess.run(["scp",*opts,src,dst],check=True,timeout=600)
    remote(f"mkdir -p {state}; chmod 700 {state}")
    library=json.loads(remote(f'if test -f {root}/var/library.json; then cat {root}/var/library.json; else printf "{{}}"; fi'))
    count=0;failed=0
    for name in sorted(library,key=lambda x:(not x.endswith((".avi",".mkv",".webm")),x)):
        if not n.VIDEO.fullmatch(name) or n.DERIVATIVE.fullmatch(name):continue
        key=hashlib.sha256(name.encode()).hexdigest();src=media+"/"+name;record=state+"/"+key+".json"
        raw=remote(f"if test -f {src}; then stat -c '%s %Y' {src}; fi").decode().split()
        if len(raw)!=2:continue
        fp={"size":int(raw[0]),"mtime":int(raw[1])}
        try:old=json.loads(remote(f"if test -f {record}; then cat {record}; else printf '{{}}'; fi"))
        except ValueError:old={}
        if all(old.get(k)==v for k,v in fp.items()):
            if old.get("status")=="native":continue
            if old.get("status")=="ready" and n.DERIVATIVE.fullmatch(old.get("output","")) and remote(f"test ! -f {media}/{old['output']} || echo yes").strip():continue
            if old.get("status")=="failed" and time.time()-old.get("at",0)<3600:continue
        if count>=a.limit:break
        count+=1
        with tempfile.TemporaryDirectory() as t:
            tmp=Path(t);local=tmp/"media";local.mkdir();st=tmp/"state";st.mkdir();file=local/name
            print("Downloading",name,flush=True)
            copy(a.host+":"+src,str(file))
            import os
            os.utime(file,(fp["mtime"],fp["mtime"]))
            if n.fingerprint(file)!=fp:raise RuntimeError("Downloaded file changed")
            n.process(file,local,st)
            result=json.loads((st/(key+".json")).read_text())
            if result["status"]=="ready":
                out=result["output"]
                if not n.DERIVATIVE.fullmatch(out):raise RuntimeError("Invalid output")
                partial=media+"/."+out+".part"
                copy(str(local/out),a.host+":"+partial)
                remote(f"test \"$(stat -c '%s %Y' {src})\" = '{fp['size']} {fp['mtime']}' && chmod 644 {partial} && mv -f {partial} {media}/{out}")
            if result["status"]=="failed":failed+=1
            localrecord=st/(key+".json")
            copy(str(localrecord),a.host+":"+record+".part")
            remote(f"test \"$(stat -c '%s %Y' {src})\" = '{fp['size']} {fp['mtime']}' && chmod 600 {record}.part && mv -f {record}.part {record}")
            print(name,result["status"],flush=True)
    print(f"Processed {count}, failed {failed}",flush=True)
    if failed:raise SystemExit(1)
if __name__=="__main__":main()
