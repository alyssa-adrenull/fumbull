#!/usr/bin/env bash
# Puts Fumbull Fantasy at https://fantasy.fumbull.com
#
# First add this DNS record at Porkbun: A, host "fantasy", answer = this droplet's IP address (the same as fumbull.com).
# Then run once on the droplet, after setup-accounts.sh:
#   sudo bash /opt/fumbull/deploy/setup-fantasy.sh
# Safe to run again: it replaces its own lines with the latest ones.
#
# It adds deploy/Caddyfile.fantasy to /etc/caddy/Caddyfile, with the ports fumbull.com already uses (backed up first;
# restored if Caddy rejects it), restarts the accounts service so it accepts the new address, and checks that the
# app loads. No other site is touched.
set -euo pipefail

DIR="/opt/fumbull"
CADDYFILE="/etc/caddy/Caddyfile"
HOST="fantasy.fumbull.com"

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Run this as root, for example with sudo."
[ -f "$DIR/web/fantasy-app/index.html" ] || die "The app isn't here yet. Run: sudo -u fumbull git -C $DIR pull"
[ -f "$CADDYFILE" ] || die "$CADDYFILE not found."

say "Checking DNS for $HOST"
want="$(getent ahostsv4 fumbull.com | awk 'NR==1{print $1}' || true)"
got="$(getent ahostsv4 "$HOST" | awk 'NR==1{print $1}' || true)"
[ -n "$got" ] || die "$HOST has no address yet. Add the A record at Porkbun, wait a few minutes, and run this again."
[ "$got" = "$want" ] || die "$HOST points to $got, but fumbull.com is at $want. Fix the A record at Porkbun."
echo "$HOST points to $got"

say "Adding $HOST to Caddy"
port() { sed -nE "s#^[[:space:]]*reverse_proxy /$1/\* 127\.0\.0\.1:([0-9]+).*#\1#p" "$CADDYFILE" | head -n 1; }
API="$(port api)"; PUSH="$(port push)"
[ -n "$API" ] || die "Couldn't find the accounts server in $CADDYFILE. Run setup-accounts.sh first."
[ -n "$PUSH" ] || die "Couldn't find the alert server in $CADDYFILE. Run setup-push.sh first."
NEW="$(mktemp)"; trap 'rm -f "$NEW"' EXIT
sed '/^# Start Fumbull Fantasy$/,/^# End Fumbull Fantasy$/d' "$CADDYFILE" > "$NEW"
if grep -qE '^[[:space:]]*fantasy\.fumbull\.com' "$NEW"; then die "$CADDYFILE already has a $HOST block that this script didn't write. Nothing changed. Show Claude that block."; fi
sed -n '/^# Start Fumbull Fantasy$/,/^# End Fumbull Fantasy$/p' "$DIR/deploy/Caddyfile.fantasy" | sed "s/API_PORT/$API/; s/PUSH_PORT/$PUSH/" >> "$NEW"
grep -q '^# End Fumbull Fantasy$' "$NEW" || die "Couldn't find the lines to add in $DIR/deploy/Caddyfile.fantasy. Nothing changed."

BACKUP="$CADDYFILE.bak.$(date +%Y%m%d%H%M%S)"
cp "$CADDYFILE" "$BACKUP"
cat "$NEW" > "$CADDYFILE"
if ! out="$(caddy validate --config "$CADDYFILE" --adapter caddyfile 2>&1)"; then
  printf '%s\n' "$out" | tail -n 5 >&2
  cp "$BACKUP" "$CADDYFILE"
  die "Caddy rejected the new config, so the original was restored. Nothing changed."
fi
if ! systemctl reload caddy; then
  cp "$BACKUP" "$CADDYFILE"
  systemctl reload caddy || true
  die "Caddy couldn't load the new config, so the original was restored. Nothing changed."
fi
echo "Backed up the old config to $BACKUP"

say "Restarting accounts, so sign-in works at the new address"
systemctl restart fumbull-accounts.service

say "Waiting for the certificate and the app"
[ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 https://fumbull.com/ || true)" = 200 ] || die "fumbull.com isn't loading. Put the old config back with: sudo cp $BACKUP $CADDYFILE && sudo systemctl reload caddy"
for _ in $(seq 18); do
  if curl -fsS --max-time 10 "https://$HOST/" 2>/dev/null | grep -q 'data-app="fantasy"' && curl -fsS --max-time 10 "https://$HOST/api/health" 2>/dev/null | grep -q '"ok":true'; then
    echo; echo "Fumbull Fantasy is on. Try it: https://$HOST"
    exit 0
  fi
  sleep 5
done
die "https://$HOST doesn't load yet. Wait a few minutes and run this again. If it still fails, check: journalctl -u caddy -n 50"
