#!/usr/bin/env bash
set -euo pipefail
if [[ $# != 2 ]]; then echo "Usage: bash tools/encode.sh source sortie.webm" >&2; exit 1; fi
ffmpeg -nostdin -n -i "$1" -map 0:v:0 -map '0:a:0?' -vf "scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25" -c:v libvpx-vp9 -b:v 0 -crf 33 -pix_fmt yuv420p -c:a libopus -b:a 96k "$2"
ffprobe -v error -show_format -show_streams -of json "$2"
