#!/usr/bin/env python3
"""Opt-in cleanup of expired, previously published HLS packages."""
import argparse
import fcntl
import json
import math
import re
import time
from pathlib import Path

ID = re.compile(r"[a-f0-9]{32}")
SEG = re.compile(r"seg[0-9]{6}\.ts")

def protected(var):
    ids = set()
    for name in ("broadcast-index.json", "broadcast-next.json"):
        p = var / name
        if not p.exists() and not p.is_symlink():
            continue
        d = json.loads(p.read_text())
        if not isinstance(d, dict) or not isinstance(d.get("id"), str) or not ID.fullmatch(d["id"]):
            raise ValueError("Invalid index; cleanup refused")
        ids.add(d["id"])
    return ids

def prune(root, now, grace=86400, apply=False):
    if grace < 86400:
        raise ValueError("Minimum grace is 24 hours")
    var = root / "shared/var"
    public = root / "shared/broadcast"
    history = var / "broadcast-history"
    if history.is_symlink() or public.is_symlink():
        raise ValueError("Unexpected symlink")
    if not history.is_dir():
        return []
    result = []
    with (var / "regie.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        keep = protected(var)
        for record in sorted(history.glob("*.json")):
            ident = record.stem
            if not ID.fullmatch(ident) or record.is_symlink() or ident in keep:
                continue
            try:
                d = json.loads(record.read_text())
                end = d["end"]
                if d["id"] != ident or isinstance(end, bool) or not isinstance(end, (int,float)) or not math.isfinite(end) or end <= 0 or end + grace > now:
                    continue
            except (OSError, ValueError, KeyError, TypeError):
                continue
            directory = public / ident
            if directory.is_symlink() or not directory.is_dir():
                continue
            children = list(directory.iterdir())
            if not children or any(p.is_symlink() or not p.is_file() or not SEG.fullmatch(p.name) for p in children):
                continue
            # A recently modified package may be in the process of being uploaded again.
            if max([directory.stat().st_mtime, record.stat().st_mtime]+[p.stat().st_mtime for p in children]) + grace > now:
                continue
            size = sum(p.stat().st_size for p in children)
            result.append({"id": ident, "bytes": size})
            if apply:
                for p in children:
                    p.unlink()
                directory.rmdir()
                record.unlink()
    return result

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=Path, required=True)
    p.add_argument("--grace-hours", type=int, default=24)
    p.add_argument("--apply", action="store_true")
    a = p.parse_args()
    print(json.dumps({"apply":a.apply,"packages":prune(a.root, time.time(), a.grace_hours*3600, a.apply)}))

if __name__ == "__main__":
    main()
