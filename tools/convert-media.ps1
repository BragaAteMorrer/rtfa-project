param(
    [Parameter(Mandatory=$true)][string]$InputFile,
    [string]$OutputFile,
    [ValidateSet('480','720','1080')][string]$Height='720'
)
$ErrorActionPreference='Stop'
$source=(Resolve-Path -LiteralPath $InputFile).Path
if (-not $OutputFile) { $OutputFile=[IO.Path]::ChangeExtension($source,'.rtfa.webm') }
$OutputFile=[IO.Path]::GetFullPath($OutputFile)
if (Test-Path -LiteralPath $OutputFile) { throw "Output already exists: $OutputFile" }
$ffmpeg=(Get-Command ffmpeg -ErrorAction Stop).Source
$ffprobe=(Get-Command ffprobe -ErrorAction Stop).Source
$temp=$OutputFile+'.partial.webm'
if (Test-Path -LiteralPath $temp) { throw "Temporary output already exists: $temp" }
try {
    & $ffmpeg -nostdin -hide_banner -n -i $source -map '0:v:0' -map '0:a:0?' -vf "scale=-2:$Height,setsar=1,fps=25" -c:v libvpx-vp8 -b:v 1200k -maxrate 1600k -bufsize 2400k -crf 12 -pix_fmt yuv420p -g 50 -c:a libopus -b:a 96k -ar 48000 -af 'loudnorm=I=-23:TP=-2:LRA=11' $temp
    if ($LASTEXITCODE -ne 0) { throw "FFmpeg failed" }
    $duration=& $ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 $temp
    if ($LASTEXITCODE -ne 0) { throw "FFprobe failed" }
    Move-Item -LiteralPath $temp -Destination $OutputFile
    Write-Host "RTFA media: $OutputFile"
    Write-Host "Duration (seconds): $duration"
    Write-Host "Import the WebM through the RTFA media library."
} finally {
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
}
