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
  rm -rf "$work" var/sessions var/regie-password var/regie.lock var/login.lock var/login-attempts.json var/library.json var/schedule.json public/media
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
echo "HTTP smoke tests OK"

base=http://127.0.0.1:8080
curl -fsS "$base/regie.html" >/dev/null
[[ "$(curl -sS -o /dev/null -w '%{http_code}' "$base/api/regie")" == 401 ]]
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -X POST -d 'password=RTFA-ci-password-2026' "$base/api/regie?action=login")" == 403 ]]
curl -fsS -c "$work/cookies" -H 'X-RTFA-Request: regie' -d 'password=RTFA-ci-password-2026' "$base/api/regie?action=login" > "$work/login"
csrf=$(php -r '$d=json_decode(file_get_contents($argv[1]),true,512,JSON_THROW_ON_ERROR);echo $d["csrf"];' "$work/login")
curl -fsS -b "$work/cookies" "$base/api/regie" > "$work/state"
rev=$(php -r '$d=json_decode(file_get_contents($argv[1]),true,512,JSON_THROW_ON_ERROR);echo $d["revision"];' "$work/state")
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -b "$work/cookies" -H 'X-RTFA-Request: regie' -X POST "$base/api/regie?action=schedule")" == 403 ]]
printf '\x1a\x45\xdf\xa3fixture' > public/media/fixture.webm
php -r 'echo json_encode(["revision"=>$argv[1],"entries"=>[["title"=>"Test RTFA","file"=>"fixture.webm","start"=>gmdate("c",time()-30),"duration"=>120]]]);' "$rev" > "$work/schedule"
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -H 'Content-Type: application/json' --data-binary @"$work/schedule" "$base/api/regie?action=schedule" >/dev/null
curl -fsS "$base/api/antenne" | php -r '$d=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);exit(($d["program"]["title"]??null)==="Test RTFA"?0:1);'
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -H 'Content-Type: application/json' --data-binary @"$work/schedule" "$base/api/regie?action=schedule")" == 409 ]]
curl -fsS -b "$work/cookies" -H 'X-RTFA-Request: regie' -H "X-CSRF-Token: $csrf" -X POST "$base/api/regie?action=logout" >/dev/null
[[ "$(curl -sS -o /dev/null -w '%{http_code}' -b "$work/cookies" "$base/api/regie")" == 401 ]]
echo "Regie authentication, CSRF, revision and on-air tests OK"
