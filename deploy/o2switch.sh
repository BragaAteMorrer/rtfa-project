#!/usr/bin/env bash
set -Eeuo pipefail
umask 027
sha=${1:?release SHA required}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || exit 2
root="$HOME/rtfa-deploy"
archive="$root/incoming-$sha.tar.gz"
release="$root/releases/$sha-$(date +%s)-$$"
mkdir -p "$root/releases" "$root/shared/var" "$root/shared/media" "$root/shared/broadcast" "$root/shared/fonts"
chmod 711 "$root" "$root/releases" "$root/shared"
chmod 700 "$root/shared/var"
chmod 755 "$root/shared/media" "$root/shared/broadcast" "$root/shared/fonts"
exec 9>"$root/deploy.lock"
flock -n 9 || { echo "Deployment already running"; exit 1; }
php=/opt/alt/php85/usr/bin/php
[[ -x "$php" ]] || { echo "PHP 8.5 CLI unavailable at expected path"; exit 1; }
"$php" -r 'exit(PHP_VERSION_ID >= 80500 && PHP_VERSION_ID < 80600 ? 0 : 1);'
[[ -f "$archive" ]] || exit 1
[[ ! -e "$root/current" || -L "$root/current" ]] || { echo "current must be a symlink"; exit 1; }
old=$(readlink "$root/current" || true)
if [[ -n "$old" ]]; then
  [[ "$old" == "$root/releases/"* && -d "$old/public" ]] || { echo "Unexpected current target"; exit 1; }
fi
if [[ ! -s "$root/shared/var/app-secret" ]]; then
  (umask 077; "$php" -r 'echo bin2hex(random_bytes(32));' > "$root/shared/var/app-secret")
fi
chmod 600 "$root/shared/var/app-secret"
mkdir "$release"
chmod 711 "$release"
switched=0
rollback() {
  code=$?
  trap - EXIT
  if [[ $code != 0 && $switched == 1 ]]; then
    if [[ -n "$old" ]]; then
      ln -s "$old" "$root/rollback-$$"
      mv -Tf "$root/rollback-$$" "$root/current"
      echo "Previous release restored"
    else
      rm -f "$root/current"
      echo "First release failed; current removed"
    fi
  fi
  if [[ -n "${probe:-}" ]]; then rm -rf "$probe"; fi
  rm -f "$archive"
  exit "$code"
}
trap rollback EXIT
tar -xzf "$archive" -C "$release"
find "$release/public" -type d -exec chmod 755 {} +
find "$release/public" -type f -exec chmod 644 {} +
chmod 711 "$release"
if [[ -d "$root/shared/media" ]]; then
  cat > "$root/shared/media/.htaccess" <<'MEDIA_RULES'
Options -Indexes
<FilesMatch "^(?![a-zA-Z0-9_-]+\\.(webm|mp4|mkv|avi|mp3|wav|flac|ogg)$).+">
    Require all denied
</FilesMatch>
MEDIA_RULES
  chmod 644 "$root/shared/media/.htaccess"
fi
[[ -f "$release/vendor/autoload_runtime.php" && -f "$release/public/index.php" ]]
[[ ! -e "$release/var" && ! -e "$release/public/media" ]]
ln -s "$root/shared/var" "$release/var"
ln -s "$root/shared/media" "$release/public/media"
ln -s "$root/shared/broadcast" "$release/public/broadcast"
ln -s "$root/shared/fonts" "$release/public/fonts"
cat > "$root/shared/fonts/.htaccess" <<'FONT_RULES'
Options -Indexes
<FilesMatch "^(?!eurostile\.woff2$).+">
    Require all denied
</FilesMatch>
AddType font/woff2 .woff2
FONT_RULES
chmod 644 "$root/shared/fonts/.htaccess"
cat > "$root/shared/broadcast/.htaccess" <<'BROADCAST_RULES'
Options -Indexes
<FilesMatch "^(?!seg[0-9]{6}\.ts$).+">
    Require all denied
