#!/usr/bin/env bash
# Makes fumbull.com harder to scrape: blocks known scrapers, keeps the stats files for Fumbull's own pages, and
# blocks any address that opens over 500 pages and files in 10 minutes for an hour (with fail2ban).
#
#   sudo bash /opt/fumbull/deploy/setup-antiscrape.sh        turn on, or update after a change
#   sudo bash /opt/fumbull/deploy/setup-antiscrape.sh off    turn off
#
# See or lift blocks:
#   sudo fail2ban-client status fumbull-antiscrape
#   sudo fail2ban-client set fumbull-antiscrape unbanip <address>
#
# Only the fumbull.com block in /etc/caddy/Caddyfile changes (one import line; backed up first, and restored if
# Caddy rejects it). A blocked address can't open any site on this droplet until the hour is up. SSH isn't touched.
set -euo pipefail

SRC="/opt/fumbull/deploy/antiscrape"
CADDYFILE="/etc/caddy/Caddyfile"
SNIPPET="/etc/caddy/fumbull-antiscrape.caddy"
RUNDIR="/run/fumbull-antiscrape"
JAIL="/etc/fail2ban/jail.d/fumbull-antiscrape.conf"

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Run this as root, for example with sudo."
[ -f "$CADDYFILE" ] || die "$CADDYFILE not found."

STAMP="$(date +%Y%m%d%H%M%S)"
restore() {
  cp "$CADDYFILE.bak.$STAMP" "$CADDYFILE"
  if [ -f "$SNIPPET.bak" ]; then mv "$SNIPPET.bak" "$SNIPPET"; else rm -f "$SNIPPET"; fi
}
apply_caddy() {
  if ! caddy validate --config "$CADDYFILE" --adapter caddyfile >/tmp/fumbull-caddy-check 2>&1; then
    tail -n 5 /tmp/fumbull-caddy-check >&2
    restore
    die "Caddy rejected the new config, so the original was restored. Nothing changed."
  fi
  if ! systemctl reload caddy; then
    restore
    systemctl reload caddy || true
    die "Caddy couldn't load the new config, so the original was restored. Nothing changed."
  fi
  rm -f "$SNIPPET.bak"
}

if [ "${1:-}" = "off" ]; then
  say "Turning scraping protection off"
  cp "$CADDYFILE" "$CADDYFILE.bak.$STAMP"
  [ ! -f "$SNIPPET" ] || cp "$SNIPPET" "$SNIPPET.bak"
  sed -i '/import .*fumbull-antiscrape/d' "$CADDYFILE"
  apply_caddy
  rm -f "$SNIPPET" "$JAIL" /etc/fail2ban/fail2ban.d/fumbull-antiscrape.conf
  systemctl reload fail2ban 2>/dev/null || true
  systemctl disable --now fumbull-antiscrape-trim.timer 2>/dev/null || true
  rm -f /etc/tmpfiles.d/fumbull-antiscrape.conf
  echo "Off. Run this script again without \"off\" to turn it back on."
  exit 0
fi

[ -d "$SRC" ] || die "The files aren't here yet. Run: sudo -u fumbull git -C /opt/fumbull pull"

say "Making the in-memory request list"
CUSER="$(systemctl show -p User --value caddy)"; CUSER="${CUSER:-root}"
CGROUP="$(id -gn "$CUSER")"
# Made at every boot before Caddy and fail2ban start, since /run is memory and starts empty.
cat > /etc/tmpfiles.d/fumbull-antiscrape.conf <<CONF
d $RUNDIR 0750 $CUSER $CGROUP -
f $RUNDIR/access.log 0640 $CUSER $CGROUP -
CONF
systemd-tmpfiles --create /etc/tmpfiles.d/fumbull-antiscrape.conf
cat > /etc/systemd/system/fumbull-antiscrape-trim.service <<UNIT
[Unit]
Description=Empty Fumbull's in-memory request list

