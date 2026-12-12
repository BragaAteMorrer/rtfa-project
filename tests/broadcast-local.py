import hashlib, importlib.util, json, tempfile
from pathlib import Path
spec=importlib.util.spec_from_file_location("local",Path(__file__).resolve().parents[1]/"tools/broadcast-local.py")
local=importlib.util.module_from_spec(spec);spec.loader.exec_module(local)
with tempfile.TemporaryDirectory() as tmp:
    p=Path(tmp); digest=hashlib.sha256(b"[]").hexdigest()
    assert local.coverage(p,digest,100) is None
    d={"start":80,"durations":[6]*10,"scheduleHash":digest}
    (p/"broadcast-index.json").write_text(json.dumps(d))
    assert local.coverage(p,digest,97) is None
    assert local.coverage(p,digest,100)==140
    assert local.coverage(p,"wrong",100) is None
    assert local.coverage(p,digest,140) is None
    (p/"broadcast-next.json").write_text(json.dumps({**d,"start":90}))
    assert local.coverage(p,digest,110)==150
    entry={"start":"1970-01-01T00:01:20Z","duration":60,"file":"a.mp4"}
    later={"start":"1970-01-01T00:10:00Z","duration":60,"file":"b.mp4"}
    d["scheduleScope"]={"end":140,"entries":[entry]}
    (p/"broadcast-index.json").write_text(json.dumps(d))
    assert local.coverage(p,"changed",100,[entry,later])==140
    assert local.coverage(p,"changed",100,[{**entry,"file":"other.mp4"},later]) is None
    assert local.coverage(p,"changed",100,[entry,{"start":"invalid","duration":10}]) is None
print("Local coverage checks OK")
