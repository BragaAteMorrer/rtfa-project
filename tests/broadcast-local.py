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
print("Local coverage checks OK")
