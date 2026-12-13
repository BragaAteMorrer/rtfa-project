import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('sync',Path('tools/editorial-sync.py'))
s=importlib.util.module_from_spec(spec);spec.loader.exec_module(s)
assert s.source_url({'kind':'drive','id':'abcdefghijk'})=='https://www.googleapis.com/drive/v3/files/abcdefghijk?alt=media'
for url in ['http://example.org/a','https://user:pass@example.org/a','https://example.org/a#frag']:
    try:s.source_url({'kind':'https','url':url})
    except ValueError:pass
    else:raise AssertionError(url)
print('Editorial source validation OK')
