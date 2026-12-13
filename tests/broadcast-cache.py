import importlib,sys,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
c=importlib.import_module("broadcast-cache")
with tempfile.TemporaryDirectory() as t:
    p=Path(t);root=p/"cache";source=p/"source";source.mkdir();out=p/"out";out.mkdir()
    (source/"seg000007.ts").write_bytes(b"sample")
    k=c.key(["encode","6"],["content","logo"],"ffmpeg")
    assert k!=c.key(["encode","6"],["content","new-logo"],"ffmpeg")
    assert k!=c.key(["encode","7"],["content","logo"],"ffmpeg")
    c.store(root,k,source,7,[6])
    assert c.restore(root,k,out,12,6)==[6]
    assert (out/"seg000012.ts").read_bytes()==b"sample"
    assert c.restore(root,k,out,13,7) is None
    (root/k/"seg000000.ts").write_bytes(b"corrupt")
    assert c.restore(root,k,out,13,6) is None
    assert not (out/"seg000013.ts").exists()
    c.store(root,k,source,7,[6])
    assert c.restore(root,k,out,13,6)==[6]
    assert (out/"seg000013.ts").read_bytes()==b"sample"
    import os,time
    now=time.time()
    assert c.prune(root,0,now=now)["entries"]==[]
    os.utime(root/k,(now-7200,now-7200))
    unknown=root/"unrecognized";unknown.mkdir()
    assert c.prune(root,0,now=now)["entries"]==[k]
    assert (root/k).exists()
    assert c.prune(root,0,apply=True,now=now)["entries"]==[k]
    assert not (root/k).exists() and unknown.exists()
    assert (out/"seg000013.ts").read_bytes()==b"sample"
print("HLS cache checks OK")
