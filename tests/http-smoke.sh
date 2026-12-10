#!/usr/bin/env bash
set -Eeuo pipefail
log=$(mktemp)
work=$(mktemp -d)
[[ ! -e var/regie-password && ! -e var/schedule.json && ! -e public/media ]] || { echo "Smoke test requires a clean checkout"; exit 1; }
mkdir -p var public/media
printf "RTFA-ci-password-2026\n" | php tools/regie-password.php
pid=""
cleanup() {
  code=$?
  trap - EXIT
  if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; fi
  if (( code != 0 )); then
    echo "::error::RTFA HTTP smoke test failed"
    cat "$log"
  fi
  rm -f "$log"
  rm -rf "$work" var/sessions var/regie-password var/regie.lock var/login.lock var/login-attempts.json var/library.json var/schedule.json var/schedule-history.json var/antenna-mode.json var/branding.json var/newsroom.json var/audit.json var/templates.json var/uploads var/overlay-uploads var/identity var/accounts.json var/audience.lock var/audience-live.json var/audience-history.json var/backups public/media
  exit "$code"
}
trap cleanup EXIT
APP_ENV=prod APP_SECRET=ci-test-only php -d log_errors=1 -d display_errors=0 -S 127.0.0.1:8080 -t public public/router.php > "$log" 2>&1 &
pid=$!
for attempt in {1..20}; do
  kill -0 "$pid"
  if curl -sS --max-time 2 http://127.0.0.1:8080/player.html >/dev/null 2>&1; then break; fi
  sleep 0.5
done
curl -fsS --max-time 15 http://127.0.0.1:8080/api/antenne | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit(is_array($d)&&isset($d["serverTime"])&&array_key_exists("program",$d)?0:1);'
curl -fsS --max-time 15 http://127.0.0.1:8080/api/programmes | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit(is_array($d)&&isset($d["programmes"])&&is_array($d["programmes"])?0:1);'
curl -fsS http://127.0.0.1:8080/iptv.m3u | grep -F 'tvg-id="rtfa.lapremiere"' >/dev/null
curl -fsS http://127.0.0.1:8080/epg.xml | php -r '$x=simplexml_load_string(stream_get_contents(STDIN));exit($x&&(string)$x->channel["id"]==="rtfa.lapremiere"?0:1);'
echo "HTTP smoke tests OK"

base=http://127.0.0.1:8080
curl -fsS "$base/regie.html" >/dev/null
[[ "$(curl -sS -o /dev/null -w '%{http_code}' "$base/api/regie")" == 401 ]]
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -X POST -d 'password=RTFA-ci-password-2026' "$base/api/regie?action=login")" == 403 ]]
curl -fsS -c "$work/cookies" -H 'X-RTFA-Request: regie' -d 'password=RTFA-ci-password-2026' "$base/api/regie?action=login" > "$work/login"
csrf=$(php -r '$d=json_decode(file_get_contents($argv[1]),true,512,JSON_THROW_ON_ERROR);echo $d["csrf"];' "$work/login")

