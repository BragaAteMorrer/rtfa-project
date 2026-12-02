#!/usr/bin/env bash
set -Eeuo pipefail
log=$(mktemp)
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
