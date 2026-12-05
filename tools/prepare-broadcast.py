#!/usr/bin/env python3
"""Build a scheduled HLS window locally, with no encoding on shared hosting."""
import argparse
import datetime as dt
import hashlib
import json
import math
from pathlib import Path
import re
import subprocess
import tempfile
import uuid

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
    args = p.parse_args()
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
            blocks.append((None, a1-cursor, 0))
        file = e["file"]
        if file in ("@clock", "@guide"):
            if not args.allow_static_continuity:
                raise ValueError("Generated clock/guide not rendered yet; use --allow-static-continuity only for a test broadcast")
            blocks.append((None, b1-a1, 0))
        else:
            if not re.fullmatch(r"[a-zA-Z0-9_-]+\.(mp4|webm|mkv|mp3|wav|flac|ogg)", file):
                raise ValueError("Invalid media filename")
            path = args.media / file
            if not path.is_file():
                raise FileNotFoundError(path)
            blocks.append((path, b1-a1, float(e.get("offset", 0))+a1-a))
        cursor = b1
    if cursor < end:
        blocks.append((None, end-cursor, 0))
    ident = uuid.uuid4().hex
    target = args.out / "broadcast" / ident
    target.mkdir(parents=True, exist_ok=False)
    durations, breaks = [], []
    with tempfile.TemporaryDirectory() as temp:
        tmp = Path(temp)
        for n, (path, seconds, offset) in enumerate(blocks):
            if seconds < .04:
                raise ValueError("Block shorter than one video frame")
            kinds = streams(path) if path else set()
            command = ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y"]
            if path and "video" in kinds:
                command += ["-ss", str(offset), "-i", str(path)]
                video = "0:v:0"
                audio = "0:a:0" if "audio" in kinds else "1:a:0"
                if "audio" not in kinds:
                    command += ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
            else:
                command += ["-loop", "1", "-framerate", "25", "-i", str(args.mire)]
                video = "0:v:0"
                audio = "1:a:0"
                if path and "audio" in kinds:
                    command += ["-ss", str(offset), "-i", str(path)]
                else:
                    command += ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
            playlist = tmp / f"block{n:05d}.m3u8"
            first = len(durations)
            if first:
                breaks.append(first)
            command += ["-map", video, "-map", audio, "-t", str(seconds),
                        "-vf", "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25,tpad=stop_mode=clone:stop_duration=10",
                        "-af", "apad", "-c:v", "libx264", "-preset", "veryfast",
                        "-pix_fmt", "yuv420p", "-b:v", "1500k", "-maxrate", "1800k",
                        "-bufsize", "3600k", "-g", "150", "-keyint_min", "150",
                        "-sc_threshold", "0", "-c:a", "aac", "-b:a", "96k",
                        "-ar", "48000", "-ac", "2", "-f", "hls",
                        "-hls_time", "6", "-hls_list_size", "0",
                        "-hls_flags", "independent_segments", "-start_number", str(first),
                        "-hls_segment_filename", str(target / "seg%06d.ts"), str(playlist)]
            subprocess.run(command, check=True)
            block_durations = [float(line.split(":", 1)[1].split(",")[0])
                               for line in playlist.read_text().splitlines() if line.startswith("#EXTINF:")]
            if not block_durations or any(not 0 < d <= 10 for d in block_durations):
                raise ValueError("Unexpected segment duration")
            if abs(sum(block_durations)-seconds) > .12:
                raise ValueError("Media too short or block timing drift")
            durations.extend(block_durations)
            if len(durations) > 30000:
                raise ValueError("Too many segments")
    if abs(sum(durations)-(end-start)) > 1:
        raise ValueError("Accumulated timing drift exceeds one second")
    index = {"id": ident, "start": start, "scheduleHash": hashlib.sha256(raw).hexdigest(),
             "durations": durations, "discontinuities": breaks}
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "broadcast-index.json").write_text(json.dumps(index), encoding="utf-8")
    print(f"Prepared {len(durations)} segments in {target}")
    print("Upload the segment directory first, then install broadcast-index.json atomically.")

if __name__ == "__main__":
    main()