# The overlay transfer must never publish an incomplete file.
overlay=$(curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d 'size=32' "$base/api/regie?action=overlay-begin" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);echo $d["id"];')
[[ "$overlay" =~ ^[a-f0-9]{32}$ ]]
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d "analogUpload=$overlay" "$base/api/regie?action=branding")" == 422 ]]
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d "id=$overlay" "$base/api/regie?action=overlay-cancel" >/dev/null
curl -fsS -b "$work/cookies" "$base/api/regie" > "$work/state"
rev=$(php -r '$d=json_decode(file_get_contents($argv[1]),true,512,JSON_THROW_ON_ERROR);echo $d["revision"];' "$work/state")
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -b "$work/cookies" -H 'X-RTFA-Request: regie' -X POST "$base/api/regie?action=schedule")" == 403 ]]
printf '\x1a\x45\xdf\xa3fixture' > public/media/fixture.webm
php -r 'echo json_encode(["revision"=>$argv[1],"entries"=>[["title"=>"Test RTFA","file"=>"fixture.webm","start"=>gmdate("c",time()-30),"duration"=>120]]]);' "$rev" > "$work/schedule"
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -H 'Content-Type: application/json' --data-binary @"$work/schedule" "$base/api/regie?action=schedule" >/dev/null
curl -fsS "$base/api/antenne" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit(($d["program"]["title"]??null)==="Test RTFA"?0:1);'
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -H 'Content-Type: application/json' --data-binary @"$work/schedule" "$base/api/regie?action=schedule")" == 409 ]]
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d mode=mire "$base/api/regie?action=mode" >/dev/null
curl -fsS "$base/api/antenne" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit($d["mode"]==="mire"&&$d["program"]===null?0:1);'
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d mode=auto "$base/api/regie?action=mode" >/dev/null
curl -fsS "$base/api/antenne" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit(($d["program"]["title"]??null)==="Test RTFA"?0:1);'
curl -fsS -b "$work/cookies" "$base/api/regie" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit(count($d["history"])===1?0:1);'
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d file=fixture.webm "$base/api/regie?action=delete")" == 422 ]]
for path in index.html programmes.html assets/portal.js assets/player.js assets/mire.svg assets/regie.js; do curl -fsS "$base/$path" >/dev/null; done
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" --data-urlencode file=fixture.webm --data-urlencode title=Fixture --data-urlencode category=JT --data-urlencode duration=120 "$base/api/regie?action=metadata" >/dev/null
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d 'file=fixture.webm&title=Manual&duration=30' "$base/api/regie?action=take" >/dev/null
curl -fsS "$base/api/antenne" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit($d["mode"]==="manual"&&$d["program"]["title"]==="Manual"?0:1);'
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d 'name=La+Premiere&logo=1&ticker=Test' "$base/api/regie?action=branding" >/dev/null
curl -fsS "$base/api/antenne" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit($d["branding"]["ticker"]==="Test"?0:1);'
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d 'title=Edition&script=Texte&kind=JT&status=draft' "$base/api/regie?action=news-save" >/dev/null
curl -fsS -b "$work/cookies" "$base/api/regie" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit(count($d["news"])===1&&count($d["audit"])>=3?0:1);'
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d mode=auto "$base/api/regie?action=mode" >/dev/null
echo "Manual playout, branding, newsroom and audit tests OK"
php -r '$d=json_decode(file_get_contents($argv[1]),true,512,JSON_THROW_ON_ERROR);echo json_encode(["name"=>"Soiree type","entries"=>$d["entries"]]);' "$work/schedule" > "$work/template"
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -H 'Content-Type: application/json' --data-binary @"$work/template" "$base/api/regie?action=template-save" > "$work/template-result"
template_id=$(php -r '$d=json_decode(file_get_contents($argv[1]),true,512,JSON_THROW_ON_ERROR);echo $d["id"];' "$work/template-result")
curl -fsS -b "$work/cookies" "$base/api/regie" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit(count($d["templates"])===1&&$d["templates"][0]["entries"][0]["offset"]===0?0:1);'
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d "id=$template_id" "$base/api/regie?action=template-delete" >/dev/null
curl -fsS -b "$work/cookies" "$base/api/regie" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit(count($d["templates"])===0?0:1);'
echo "Reusable template tests OK"

printf '\x1a\x45\xdf\xa3chunk-test' > "$work/chunk"
size=$(wc -c < "$work/chunk")
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d "title=Segmented&category=JT&duration=10&size=$size" "$base/api/regie?action=upload-begin" > "$work/upload"
upload_id=$(php -r '$d=json_decode(file_get_contents($argv[1]),true,512,JSON_THROW_ON_ERROR);echo $d["id"];' "$work/upload")
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -F "id=$upload_id" -F offset=0 -F "chunk=@$work/chunk" "$base/api/regie?action=upload-chunk" >/dev/null
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d "id=$upload_id" "$base/api/regie?action=upload-status" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit($d["offset"]===(int)$argv[1]?0:1);' "$size"
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -F "id=$upload_id" -F offset=0 -F "chunk=@$work/chunk" "$base/api/regie?action=upload-chunk")" == 409 ]]
[[ ! -e "public/media/$upload_id.webm" ]]
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d "id=$upload_id" "$base/api/regie?action=upload-finish" >/dev/null
cmp "$work/chunk" "public/media/$upload_id.webm"
printf 'RIFF\x18\x00\x00\x00AVI LISTfixture' > "$work/avi"
size=$(wc -c < "$work/avi")
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d "title=AVI&category=JT&duration=10&size=$size&format=avi" "$base/api/regie?action=upload-begin" > "$work/avi-result"
avi_id=$(php -r '$d=json_decode(file_get_contents($argv[1]),true,512,JSON_THROW_ON_ERROR);echo $d["id"];' "$work/avi-result")
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -F "id=$avi_id" -F offset=0 -F "chunk=@$work/avi" "$base/api/regie?action=upload-chunk" >/dev/null
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d "id=$avi_id" "$base/api/regie?action=upload-finish" >/dev/null
cmp "$work/avi" "public/media/$avi_id.avi"
echo "Segmented upload tests OK"

printf '\x00\x00\x00\x18ftypisom\x00\x00\x00\x00isommp42' > "$work/mp4"
size=$(wc -c < "$work/mp4")
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d "title=MP4&category=JT&duration=10&size=$size&format=mp4" "$base/api/regie?action=upload-begin" > "$work/mp4-result"
mp4_id=$(php -r '$d=json_decode(file_get_contents($argv[1]),true,512,JSON_THROW_ON_ERROR);echo $d["id"];' "$work/mp4-result")
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -F "id=$mp4_id" -F offset=0 -F "chunk=@$work/mp4" "$base/api/regie?action=upload-chunk" >/dev/null
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d "id=$mp4_id" "$base/api/regie?action=upload-finish" >/dev/null
cmp "$work/mp4" "public/media/$mp4_id.mp4"
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d "file=$mp4_id.mp4&title=MP4&duration=10" "$base/api/regie?action=take" >/dev/null
curl -fsS "$base/api/antenne" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit(str_ends_with($d["program"]["url"],".mp4")?0:1);'
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d mode=auto "$base/api/regie?action=mode" >/dev/null
echo "MP4 import and manual playout tests OK"