[Service]
Type=oneshot
ExecStart=/usr/bin/truncate -s 0 $RUNDIR/access.log
ExecStart=/usr/bin/find $RUNDIR -type f -name "access-*" -delete
UNIT
cat > /etc/systemd/system/fumbull-antiscrape-trim.timer <<UNIT
[Unit]
Description=Empty Fumbull's in-memory request list every 30 minutes

[Timer]
OnBootSec=30min
OnUnitActiveSec=30min

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now fumbull-antiscrape-trim.timer
systemctl start fumbull-antiscrape-trim.service

say "Adding the rules to Caddy"
cp "$CADDYFILE" "$CADDYFILE.bak.$STAMP"
[ ! -f "$SNIPPET" ] || cp "$SNIPPET" "$SNIPPET.bak"
install -m 644 "$SRC/fumbull-antiscrape.caddy" "$SNIPPET"
if ! grep -q "import .*fumbull-antiscrape" "$CADDYFILE"; then
  sed -i -E "0,/^\s*fumbull\.com\s*\{/s//&\n\timport \/etc\/caddy\/fumbull-antiscrape*.caddy/" "$CADDYFILE"
  grep -q "import .*fumbull-antiscrape" "$CADDYFILE" || { restore; die "Couldn't find the fumbull.com block in $CADDYFILE. Nothing changed."; }
fi
apply_caddy
echo "Backed up the old config to $CADDYFILE.bak.$STAMP"

say "Setting up fail2ban"
if ! command -v fail2ban-client >/dev/null; then
  apt-get update -qq && apt-get install -y -qq fail2ban
  # Ubuntu's package also starts watching SSH logins. Leave SSH as it was, so nobody gets locked out by surprise.
  printf '# Written by setup-antiscrape.sh, which only guards the website. Delete this file to let fail2ban watch SSH too.\n[sshd]\nenabled = false\n' > /etc/fail2ban/jail.d/zz-fumbull-no-sshd.conf
fi
install -m 755 "$SRC/search-crawler.py" /etc/fail2ban/fumbull-search-crawler.py
install -m 644 "$SRC/filter.conf" /etc/fail2ban/filter.d/fumbull-antiscrape.conf
install -m 644 "$SRC/jail.conf" "$JAIL"
# At its usual level fail2ban writes every address it counts to a log on disk. Only write down actual blocks, as
# the privacy page says.
mkdir -p /etc/fail2ban/fail2ban.d
printf '# Written by setup-antiscrape.sh: log blocks, not every visitor.\n[Definition]\nloglevel = NOTICE\n' > /etc/fail2ban/fail2ban.d/fumbull-antiscrape.conf
fail2ban-client -t >/dev/null || { rm -f "$JAIL"; die "fail2ban rejected the settings, so its part is off. The Caddy rules are on. Show Claude: sudo fail2ban-client -t"; }
systemctl enable fail2ban >/dev/null 2>&1
systemctl restart fail2ban

say "Checking"
code() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$@" || true; }
check() { if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "WRONG $1 (got $2, wanted $3)"; BAD=1; fi; }
BAD=0
check "The home page opens" "$(code https://fumbull.com/)" 200
check "Fumbull's pages can load stats" "$(code -H 'Sec-Fetch-Site: same-origin' https://fumbull.com/data/meta.json)" 200
check "Google can load stats" "$(code -A 'Googlebot/2.1' https://fumbull.com/data/meta.json)" 200
check "Others can't take stats files" "$(code https://fumbull.com/data/meta.json)" 403
check "Site copiers are blocked" "$(code -A 'HTTrack' https://fumbull.com/)" 403
for _ in $(seq 10); do fail2ban-client status fumbull-antiscrape >/dev/null 2>&1 && break; sleep 1; done
check "Fast scrapers get blocked" "$(fail2ban-client status fumbull-antiscrape >/dev/null 2>&1 && echo on || echo off)" on
[ "$BAD" = 0 ] || die "Something above isn't right. Turn it off with: sudo bash $0 off"
echo; echo "Scraping protection is on."
