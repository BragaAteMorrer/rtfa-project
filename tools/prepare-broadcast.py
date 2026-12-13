#!/usr/bin/env python3
"""Build a scheduled HLS window locally, with no encoding on shared hosting."""
import argparse
import os
import datetime as dt
import hashlib
import json
import math
from pathlib import Path
import re
import subprocess
import tempfile
import uuid
import importlib
continuity=importlib.import_module('broadcast-continuity')
cache=importlib.import_module('broadcast-cache')

def stamp(s):
    d = dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
    if d.tzinfo is None:
        raise ValueError("Timezone required")
    return d.timestamp()

def streams(path):
    raw = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries",
                                   "stream=codec_type", "-of", "json", str(path)])
    return {s["codec_type"] for s in json.loads(raw)["streams"]}

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--schedule", required=True, type=Path)
    p.add_argument("--media", required=True, type=Path)
    p.add_argument("--start", required=True, help="ISO timestamp with timezone")
    p.add_argument("--hours", type=float, default=6)
    p.add_argument("--mire", required=True, type=Path, help="Static test card image")
    p.add_argument("--out", required=True, type=Path)
    p.add_argument("--allow-static-continuity", action="store_true",
                   help="Explicitly replace generated clock and guide with the test card")
    p.add_argument("--branding",type=Path)
    p.add_argument("--identity-dir",type=Path,default=Path("."))
    p.add_argument("--library",type=Path)
    p.add_argument("--profile",type=Path)
    p.add_argument("--cache",type=Path,help="Optional immutable HLS block cache")
    args = p.parse_args()
    if not os.environ.get("RTFA_EUROSTILE_FONT"):
        candidates=[args.identity_dir.parent.parent/"fonts"/"eurostile.ttf",args.identity_dir.parent/"fonts"/"eurostile.ttf"]
        for candidate in candidates:
            if candidate.is_file():
                os.environ["RTFA_EUROSTILE_FONT"]=str(candidate.resolve());break
    version = subprocess.check_output(["ffmpeg","-version"]).decode() if args.cache else ""
    branding=json.loads(args.branding.read_text(encoding="utf-8")) if args.branding else {}
    library=json.loads(args.library.read_text(encoding="utf-8")) if args.library else {}
    profile=json.loads(args.profile.read_text(encoding="utf-8")) if args.profile else {}
    analog=None
    if branding.get("analogEnabled") is True:
        name=branding.get("analogVideo","")
        if not re.fullmatch(r"[a-f0-9]{32}\.mp4",name):
            raise ValueError("Invalid analog overlay asset")
        analog=args.identity_dir/name
        if not analog.is_file():raise FileNotFoundError(analog)
        if "video" not in streams(analog):raise ValueError("Analog overlay has no video stream")
    mire=continuity.asset(branding,"mireImage",args.identity_dir) or args.mire
    if branding.get("mireAudio")=="radio" and not args.allow_static_continuity:
        raise ValueError("Live radio cannot be pre-encoded; use explicit test mode or choose silent/tone mire")
    start = int(stamp(args.start))
    if not math.isfinite(args.hours) or not 0 < args.hours <= 24:
        p.error("Window must be between 0 and 24 hours")
    end = start + int(args.hours * 3600)
    raw = args.schedule.read_bytes()
    entries = json.loads(raw)
    if not isinstance(entries, list):
        raise ValueError("Invalid schedule")
    blocks = []
    cursor = start
    for e in sorted(entries, key=lambda x: stamp(x["start"])):
        a = stamp(e["start"])
        b = a + float(e["duration"])
        if b <= start or a >= end:
            continue
        a1, b1 = max(a, start), min(b, end)
        if a1 < cursor:
            raise ValueError("Overlapping schedule")
        if a1 > cursor:
            blocks.append((None, a1-cursor, 0, None, cursor, 0))
        file = e["file"]
        if file in ("@clock", "@guide", "@blue"):
            blocks.append((None,b1-a1,0,e,a1,a1-a))
        else:
            if not re.fullmatch(r"[a-zA-Z0-9_-]+\.(mp4|webm|mkv|avi|mp3|wav|flac|ogg)", file):
                raise ValueError("Invalid media filename")
            path = args.media / file
            if not path.is_file():
                raise FileNotFoundError(path)
            blocks.append((path, b1-a1, float(e.get("offset", 0))+a1-a,e,a1,a1-a))
        cursor = b1
    if cursor < end:
        blocks.append((None, end-cursor, 0, None, cursor, 0))
    ident = uuid.uuid4().hex
    target = args.out / "broadcast" / ident
    target.mkdir(parents=True, exist_ok=False)
    durations, breaks = [], []
    with tempfile.TemporaryDirectory() as temp:
        tmp = Path(temp)
        for n, (path, seconds, offset,entry,absolute,elapsed) in enumerate(blocks):
            if seconds < .04:
                raise ValueError("Block shorter than one video frame")
            kinds = streams(path) if path else set()
            command = ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-stats_period", "5", "-progress", "pipe:1", "-filter_threads", "1", "-y"]
            blue=entry and entry["file"]=="@blue"
            generated=entry and entry["file"] in ("@clock","@guide")
            clean=not entry or entry.get("hideLogo",False) or entry["file"] in (profile.get("opening"),profile.get("closing")) or library.get(entry["file"],{}).get("category") in ("Générique d'ouverture","Générique de fermeture") or bool(re.search(r"(ouverture|fermeture)\s+(d[’']\s*)?antenne",entry.get("title",""),re.I))
            audio_only=path and "video" not in kinds
            overlay=tmp/"logo.png"
            continuity.logo_layer(branding,args.identity_dir).save(overlay)
            frame_dir=tmp/f"frames{n}"
            if blue:
                command += ["-f","lavfi","-i","color=c=blue:s=1280x720:r=25","-f","lavfi","-i","anullsrc=r=48000:cl=stereo"]
                video="0:v:0";audio="1:a:0";clean=True
            elif generated:
                frame_dir.mkdir()
                rate=25 if entry["file"]=="@guide" else 1
                for index in range(math.ceil(seconds*rate)):
                    second=index/rate
                    if entry["file"]=="@clock":
                        frame=continuity.clock_frame(branding,args.identity_dir,absolute+second)
                    else:
                        frame=continuity.guide_frame(branding,args.identity_dir,entry,elapsed+second)
                    frame.save(frame_dir/f"frame{index:06d}.png")
                command += ["-framerate",str(rate),"-i",str(frame_dir/"frame%06d.png")]
                video="0:v:0";audio="1:a:0"
                guide_audio=continuity.asset(branding,"guideAudio",args.identity_dir)
                if entry["file"]=="@clock":
                    volume=max(0,min(100,float(branding.get("clockVolume",55))))/1000
                    command += ["-f","lavfi","-i",f"aevalsrc={volume}*sin(2*PI*1000*t)*lt(mod(t\\,1)\\,0.09):s=48000"]
                elif guide_audio:
                    command += ["-stream_loop","-1","-ss",str(elapsed),"-i",str(guide_audio)]
                else:
                    command += ["-f","lavfi","-i","anullsrc=r=48000:cl=stereo"]
            elif path and "video" in kinds:
                command += ["-ss", str(offset), "-i", str(path)]
                video = "0:v:0"
                audio = "0:a:0" if "audio" in kinds else "1:a:0"
                if "audio" not in kinds:
                    command += ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
            else:
                image=mire
                if audio_only:
                    image=tmp/"music.png"
                    continuity.music_frame(branding,args.identity_dir,entry["title"]).save(image)
                command += ["-loop", "1", "-framerate", "25", "-i", str(image)]
                video = "0:v:0"
                audio = "1:a:0"
                if path and "audio" in kinds:
                    command += ["-ss", str(offset), "-i", str(path)]
                elif not entry and branding.get("mireAudio")=="tone":
                    hz=int(branding.get("mireFrequency",1000));hz=hz if hz in (400,440,800,1000) else 1000
                    volume=max(0,min(100,float(branding.get("mireVolume",15))))/1000
                    command += ["-f","lavfi","-i",f"aevalsrc={volume}*sin(2*PI*{hz}*t):s=48000"]
                else:
                    command += ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
            playlist = tmp / f"block{n:05d}.m3u8"
            first = len(durations)
            if first:
                breaks.append(first)
            vf="scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25,tpad=stop_mode=clone:stop_duration=10"
            af="apad"
            if generated and entry["file"]=="@guide":af+=",volume="+str(max(0,min(100,float(branding.get("guideVolume",80))))/100)
            if entry and not generated:
                fade=min(float(entry.get("fade",0)),seconds/2)
                if fade>0 and elapsed==0:vf+=f",fade=t=in:st=0:d={fade}";af+=f",afade=t=in:st=0:d={fade}"
                if fade>0 and elapsed+seconds>=float(entry["duration"])-.001:vf+=f",fade=t=out:st={seconds-fade}:d={fade}";af+=f",afade=t=out:st={seconds-fade}:d={fade}"
            category=library.get(entry["file"],{}).get("category","") if entry else ""
            target_kind=("mire" if not entry else entry["file"][1:] if generated or blue else "generics" if clean else "ads" if category in ("Publicité","Autopromotion","Sponsoring","Jingle","Bande-annonce","Interlude") else "news" if category=="JT" or re.search(r"\b(journal|jt)\b",entry.get("title",""),re.I) else "video")
            opacity=max(0,min(100,float(branding.get("analogOpacity",15))))/100
            use_analog=analog is not None and not blue and opacity>0 and target_kind in branding.get("analogTargets",["video","news","ads","generics","clock","guide","mire"])
            if not clean or use_analog:
                filters=[f"[{video}]{vf}[base]"]; current="base"
                input_index=2 if audio.startswith("1:") else 1
                if not clean:
                    command += ["-i",str(overlay)]
                    filters.append(f"[{current}][{input_index}:v]overlay=0:0:format=auto[branded]")
                    current="branded";input_index+=1
                if use_analog:
                    mode={"screen":"screen","normal":"normal","overlay":"overlay","multiply":"multiply"}.get(branding.get("analogBlend"),"screen")
                    command += ["-stream_loop","-1","-i",str(analog)]
                    filters.append(f"[{input_index}:v]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,setsar=1,fps=25,format=gbrp,setpts=PTS-STARTPTS[effect]")
                    filters.append(f"[{current}]format=gbrp[mainrgb]")
                    filters.append(f"[mainrgb][effect]blend=all_mode={mode}:all_opacity={opacity}:shortest=1,format=yuv420p[analogout]")
                    current="analogout"
                command += ["-filter_complex_threads","1","-filter_complex",";".join(filters),"-map",f"[{current}]"]
            else:command += ["-map",video,"-vf",vf]
            command += ["-map", audio, "-t", str(seconds), "-af",af, "-c:v", "libx264", "-preset", "veryfast", "-threads", "2",
                        "-pix_fmt", "yuv420p", "-b:v", "1500k", "-maxrate", "1800k",
                        "-bufsize", "3600k", "-g", "150", "-keyint_min", "150",
                        "-sc_threshold", "0", "-c:a", "aac", "-b:a", "96k",
                        "-ar", "48000", "-ac", "2", "-f", "hls",
                        "-hls_time", "6", "-hls_list_size", "0",
                        "-hls_flags", "independent_segments", "-start_number", str(first),
                        "-hls_segment_filename", str(target / "seg%06d.ts"), str(playlist)]
            # Cache only real media, not time-dependent continuity graphics.
            ident_cache=None
            block_durations=None
            if args.cache and path:
                assets={str(path):cache.digest(path),str(overlay):cache.digest(overlay)}
                if audio_only:assets[str(image)]=cache.digest(image)
                if use_analog:assets[str(analog)]=cache.digest(analog)
                normalized=[assets.get(arg,arg) for arg in command[:-5]]
                # Output numbering and destination do not affect encoded content.
                ident_cache=cache.key(normalized,sorted(assets.values()),version)
                block_durations=cache.restore(args.cache,ident_cache,target,first,seconds)
            if block_durations is not None:
                print(f"Cache hit block {n+1}/{len(blocks)}",flush=True)
            else:
                print(f"Encoding block {n+1}/{len(blocks)}: {seconds:.1f}s", flush=True)
                subprocess.run(command, check=True, timeout=max(120, int(seconds*4)))
                block_durations = [float(line.split(":", 1)[1].split(",")[0])
                                   for line in playlist.read_text().splitlines() if line.startswith("#EXTINF:")]
            if not block_durations or any(not 0 < d <= 10 for d in block_durations):
                raise ValueError("Unexpected segment duration")
            if abs(sum(block_durations)-seconds) > .12:
                raise ValueError("Media too short or block timing drift")
            if ident_cache:
                cache.store(args.cache,ident_cache,target,first,block_durations)
            durations.extend(block_durations)
            if len(durations) > 30000:
                raise ValueError("Too many segments")
    if abs(sum(durations)-(end-start)) > 1:
        raise ValueError("Accumulated timing drift exceeds one second")
    index = {"id": ident, "start": start, "scheduleHash": hashlib.sha256(raw).hexdigest(),
             "durations": durations, "discontinuities": breaks,
             "scheduleScope": {"end": end, "entries": [e for e in entries if stamp(e["start"]) < end and stamp(e["start"])+float(e["duration"]) > start]}}
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "broadcast-index.json").write_text(json.dumps(index), encoding="utf-8")
    print(f"Prepared {len(durations)} segments in {target}")
    print("Upload the segment directory first, then install broadcast-index.json atomically.")

if __name__ == "__main__":
    main()