</FilesMatch>
AddType video/mp2t .ts
<IfModule mod_headers.c>
Header set Cache-Control "public, max-age=86400, immutable"
Header always set X-Content-Type-Options "nosniff"
</IfModule>
BROADCAST_RULES
chmod 644 "$root/shared/broadcast/.htaccess"
"$php" -r 'require $argv[1];' "$release/vendor/autoload.php"
"$php" "$release/tests/schedule.php"
printf '%s\n' "$sha" > "$release/public/release.txt"
chmod 644 "$release/public/release.txt"
# A different script filename on every deployment avoids stale LSAPI/OPcache
# entries keyed by the unchanged current/public/index.php pathname.
entry="rtfa-$(basename "$release").php"
cp "$release/public/index.php" "$release/public/$entry"
chmod 644 "$release/public/$entry"
sed -i "s@RewriteRule \^ index\.php \[L\]@RewriteRule ^ $entry [L]@" "$release/public/.htaccess"
grep -Fq "RewriteRule ^ $entry [L]" "$release/public/.htaccess" || { echo "Front controller rewrite missing"; exit 1; }
"$php" -l "$release/public/$entry"
echo "Release-specific PHP entry: $entry"
ln -s "$release" "$root/next-$$"
mv -Tf "$root/next-$$" "$root/current"
switched=1
url=https://rtfa.bragaatemorrer.fr
probe=$(mktemp -d)
# Keep private probe files outside the document root.
check_release() {
  local endpoint=$1 expected=$2 status actual
  status=$(curl -sS --max-time 10 -H 'Cache-Control: no-cache' -D "$probe/headers" -o "$probe/body" -w '%{http_code}' "$url/$endpoint?rev=$sha&probe=$attempt") || return 1
  actual=$(awk 'tolower($1)=="x-rtfa-release:" {gsub(/\r/,"",$2); print $2}' "$probe/headers" | tail -n 1)
  echo "HTTPS $endpoint: $status; PHP release: ${actual:-unknown}"
  [[ "$actual" == "$sha" ]] || return 1
  if [[ "$expected" == public ]]; then
    [[ "$status" == 200 ]] || return 1
    "$php" -r '$d=json_decode(file_get_contents($argv[1]),true);exit(is_array($d)&&isset($d["serverTime"])&&array_key_exists("program",$d)?0:1);' "$probe/body" || return 1
  else
    [[ "$status" == 401 || "$status" == 503 ]] || return 1
    "$php" -r '$d=json_decode(file_get_contents($argv[1]),true);exit(is_array($d)&&isset($d["error"])?0:1);' "$probe/body" || return 1
  fi
}
for attempt in $(seq 1 12); do
  echo "Production health check $attempt/12"
  if [[ "$(curl -fsS --max-time 10 -H 'Cache-Control: no-cache' "$url/release.txt?rev=$sha&probe=$attempt" || true)" == "$sha" ]] &&
     check_release api/antenne public &&
     check_release api/regie protected; then
    for page in index.html player.html direct.html programmes.html regie.html assets/direct.js assets/vendor/hls.min.js assets/player.js assets/portal.js assets/regie.js; do
      curl -fsS --max-time 10 "$url/$page?rev=$sha" >/dev/null
    done
    for private in composer.json var/app-secret vendor/autoload.php; do
      status=$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "$url/$private")
      [[ "$status" == 403 || "$status" == 404 ]] || { echo "Unexpected HTTP status for private path: $private"; exit 1; }
    done
    status=$(curl -sS --max-time 10 -D "$probe/headers" -o "$probe/body" -w '%{http_code}' "$url/live/index.m3u8?rev=$sha")
    [[ "$status" == 200 || "$status" == 503 ]] && grep -q '^#EXTM3U' "$probe/body" || { echo "HLS route unhealthy: $status"; exit 1; }
    echo "HLS route available: HTTP $status"
    # Install a single persistent, non-overlapping media normalization task if supported.
    if command -v python3 >/dev/null && command -v ffmpeg >/dev/null && command -v ffprobe >/dev/null && command -v crontab >/dev/null; then
      cronfile=$(mktemp)
      { crontab -l 2>/dev/null || true; } | grep -v ' # RTFA_MEDIA_NORMALIZER
    exit 0
  fi
  sleep 5
done
echo "HTTP health check failed; check document root, TLS and PHP handler"
for endpoint in release.txt player.html api/antenne api/regie "$entry"; do
  echo "HTTPS $endpoint: $(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "$url/$endpoint" || true)"
done
ls -ld "$root" "$root/releases" "$release" "$release/public" "$root/current"
ls -l "$release/public/release.txt" "$release/public/player.html"
if command -v namei >/dev/null; then namei -l "$root/current/public/release.txt"; fi
exit 1
 > "$cronfile" || true
      printf '*/5 * * * * PATH=%s %s "%s/current/tools/media-normalize.py" --root "%s" >> "%s/shared/var/media-normalizer.log" 2>&1 # RTFA_MEDIA_NORMALIZER\n' "$PATH" "$(command -v python3)" "$root" "$root" "$root" >> "$cronfile"
      if crontab "$cronfile"; then echo "Media normalization cron installed"; else echo "::warning::Media normalization cron installation failed"; fi
      rm -f "$cronfile"
    else
      echo "::warning::Automatic media conversion unavailable: Python, FFmpeg, FFprobe or cron missing on hosting"
    fi
    echo "Deployment healthy: $sha"
    exit 0
  fi
  sleep 5
done
echo "HTTP health check failed; check document root, TLS and PHP handler"
for endpoint in release.txt player.html api/antenne api/regie "$entry"; do
  echo "HTTPS $endpoint: $(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "$url/$endpoint" || true)"
done
ls -ld "$root" "$root/releases" "$release" "$release/public" "$root/current"
ls -l "$release/public/release.txt" "$release/public/player.html"
if command -v namei >/dev/null; then namei -l "$root/current/public/release.txt"; fi
exit 1
