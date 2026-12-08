#!/usr/bin/env python3
"""Run on a dedicated encoding workstation with existing SSH access."""
import argparse
import datetime as dt
import subprocess
import sys
import time
from pathlib import Path

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--hours",type=float,default=2)
    p.add_argument("--lead-minutes",type=int,default=45)
    p.add_argument("--overlap",type=int,default=120)
    p.add_argument("--once",action="store_true")
    args,rest=p.parse_known_args()
    window=int(args.hours*3600)
    if not 3600<=window<=86400 or not 30<=args.overlap<window//4 or not 60<=args.lead_minutes*60<window-args.overlap:
        p.error("Invalid window/lead/overlap")
    start=int(time.time())-30
    while True:
        stamp=dt.datetime.fromtimestamp(start,dt.timezone.utc).isoformat()
        cmd=[sys.executable,str(Path(__file__).with_name("broadcast-sync.py")),*rest,"--start",stamp,"--hours",str(args.hours)]
        try:
            result=subprocess.run(cmd,timeout=max(600,window-args.overlap))
        except subprocess.TimeoutExpired:
            print('Preparation timed out',flush=True)
            if args.once:return 1
            time.sleep(60)
            if start+window<=time.time():start=int(time.time())-30
            continue
        if result.returncode:
            if args.once:return result.returncode
            print("Preparation failed; retry in 60 seconds",flush=True)
            time.sleep(60)
            if start+window<=time.time():start=int(time.time())-30
            continue
        if args.once:return 0
        start+=window-args.overlap
        if start+window<=time.time():
            print('Encoding fell behind the live clock; restarting coverage from now',flush=True)
            start=int(time.time())-30
        while time.time()<start-args.lead_minutes*60:
            time.sleep(min(30,max(1,start-args.lead_minutes*60-time.time())))
if __name__=="__main__":
    raise SystemExit(main())
