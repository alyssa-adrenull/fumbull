#!/usr/bin/env bash
# Turns on live college football scores: a systemd timer that checks every 30 seconds; scripts/cfb_live.py only calls the API every 5 to 10 minutes while games are on.
# The script only calls CollegeFootballData's /scoreboard while an FBS game is on, and spaces the calls
# so the month stays under CFB_LIVE_CAP (default 3,800), leaving room for the weekly data build.
# It writes web/data/cfb/live.json, which the College pages re-read every 30 seconds during games.
# The live scoreboard needs CFBD's Tier 1 plan or higher.
#
# Run once on the droplet:
#   sudo bash /opt/fumbull/deploy/setup-cfb-live.sh
# It asks for your CollegeFootballData API key (hidden as you type) and stores it in
# /etc/fumbull/cfb.env, readable by root only. Safe to run again (NEW_KEY=1 to change the key).
set -euo pipefail

DIR="/opt/fumbull"
ENVF="/etc/fumbull/cfb.env"

die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "Run this as root, for example with sudo."
[ -f "$DIR/scripts/cfb_live.py" ] || die "$DIR/scripts/cfb_live.py not found. Wait for the 10-minute pull, or run: sudo -u fumbull git -C $DIR pull"
command -v python3 >/dev/null || { apt-get update -qq && apt-get install -y -qq python3; }

mkdir -p /etc/fumbull
if [ -s "$ENVF" ] && [ -z "${NEW_KEY:-}" ]; then
  echo "Using the key already saved in $ENVF (run with NEW_KEY=1 to replace it)."
else
  read -rsp "Paste your CollegeFootballData API key, then press Enter: " KEY </dev/tty; echo
  [ -n "$KEY" ] || die "No key entered."
  umask 077
  printf 'CFBD_API_KEY=%s\n' "$KEY" > "$ENVF"
fi
chmod 600 "$ENVF"; chown root:root "$ENVF"

cat > /etc/systemd/system/fumbull-cfb-live.service <<UNIT
[Unit]
Description=Fetch live college football scores for Fumbull
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=fumbull
EnvironmentFile=$ENVF
ExecStart=/usr/bin/python3 $DIR/scripts/cfb_live.py
UNIT
cat > /etc/systemd/system/fumbull-cfb-live.timer <<UNIT
[Unit]
Description=Check for live college scores (API called every 5 to 10 minutes during games)

[Timer]
OnBootSec=1min
OnUnitActiveSec=30s
AccuracySec=5s

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now fumbull-cfb-live.timer

echo "Testing the key with one request now..."
set -a; . "$ENVF"; set +a
if sudo -u fumbull --preserve-env=CFBD_API_KEY python3 "$DIR/scripts/cfb_live.py" --force; then
  echo "Live college scores are on. https://fumbull.com/data/cfb/live.json updates while FBS games are on."
else
  echo "The test request failed (see above). Check the key, then run: sudo NEW_KEY=1 bash $DIR/deploy/setup-cfb-live.sh"
fi
