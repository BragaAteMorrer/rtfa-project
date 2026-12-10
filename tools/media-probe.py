#!/usr/bin/env python3
"""Analyze local media without encoding or uploading content."""
import argparse
import json
import math
from pathlib import Path
import subprocess
import struct
import re
import sys
import tempfile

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

def quality(path, row):
    duration=row["duration"]
    if not duration or duration>86400:
        raise ValueError("Invalid media duration")
    result={"waveform":[],"silences":[],"blackouts":[],"loudness":None}
    if row["audioCodec"]:
        # Stream low-rate PCM; only keep 240 peak bins, not the decoded soundtrack.
        bins=[0.0]*240
        with tempfile.TemporaryFile() as err:
            with subprocess.Popen(["ffmpeg","-nostdin","-v","error","-i",str(path),"-map","0:a:0","-vn","-ac","1","-ar","8000","-f","s16le","pipe:1"],stdout=subprocess.PIPE,stderr=err) as proc:
                pos=0
                while True:
                    raw=proc.stdout.read(16000)
                    if not raw:break
                    for (sample,) in struct.iter_unpack("<h",raw):
                        index=min(239,int(pos/(duration*8000)*240))
                        bins[index]=max(bins[index],abs(sample)/32768)
                        pos+=1
                if proc.wait()!=0:raise ValueError("Audio decode failed")
        result["waveform"]=[round(x,4) for x in bins]
        log=subprocess.run(["ffmpeg","-nostdin","-hide_banner","-i",str(path),"-map","0:a:0","-vn","-af","silencedetect=noise=-50dB:d=1,loudnorm=I=-23:TP=-1:LRA=7:print_format=json","-f","null","-"],capture_output=True,text=True,timeout=7200,check=True).stderr
        result["silences"]=intervals(log,"silence",duration)
        matches=re.findall(r'\{\s*"input_i"\s*:[\s\S]*?\}',log)
        if matches:
            data=json.loads(matches[-1])
            def finite(v):
                n=float(v)
                return round(n,2) if math.isfinite(n) else None
            result["loudness"]={"integrated":finite(data["input_i"]),"truePeak":finite(data["input_tp"]),"range":finite(data["input_lra"])}
    if row["videoCodec"]:
        log=subprocess.run(["ffmpeg","-nostdin","-hide_banner","-i",str(path),"-map","0:v:0","-an","-vf","blackdetect=d=0.5:pix_th=0.10","-f","null","-"],capture_output=True,text=True,timeout=7200,check=True).stderr
        result["blackouts"]=intervals(log,"black",duration)
    return result

def intervals(log,kind,duration):
    if kind=="black":
        pairs=re.findall(r"black_start:([\d.]+)\s+black_end:([\d.]+)",log)
    else:
        pairs=[];start=None
        for match in re.finditer(r"silence_(start|end):\s*(-?[\d.]+)",log):
            if match[1]=="start":start=float(match[2])
            elif start is not None:pairs.append((start,float(match[2])));start=None
        if start is not None:pairs.append((start,duration))
    return [[round(max(0,float(a)),3),round(min(duration,float(b)),3)] for a,b in pairs if min(duration,float(b))>max(0,float(a))][:200]

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("media",type=Path)
    p.add_argument("--out",type=Path,default=Path("rtfa-media-report.json"))
    p.add_argument("--quality",action="store_true",help="Decode locally for waveform, loudness, black and silence detection")
    a=p.parse_args()
    paths=sorted(x for x in a.media.iterdir() if x.is_file() and x.suffix.lower() in {".mp4",".webm",".mkv",".avi",".mp3",".wav",".flac",".ogg"}) if a.media.is_dir() else [a.media]
    rows=[];errors=[]
    for path in paths:
        try:
            row=analyze(path)
            if a.quality:row["quality"]=quality(path,row)
            rows.append(row)
        except (OSError,ValueError,subprocess.SubprocessError) as e:
            errors.append({"file":path.name,"error":str(e)})
    a.out.write_text(json.dumps({"version":1,"media":rows,"errors":errors},ensure_ascii=False,indent=2),encoding="utf-8")
    print(f"{len(rows)} analyzed, {len(errors)} failed; report: {a.out}")
if __name__=="__main__":
    main()
