#!/usr/bin/env bash
# Turns on live scores for fumbull.com: a systemd timer that runs scripts/live_scores.py
# every 15 seconds (30 on the free plan). It calls BALLDONTLIE only on game days and writes web/data/live.json,
# which the site re-reads every 15 seconds (30 on the free plan) while games are on.
#
# Run once on the droplet, after setup-droplet.sh:
#   sudo bash /opt/fumbull/deploy/setup-live.sh
# It asks for your BALLDONTLIE API key (hidden as you type) and stores it in
# /etc/fumbull/live.env, readable by root only. Safe to run again (to change the key too).
set -euo pipefail

DIR="/opt/fumbull"
ENVF="/etc/fumbull/live.env"

die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "Run this as root, for example with sudo."
[ -f "$DIR/scripts/live_scores.py" ] || die "$DIR/scripts/live_scores.py not found. Wait for the 10-minute pull, or run: sudo -u fumbull git -C $DIR pull"
command -v python3 >/dev/null || { apt-get update -qq && apt-get install -y -qq python3; }

mkdir -p /etc/fumbull
if [ -s "$ENVF" ] && [ -z "${NEW_KEY:-}" ]; then
  echo "Using the key already saved in $ENVF (run with NEW_KEY=1 to replace it)."
else
  read -rsp "Paste your BALLDONTLIE API key, then press Enter: " KEY </dev/tty; echo
  [ -n "$KEY" ] || die "No key entered."
  umask 077
  printf 'BDL_API_KEY=%s\n' "$KEY" > "$ENVF"
fi
chmod 600 "$ENVF"; chown root:root "$ENVF"

cat > /etc/systemd/system/fumbull-live.service <<UNIT
[Unit]
Description=Fetch live NFL scores for Fumbull
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=fumbull
EnvironmentFile=$ENVF
ExecStart=/usr/bin/python3 $DIR/scripts/live_scores.py
UNIT
cat > /etc/systemd/system/fumbull-live.timer <<UNIT
[Unit]
Description=Fetch live NFL scores for Fumbull every 15 seconds (30 on the free plan)

[Timer]
OnBootSec=1min
OnUnitActiveSec=15s
AccuracySec=5s

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now fumbull-live.timer

echo "Testing the key with one request now..."
set -a; . "$ENVF"; set +a
if sudo -u fumbull --preserve-env=BDL_API_KEY python3 "$DIR/scripts/live_scores.py" --force; then
  echo "Live scores are on. https://fumbull.com/data/live.json updates every 15 seconds (30 on the free plan) on game days."
else
  echo "The test request failed (see above). Check the key, then run: sudo NEW_KEY=1 bash $DIR/deploy/setup-live.sh"
fi
