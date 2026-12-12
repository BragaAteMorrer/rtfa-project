import tempfile, subprocess, json, sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as t:
    p=Path(t);media=p/"shared/media";var=p/"shared/var";media.mkdir(parents=True);var.mkdir()
    src=media/"episode.avi"
    subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=s=320x240:r=25","-t","1","-c:v","mpeg4",str(src)],check=True)
    (var/"library.json").write_text(json.dumps({src.name:{"title":"Episode"}}))
    cmd=[sys.executable,str(root/"tools/media-normalize.py"),"--root",str(p)]
    subprocess.run(cmd,check=True);outputs=list(media.glob("rtfa-web-*.mp4"));assert len(outputs)==1 and src.exists()
    before=outputs[0].stat().st_mtime_ns
    subprocess.run(cmd,check=True);assert outputs[0].stat().st_mtime_ns==before
    info=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(outputs[0])]))
    assert info["streams"][0]["codec_name"]=="h264"
print("Automatic AVI normalization tests OK")
