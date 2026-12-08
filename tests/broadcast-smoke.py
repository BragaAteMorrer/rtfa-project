import datetime as dt
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from PIL import Image

root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as t:
    p=Path(t)
    (p/"media").mkdir()
    Image.new("RGB",(1280,720),"#141b35").save(p/"mire.png")
    start=dt.datetime(2026,12,7,17,0,tzinfo=dt.timezone.utc)
    subprocess.run(["ffmpeg","-v","error","-y","-f","lavfi","-i","color=c=red:s=320x180:r=25","-t","6","-c:v","mpeg4",str(p/"media"/"episode.avi")],check=True)
    entries=[
        {"file":"episode.avi","title":"AVI","start":start.isoformat(),"duration":6},
        {"file":"@clock","title":"Horloge","start":(start+dt.timedelta(seconds=6)).isoformat(),"duration":6},
        {"file":"@guide","title":"Programmes","start":(start+dt.timedelta(seconds=12)).isoformat(),"duration":6,"lines":[{"title":"Journal","time":"18:00"}]},
        {"file":"@blue","title":"Bleu","start":(start+dt.timedelta(seconds=18)).isoformat(),"duration":6}
    ]
    (p/"schedule.json").write_text(json.dumps(entries))
    asset="a"*32+".mp4"
    subprocess.run(["ffmpeg","-v","error","-y","-f","lavfi","-i","color=c=white:s=320x180:r=25","-t","1","-c:v","libx264","-pix_fmt","yuv420p",str(p/asset)],check=True)
    (p/"branding.json").write_text(json.dumps({"mireAudio":"tone","mireFrequency":1000,"mireVolume":15,"analogEnabled":True,"analogVideo":asset,"analogOpacity":25,"analogBlend":"screen","analogTargets":["mire","clock","guide","blue"]}))
    subprocess.run([sys.executable,str(root/"tools/prepare-broadcast.py"),"--schedule",str(p/"schedule.json"),"--media",str(p/"media"),"--start",start.isoformat(),"--hours",str(24/3600),"--mire",str(p/"mire.png"),"--branding",str(p/"branding.json"),"--identity-dir",str(p),"--out",str(p/"out")],check=True)
    index=json.loads((p/"out/broadcast-index.json").read_text())
    assert abs(sum(index["durations"])-24)<.1
    assert len(index["discontinuities"])==3
    for i in range(len(index["durations"])):
        f=p/"out/broadcast"/index["id"]/f"seg{i:06d}.ts"
        info=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_entries","stream=codec_name","-of","json",str(f)]))
        assert {"h264","aac"}.issubset({s["codec_name"] for s in info["streams"]})
print("HLS continuity encode smoke OK")