printf '%s' 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=' | base64 -d > "$work/logo.png"
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -F name=RTFA -F logo=1 -F position=top-left -F width=15 -F "logoImage=@$work/logo.png" "$base/api/regie?action=branding" >/dev/null
curl -fsS "$base/api/antenne" > "$work/identity"
image_id=$(php -r '$d=json_decode(file_get_contents($argv[1]),true,512,JSON_THROW_ON_ERROR);if($d["branding"]["position"]!=="top-left"||$d["branding"]["width"]!==15)exit(1);echo $d["branding"]["logoImage"];' "$work/identity")
curl -fsS "$base/api/identity/$image_id" > "$work/received.png"
cmp "$work/logo.png" "$work/received.png"
[[ "$(curl -sS -o /dev/null -w '%{http_code}' "$base/api/identity/00000000000000000000000000000000.png")" == 404 ]]
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d 'name=RTFA&logo=1&remove_logoImage=1' "$base/api/regie?action=branding" >/dev/null
[[ "$(curl -sS -o /dev/null -w '%{http_code}' "$base/api/identity/$image_id")" == 404 ]]
echo "Identity upload, public serving and removal tests OK"

curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d 'name=RTFA&logo=1&mireAudio=tone&mireFrequency=1000&mireVolume=15' "$base/api/regie?action=branding" >/dev/null
curl -fsS "$base/api/antenne" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit($d["branding"]["mireAudio"]==="tone"&&$d["branding"]["mireFrequency"]===1000&&$d["branding"]["mireVolume"]===15?0:1);'
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d 'mireAudio=radio&mireRadio=http://example.invalid/radio' "$base/api/regie?action=branding")" == 422 ]]
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" --data-urlencode mireAudio=radio --data-urlencode mireRadio=https://example.invalid/radio.mp3 "$base/api/regie?action=branding" >/dev/null
curl -fsS "$base/api/antenne" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit($d["branding"]["mireAudio"]==="radio"&&$d["branding"]["mireRadio"]==="https://example.invalid/radio.mp3"?0:1);'
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d 'mireAudio=silent&mireRadio=' "$base/api/regie?action=branding" >/dev/null
echo "Off-air audio configuration tests OK"


curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d 'username=reporter&name=Reporter&role=journalist&enabled=1&password=RTFA-test-journalist-2026' "$base/api/regie?action=account-save" >/dev/null
curl -fsS -c "$work/reporter-cookies" -H 'X-RTFA-Request: regie' -d 'username=reporter&password=RTFA-test-journalist-2026' "$base/api/regie?action=login" > "$work/reporter-login"
rcsrf=$(php -r '$d=json_decode(file_get_contents($argv[1]),true,512,JSON_THROW_ON_ERROR);echo $d["csrf"];' "$work/reporter-login")
curl -fsS -b "$work/reporter-cookies" "$base/api/regie" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit($d["user"]["role"]==="journalist"&&$d["accounts"]===[]&&$d["audit"]===[]?0:1);'
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -b "$work/reporter-cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $rcsrf" -d mode=mire "$base/api/regie?action=mode")" == 403 ]]
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -b "$work/reporter-cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $rcsrf" -d 'title=News&kind=JT&status=approved' "$base/api/regie?action=news-save")" == 403 ]]
curl -fsS -b "$work/reporter-cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $rcsrf" -d 'title=News&kind=JT&status=draft' "$base/api/regie?action=news-save" >/dev/null
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -d 'username=reporter&name=Reporter&role=journalist&enabled=0' "$base/api/regie?action=account-save" >/dev/null
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -b "$work/reporter-cookies" "$base/api/regie")" == 401 ]]
echo "Named accounts, permission enforcement and session revocation tests OK"

[[ "$(curl -sS -o /dev/null -w '%{http_code}' -b "$work/cookies" -d '{}' "$base/api/audience")" == 403 ]]
curl -fsS -H 'X-RTFA-Request: player' -H 'Content-Type: application/json' -d '{"token":"0123456789abcdef0123456789abcdef","state":"playing","source":"embed"}' "$base/api/audience" >/dev/null
curl -fsS -b "$work/cookies" "$base/api/regie?action=supervision" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit($d["audience"]["connected"]===1&&$d["audience"]["states"]["playing"]===1&&$d["audience"]["sources"]["embed"]===1?0:1);'
bash -n tools/backup.sh
bash tools/backup.sh
test -n "$(find var/backups -name 'rtfa-*.tar.gz' -print -quit)"
echo "Audience and private backup tests OK"





curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -X POST "$base/api/regie?action=logout" >/dev/null
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -b "$work/cookies" "$base/api/regie")" == 401 ]]
echo "Regie authentication, CSRF, revision and on-air tests OK"
