#!/usr/bin/env python3
"""One-shot local HLS relay. Run only on an approved encoding host."""
import argparse
import datetime as dt
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time

def read(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return None

def coverage(var, digest, now):
    ends = []
    for name in ("broadcast-index.json", "broadcast-next.json"):
        d = read(var / name)
        if not isinstance(d, dict) or d.get("scheduleHash") != digest:
            continue
        try:
            start = d["start"]
            durations = d["durations"]
            ready = start + sum(durations[:3])
            end = start + sum(durations)
            if len(durations) >= 3 and ready <= now < end:
                ends.append(end)
        except (KeyError, TypeError, ValueError):
            continue
    return max(ends, default=None)

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", required=True, type=Path)
    p.add_argument("--mire", required=True, type=Path)
    p.add_argument("--minutes", type=int, default=30)
    p.add_argument("--lead", type=int, default=15)
    p.add_argument("--overlap", type=int, default=120)
    p.add_argument("--php", default="/opt/alt/php85/usr/bin/php")
    p.add_argument("--allow-static-continuity", action="store_true")
    a = p.parse_args()
    if not 10 <= a.minutes <= 120 or not 1 <= a.lead < a.minutes or not 30 <= a.overlap < a.minutes*60/4:
        p.error("Invalid window parameters")
    root = a.root.resolve()
    var = root / "shared/var"
    runtime = root / "runtime"
    runtime.mkdir(exist_ok=True)
    with (runtime / "broadcast.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("Broadcast preparation already running", flush=True)
            return
        schedule = var / "schedule.json"
        raw = schedule.read_bytes() if schedule.is_file() else b"[]"
        digest = hashlib.sha256(raw).hexdigest()
        now = int(time.time())
        end = coverage(var, digest, now)
        if end and end-now > a.lead*60:
            return
        # A queued relay can already cover the next transition.
        queued = read(var / "broadcast-next.json")
        if end and isinstance(queued, dict) and queued.get("scheduleHash") == digest:
            try:
                qstart = queued["start"]
                qready = qstart + sum(queued["durations"][:3])
                qend = qstart + sum(queued["durations"])
                if qready <= end and qend > end + 60:
                    return
            except (KeyError, TypeError, ValueError):
                pass
        start = max(now-30, int(end)-a.overlap) if end else now-30
        tools = (root / "current/tools").resolve()
        with tempfile.TemporaryDirectory(prefix="broadcast-", dir=runtime) as temp:
            work = Path(temp)
            snapshot = work / "schedule.json"
            snapshot.write_bytes(raw)
            out = work / "out"
            cmd = [os.sys.executable, str(tools/"prepare-broadcast.py"),
                   "--schedule", str(snapshot), "--media", str(root/"shared/media"),
                   "--start", dt.datetime.fromtimestamp(start, dt.timezone.utc).isoformat(),
                   "--hours", str(a.minutes/60), "--mire", str(a.mire.resolve()),
                   "--out", str(out), "--identity-dir", str(var/"identity"),
                   "--cache", str(runtime/"hls-cache")]
            for flag, name in (("--branding","branding.json"),("--library","library.json"),("--profile","traffic-profile.json")):
                if (var/name).is_file():
                    copy = work/name
                    shutil.copyfile(var/name, copy)
                    cmd += [flag, str(copy)]
            if a.allow_static_continuity:
                cmd.append("--allow-static-continuity")
            subprocess.run(cmd, check=True, timeout=a.minutes*60)
            index = out/"broadcast-index.json"
            data = json.loads(index.read_text())
            ident = data["id"]
            if hashlib.sha256(schedule.read_bytes() if schedule.is_file() else b"[]").hexdigest() != digest:
                raise RuntimeError("Schedule changed during preparation; retry")
            target = root/"shared/broadcast"/ident
            if target.exists():
                raise RuntimeError("Broadcast package already exists")
            shutil.move(str(out/"broadcast"/ident), str(target))
            try:
                subprocess.run([a.php,str(tools/"publish-broadcast.php"),str(index)],check=True)
            except Exception:
                # Retain package if publication may have succeeded before an interruption.
                print("Publication failed; inspect package", target, flush=True)
                raise
            print("Local HLS relay published", ident, flush=True)

if __name__ == "__main__":
    main()
