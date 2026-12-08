#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
root="$(cd "$(dirname "$0")/.." && pwd -P)"
var="$root/var"
[[ -d "$var" ]] || { echo "Missing persistent var"; exit 1; }
mkdir -p "$var/backups"
chmod 700 "$var/backups"
exec 8>"$var/regie.lock"
flock -w 30 8
exec 9>"$var/audience.lock"
flock -w 30 9
exec 10>"$var/airlog.lock"
flock -w 30 10
stamp=$(date -u +%Y%m%dT%H%M%SZ)
tmp=$(mktemp "$var/backups/.partial-XXXXXX")
trap 'rm -f "$tmp"' EXIT
files=()
for f in app-secret regie-password accounts.json schedule.json schedule-history.json library.json catalogue.json production.json planning.json traffic-profile.json templates.json antenna-mode.json branding.json newsroom.json audit.json audience-history.json airlog.json identity; do
  [[ ! -e "$var/$f" ]] || files+=("$f")
done
((${#files[@]}>0)) || { echo "Nothing to back up"; exit 1; }
tar -czf "$tmp" -C "$var" -- "${files[@]}"
tar -tzf "$tmp" >/dev/null
chmod 600 "$tmp"
mv -f "$tmp" "$var/backups/rtfa-$stamp.tar.gz"
flock -u 10
flock -u 9
flock -u 8
find "$var/backups" -maxdepth 1 -type f -name 'rtfa-*.tar.gz' -mtime +30 -delete
echo "Private metadata backup completed: $stamp (video files excluded)"
