#!/usr/bin/env bash
# Serves fumbull.com's MTA-STS policy at https://mta-sts.fumbull.com/.well-known/mta-sts.txt
#
# First add this DNS record at Porkbun: A, host "mta-sts", answer = this droplet's IP address.
# Then run once on the droplet:
#   sudo bash /opt/fumbull/deploy/setup-mta-sts.sh
# Safe to run again.
#
# It adds deploy/Caddyfile.mta-sts to /etc/caddy/Caddyfile (backed up first; restored if Caddy rejects it)
# and checks that the policy loads. Last step, at Porkbun: TXT, host "_mta-sts", answer "v=STSv1; id=<number>".
# Whenever web/.well-known/mta-sts.txt changes, change that id too, or mail servers keep the old policy.
set -euo pipefail

DIR="/opt/fumbull"
CADDYFILE="/etc/caddy/Caddyfile"
HOST="mta-sts.fumbull.com"
URL="https://$HOST/.well-known/mta-sts.txt"

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Run this as root, for example with sudo."
[ -f "$DIR/web/.well-known/mta-sts.txt" ] || die "The policy file isn't here yet. Run: sudo -u fumbull git -C $DIR pull"
[ -f "$CADDYFILE" ] || die "$CADDYFILE not found."

say "Checking DNS for $HOST"
want="$(getent ahostsv4 fumbull.com | awk 'NR==1{print $1}' || true)"
got="$(getent ahostsv4 "$HOST" | awk 'NR==1{print $1}' || true)"
[ -n "$got" ] || die "$HOST has no address yet. Add the A record at Porkbun, wait a few minutes, and run this again."
[ "$got" = "$want" ] || die "$HOST points to $got, but fumbull.com is at $want. Fix the A record at Porkbun."
echo "$HOST points to $got"

say "Adding $HOST to Caddy"
if grep -qE "^\s*mta-sts\.fumbull\.com\s*\{" "$CADDYFILE"; then
  echo "Already there, leaving it alone."
else
  BACKUP="$CADDYFILE.bak.$(date +%Y%m%d%H%M%S)"
  cp "$CADDYFILE" "$BACKUP"
  { printf '\n'; cat "$DIR/deploy/Caddyfile.mta-sts"; } >> "$CADDYFILE"
  if ! caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null 2>&1; then
    cp "$BACKUP" "$CADDYFILE"
    die "Caddy rejected the new config, so the original was restored. Nothing changed."
  fi
  echo "Backed up the old config to $BACKUP"
fi
systemctl reload caddy

say "Waiting for the certificate and the policy"
for _ in $(seq 12); do
  if curl -fsS --max-time 10 "$URL" 2>/dev/null | grep -q '^version: STSv1'; then
    echo "Working: $URL"
    exit 0
  fi
  sleep 5
done
die "$URL doesn't load yet. Wait a few minutes and run this again. If it still fails, check: journalctl -u caddy -n 50"
