#!/usr/bin/env bash
# Shows Fumbull's own "page not found" (web/404.html) when someone opens an address that doesn't exist.
# Run once on the droplet:
#   sudo bash /opt/fumbull/deploy/setup-404.sh
# Safe to run again: it replaces its own lines with the latest ones.
#
# It copies the "Page not found" lines from deploy/Caddyfile.fumbull into the fumbull.com block of
# /etc/caddy/Caddyfile (backed up first; restored if Caddy rejects it). No other site is touched.
set -euo pipefail

DIR="/opt/fumbull"
CADDYFILE="/etc/caddy/Caddyfile"

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Run this as root, for example with sudo."
[ -f "$DIR/web/404.html" ] || die "The page isn't here yet. Run: sudo -u fumbull git -C $DIR pull"
[ -f "$CADDYFILE" ] || die "$CADDYFILE not found."

say "Adding the page to Caddy"
BLOCK="$(mktemp)"; NEW="$(mktemp)"
trap 'rm -f "$BLOCK" "$NEW"' EXIT
sed -n '/^\t# Page not found:/,/^\t# End page not found/p' "$DIR/deploy/Caddyfile.fumbull" > "$BLOCK"
grep -q "End page not found" "$BLOCK" || die "Couldn't find the lines to add in $DIR/deploy/Caddyfile.fumbull. Nothing changed."
# Drop an earlier copy of the lines, then put them at the top of the fumbull.com block.
sed '/^\t# Page not found:/,/^\t# End page not found/d' "$CADDYFILE" |
  awk -v block="$BLOCK" '{ print } !done && /^[ \t]*fumbull\.com[ \t]*\{/ { while ((getline line < block) > 0) print line; done = 1 }' > "$NEW"
grep -q "End page not found" "$NEW" || die "Couldn't find the fumbull.com block in $CADDYFILE. Nothing changed."

BACKUP="$CADDYFILE.bak.$(date +%Y%m%d%H%M%S)"
cp "$CADDYFILE" "$BACKUP"
cat "$NEW" > "$CADDYFILE"
if ! caddy validate --config "$CADDYFILE" --adapter caddyfile >/tmp/fumbull-caddy-check 2>&1; then
  tail -n 5 /tmp/fumbull-caddy-check >&2
  cp "$BACKUP" "$CADDYFILE"
  die "Caddy rejected the new config, so the original was restored. Nothing changed."
fi
if ! systemctl reload caddy; then
  cp "$BACKUP" "$CADDYFILE"
  systemctl reload caddy || true
  die "Caddy couldn't load the new config, so the original was restored. Nothing changed."
fi
echo "Backed up the old config to $BACKUP"

say "Checking"
code() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$1" || true; }
[ "$(code https://fumbull.com/)" = 200 ] || die "The home page isn't loading. Put the old config back with: sudo cp $BACKUP $CADDYFILE && sudo systemctl reload caddy"
echo "ok    The home page opens"
page="$(curl -s --max-time 10 https://fumbull.com/no-such-page || true)"
case "$page" in *"You fumbled the link"*) echo "ok    A mistyped address shows the page not found" ;; *) die "A mistyped address still doesn't show the page. Show Claude the output above." ;; esac
echo; echo "Done. Try it: https://fumbull.com/oops"
