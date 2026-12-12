import importlib.util
import json
import os
from pathlib import Path
import tempfile
import time

spec=importlib.util.spec_from_file_location("prune",Path(__file__).resolve().parents[1]/"tools/broadcast-public-prune.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as t:
    root=Path(t);var=root/"shared/var";pub=root/"shared/broadcast";history=var/"broadcast-history"
    history.mkdir(parents=True);pub.mkdir()
    now=time.time();old=now-200000
    def package(c,record=True):
        ident=c*32;directory=pub/ident;directory.mkdir();segment=directory/"seg000000.ts";segment.write_bytes(b"x")
        if record:
            r=history/(ident+".json");r.write_text(json.dumps({"id":ident,"end":old}));os.utime(r,(old,old))
        for p in (segment,directory):os.utime(p,(old,old))
        return directory
    expired=package("a");active=package("b");queued=package("c");unknown=package("d",False);recent=package("e");os.utime(recent,(now,now))
    (var/"broadcast-index.json").write_text(json.dumps({"id":active.name}))
    (var/"broadcast-next.json").write_text(json.dumps({"id":queued.name}))
    assert m.prune(root,now)==[{"id":expired.name,"bytes":1}]
    assert expired.exists()
    (var/"broadcast-next.json").write_text("{")
    try:m.prune(root,now,apply=True)
    except ValueError:pass
    else:raise AssertionError("Invalid index accepted")
    assert expired.exists()
    (var/"broadcast-next.json").write_text(json.dumps({"id":queued.name}))
    assert m.prune(root,now,apply=True)==[{"id":expired.name,"bytes":1}]
    assert not expired.exists()
    assert all(p.exists() for p in (active,queued,unknown,recent))
print("Public HLS cleanup checks OK")
