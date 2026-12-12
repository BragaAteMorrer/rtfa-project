"""Immutable, content-addressed HLS block cache. No automatic eviction."""
import hashlib
import json
import math
import os
from pathlib import Path
import shutil
import tempfile
import fcntl

def digest(path):
    h=hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda:stream.read(1024*1024),b""):
            h.update(chunk)
    return h.hexdigest()

def key(command, inputs, version):
    return hashlib.sha256(json.dumps([command,inputs,version],sort_keys=True).encode()).hexdigest()

def durations(path, seconds):
    values=json.loads(path.read_text())
    if not isinstance(values,list) or not values or any(not isinstance(d,(int,float)) or not math.isfinite(d) or not 0<d<=10 for d in values) or abs(sum(values)-seconds)>.12:
        raise ValueError("Invalid cached durations")
    return values

def restore(root, ident, target, first, seconds):
    source=root/ident
    try:
        values=durations(source/"durations.json",seconds)
        checks=json.loads((source/"checksums.json").read_text())
        for i in range(len(values)):
            p=source/f"seg{i:06d}.ts"
            if not p.is_file() or digest(p)!=checks[i]:
                return None
    except (OSError,ValueError,TypeError,IndexError,KeyError):
        return None
    for i in range(len(values)):
        shutil.copyfile(source/f"seg{i:06d}.ts",target/f"seg{first+i:06d}.ts")
    return values

def store(root, ident, target, first, values):
    root.mkdir(parents=True,exist_ok=True)
    with (root/".lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        dest=root/ident
        if dest.exists():
            return
        with tempfile.TemporaryDirectory(dir=root,prefix=".building-") as temp:
            stage=Path(temp)/"entry";stage.mkdir()
            checks=[]
            for i in range(len(values)):
                p=stage/f"seg{i:06d}.ts"
                shutil.copyfile(target/f"seg{first+i:06d}.ts",p)
                checks.append(digest(p))
            (stage/"durations.json").write_text(json.dumps(values))
            (stage/"checksums.json").write_text(json.dumps(checks))
            os.rename(stage,dest)
