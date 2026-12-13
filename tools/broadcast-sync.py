#!/usr/bin/env python3
"""Download the published schedule and media over SSH, prepare HLS locally, then activate it."""
import argparse
import datetime as dt
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--host",required=True,help="SSH user@host or SSH config alias")
    p.add_argument("--remote-root",default="rtfa-deploy",help="Path relative to SSH home")
    p.add_argument("--start",required=True,help="ISO timestamp including timezone")
    p.add_argument("--hours",type=float,default=6)
    p.add_argument("--mire",required=True,type=Path)
    p.add_argument("--allow-static-continuity",action="store_true")
    p.add_argument("--identity",type=Path)
    p.add_argument("--known-hosts",type=Path)
    p.add_argument("--port",type=int,default=22)
    a=p.parse_args()
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.@-]*",a.host) or not re.fullmatch(r"[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*",a.remote_root):
        p.error("Invalid host or remote path")
    if not 1<=a.port<=65535:p.error("Invalid SSH port")
    if not a.mire.is_file():p.error("Test card image missing")
    root=a.remote_root
    ssh=["ssh","-o","StrictHostKeyChecking=yes","-p",str(a.port)]
    scp=["scp","-o","StrictHostKeyChecking=yes","-P",str(a.port)]
    if a.identity:
        ssh+=["-i",str(a.identity)]
        scp+=["-i",str(a.identity)]
    if a.known_hosts:
        for command in (ssh,scp):
            command.extend(["-o",f"UserKnownHostsFile={a.known_hosts}"])
    def remote(command):
        return subprocess.check_output(ssh+[a.host,command])
    start=dt.datetime.fromisoformat(a.start.replace("Z","+00:00"))
    if start.tzinfo is None:p.error("Timezone required")
    end=start.timestamp()+a.hours*3600
    with tempfile.TemporaryDirectory(prefix="rtfa-hls-") as tmp:
        base=Path(tmp);schedule=base/"schedule.json";media=base/"media";media.mkdir()
        schedule.write_bytes(remote(f'if test -f {root}/shared/var/schedule.json; then cat {root}/shared/var/schedule.json; else printf "[]"; fi'))
        entries=json.loads(schedule.read_bytes())
        needed=set()
        for e in entries:
            t=dt.datetime.fromisoformat(e["start"].replace("Z","+00:00")).timestamp()
            if t+float(e["duration"])<=start.timestamp() or t>=end:continue
            f=e["file"]
            if f in ("@guide","@clock","@blue"):continue
            if not re.fullmatch(r"[a-zA-Z0-9_-]+\.(mp4|webm|mkv|avi|mp3|wav|flac|ogg)",f):raise ValueError("Invalid media filename")
            needed.add(f)
        for f in sorted(needed):
            print("Downloading",f,flush=True)
            subprocess.run(scp+[f"{a.host}:{root}/shared/media/{f}",str(media/f)],check=True)
        identity=base/"identity";identity.mkdir()
        for name in ("branding.json","library.json","traffic-profile.json"):
            (base/name).write_bytes(remote(f'if test -f {root}/shared/var/{name}; then cat {root}/shared/var/{name}; else printf "{{}}"; fi'))
        branding=json.loads((base/"branding.json").read_bytes())
        for key in ("logoImage","guideLogoMono","mireImage","guideBackground","clockBackground","guideAudio","analogVideo"):
            f=branding.get(key,"")
            if not f:continue
            if not re.fullmatch(r"[a-f0-9]{32}\.(png|jpg|webp|mp3|wav|ogg|mp4)",f):raise ValueError("Invalid identity asset")
            subprocess.run(scp+[f"{a.host}:{root}/shared/var/identity/{f}",str(identity/f)],check=True)
        if remote(f"test -r {root}/shared/fonts/eurostile.ttf && echo yes || echo no").strip()==b"yes":
            (base/"fonts").mkdir()
            subprocess.run(scp+[f"{a.host}:{root}/shared/fonts/eurostile.ttf",str(base/"fonts/eurostile.ttf")],check=True)
        out=base/"out"
        cmd=[sys.executable,str(Path(__file__).with_name("prepare-broadcast.py")),"--schedule",str(schedule),"--media",str(media),"--start",a.start,"--hours",str(a.hours),"--mire",str(a.mire.resolve()),"--out",str(out)]
        cmd += ["--branding",str(base/"branding.json"),"--identity-dir",str(identity),"--library",str(base/"library.json"),"--profile",str(base/"traffic-profile.json")]
        if a.allow_static_continuity:cmd.append("--allow-static-continuity")
        subprocess.run(cmd,check=True)
        index=out/"broadcast-index.json"
        ident=json.loads(index.read_text())["id"]
        if not re.fullmatch(r"[a-f0-9]{32}",ident):raise ValueError("Invalid package ID")
        remote(f"mkdir -p {root}/shared/broadcast")
        subprocess.run(scp+["-r",str(out/"broadcast"/ident),f"{a.host}:{root}/shared/broadcast/"],check=True)
        remote_index=f"{root}/shared/var/broadcast-{ident}.json"
        subprocess.run(scp+[str(index),f"{a.host}:{remote_index}"],check=True)
        print(remote(f"/opt/alt/php85/usr/bin/php {root}/current/tools/publish-broadcast.php {remote_index} && rm -f {remote_index}").decode())
        print("HLS: https://rtfa.bragaatemorrer.fr/live/index.m3u8")
if __name__=="__main__":
    main()
