#!/usr/bin/env python3
"""Analyze local media without encoding or uploading content."""
import argparse
import json
import math
from pathlib import Path
import subprocess

def number(value):
    try:
        n=float(value)
        return n if math.isfinite(n) and n>=0 else None
    except (ValueError,TypeError):
        return None

def analyze(path):
    data=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(path)],timeout=120))
    video=next((s for s in data.get("streams",[]) if s.get("codec_type")=="video" and not s.get("disposition",{}).get("attached_pic")), {})
    audio=next((s for s in data.get("streams",[]) if s.get("codec_type")=="audio"), {})
    fmt=data.get("format",{})
    rate=video.get("avg_frame_rate","0/1").split("/")
    fps=number(rate[0])
    den=number(rate[-1])
    return {"file":path.name,"bytes":path.stat().st_size,"duration":number(fmt.get("duration")),"videoCodec":video.get("codec_name",""),"audioCodec":audio.get("codec_name",""),"width":video.get("width",0),"height":video.get("height",0),"fps":round(fps/den,3) if fps is not None and den else 0,"bitrate":number(fmt.get("bit_rate")) or 0,"channels":audio.get("channels",0),"sampleRate":int(audio.get("sample_rate",0)),"pixelFormat":video.get("pix_fmt","")}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("media",type=Path)
    p.add_argument("--out",type=Path,default=Path("rtfa-media-report.json"))
    a=p.parse_args()
    paths=sorted(x for x in a.media.iterdir() if x.is_file() and x.suffix.lower() in {".mp4",".webm",".mkv",".mp3",".wav",".flac",".ogg"}) if a.media.is_dir() else [a.media]
    rows=[];errors=[]
    for path in paths:
        try:
            rows.append(analyze(path))
        except (OSError,ValueError,subprocess.SubprocessError) as e:
            errors.append({"file":path.name,"error":str(e)})
    a.out.write_text(json.dumps({"version":1,"media":rows,"errors":errors},ensure_ascii=False,indent=2),encoding="utf-8")
    print(f"{len(rows)} analyzed, {len(errors)} failed; report: {a.out}")
if __name__=="__main__":
    main()
