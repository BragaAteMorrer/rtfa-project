"""Immutable, content-addressed HLS block cache. Explicit, lock-protected eviction."""
import hashlib
import json
import math
import os
from pathlib import Path
import shutil
import tempfile
import fcntl
import re
import time
from contextlib import contextmanager

@contextmanager
def locked(root):
    root.mkdir(parents=True,exist_ok=True)
    with (root/".lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        yield

def valid_id(ident):
    return isinstance(ident,str) and re.fullmatch(r"[a-f0-9]{64}",ident) is not None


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
    if not valid_id(ident):
        raise ValueError('Invalid cache key')
    with locked(root):
        result=_restore(root,ident,target,first,seconds)
        if result is not None:
            os.utime(root/ident,None)
        return result

def _restore(root, ident, target, first, seconds):
    source=root/ident
    if source.is_symlink():
        return None
    try:
        values=durations(source/"durations.json",seconds)
        checks=json.loads((source/"checksums.json").read_text())
        for i in range(len(values)):
            p=source/f"seg{i:06d}.ts"
            if p.is_symlink() or not p.is_file() or digest(p)!=checks[i]:
                return None
    except (OSError,ValueError,TypeError,IndexError,KeyError):
        return None
    for i in range(len(values)):
        shutil.copyfile(source/f"seg{i:06d}.ts",target/f"seg{first+i:06d}.ts")
    return values

def store(root, ident, target, first, values):
    if not valid_id(ident):
        raise ValueError('Invalid cache key')
    with locked(root):
        dest=root/ident
        if dest.is_symlink():
            raise ValueError('Unexpected cache symlink')
        if dest.exists():
            try:
                existing=durations(dest/'durations.json',sum(values))
                checks=json.loads((dest/'checksums.json').read_text())
                if existing==values and all(not (dest/f'seg{i:06d}.ts').is_symlink() and digest(dest/f'seg{i:06d}.ts')==checks[i] for i in range(len(values))):
                    os.utime(dest,None)
                    return
            except (OSError,ValueError,TypeError,IndexError,KeyError):
                pass
            shutil.rmtree(dest)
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


def prune(root, max_bytes, min_age=3600, apply=False, now=None):
    """Evict only recognized cache entries, oldest use first; dry run by default."""
    if max_bytes<0 or min_age<3600:
        raise ValueError("Invalid retention policy")
    now=time.time() if now is None else now
    with locked(root):
        entries=[]
        for p in root.iterdir():
            if not valid_id(p.name) or p.is_symlink() or not p.is_dir():
                continue
            children=list(p.iterdir())
            if any(x.is_symlink() or not x.is_file() or not re.fullmatch(r"(?:seg[0-9]{6}\.ts|durations\.json|checksums\.json)",x.name) for x in children):
                continue
            entries.append((p.stat().st_mtime,p,sum(x.stat().st_size for x in children)))
        total=sum(e[2] for e in entries)
        remaining=total
        removed=[]
        for stamp,p,size in sorted(entries):
            if remaining<=max_bytes:
                break
            if now-stamp<min_age:
                continue
            if apply:
                shutil.rmtree(p)
            remaining-=size
            removed.append(p.name)
        return {"bytes_before":total,"bytes_after_planned":remaining,"entries":removed,"applied":apply}
