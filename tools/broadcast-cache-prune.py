#!/usr/bin/env python3
"""Explicit cache-only maintenance; never deletes published broadcast segments."""
import argparse
import importlib
import json
from pathlib import Path
cache=importlib.import_module("broadcast-cache")
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,required=True)
    p.add_argument("--max-gib",type=int,default=10)
    p.add_argument("--apply",action="store_true")
    a=p.parse_args()
    if a.max_gib<1:
        p.error("max-gib must be positive")
    print(json.dumps(cache.prune(a.root/"runtime/hls-cache",a.max_gib*1024**3,apply=a.apply)))
if __name__=="__main__":
    main()
