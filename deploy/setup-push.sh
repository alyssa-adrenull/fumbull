#!/usr/bin/env bash
# Turns on phone push alerts for fumbull.com (Web Push, free, no outside service).
#
# Run once on the droplet, after setup-droplet.sh:
#   sudo bash /opt/fumbull/deploy/setup-push.sh
# Safe to run again (it keeps the existing keys and subscriptions; run it again after
# push/ code changes to restart the service).
#
# What it does:
#   1. Installs pywebpush in its own Python virtualenv (/opt/fumbull-push/venv).
#   2. Makes a VAPID key pair. The private key stays in /etc/fumbull/push-vapid.pem
#      (readable by root and the fumbull user only) and never goes in the repo.
#   3. Picks a free local port (8797 or the next free one; other apps on the droplet
#      keep theirs) and saves it in /etc/fumbull/push.env.
#   4. Installs two systemd units: fumbull-push (the small API on 127.0.0.1:<port>)
#      and fumbull-push-notify.timer (checks for alerts to send every minute).
#   5. Points "reverse_proxy /push/* 127.0.0.1:<port>" in the fumbull.com block of the
#      Caddyfile at that port (backed up first; restored if Caddy rejects it).
set -euo pipefail

DIR="/opt/fumbull"
VENV="/opt/fumbull-push/venv"
KEY="/etc/fumbull/push-vapid.pem"
CADDYFILE="/etc/caddy/Caddyfile"
PORTF="/etc/fumbull/push.env"

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "Run this as root, for example with sudo."
[ -f "$DIR/push/fumbull_push.py" ] || die "$DIR/push/fumbull_push.py not found. Wait for the 10-minute pull, or run: sudo -u fumbull git -C $DIR pull"
id fumbull >/dev/null 2>&1 || die "The fumbull user is missing. Run setup-droplet.sh first."

say "Installing pywebpush in $VENV"
python3 -c 'import venv, ensurepip' 2>/dev/null || { apt-get update -qq && apt-get install -y -qq python3-venv; }
[ -x "$VENV/bin/python" ] || python3 -m venv "$VENV"
"$VENV/bin/pip" install -q --upgrade pip
"$VENV/bin/pip" install -q -r "$DIR/push/requirements.txt"

say "Making the VAPID keys (kept if they already exist)"
mkdir -p /etc/fumbull
"$VENV/bin/python" "$DIR/push/fumbull_push.py" keys "$KEY"
chown root:fumbull "$KEY"; chmod 640 "$KEY"
echo "Public key: $(FUMBULL_PUSH_KEY=$KEY "$VENV/bin/python" "$DIR/push/fumbull_push.py" pubkey)"

say "Picking a free local port"
systemctl stop fumbull-push.service 2>/dev/null || true
taken() { ss -ltnH "sport = :$1" 2>/dev/null | grep -q .; }
OLD=""; [ -f "$PORTF" ] && OLD="$(sed -n 's/^FUMBULL_PUSH_PORT=//p' "$PORTF")"
PORT=""
for p in $OLD 8797 8798 8799 8807 8817 8827 8837 8847; do
  taken "$p" || { PORT="$p"; break; }
done
[ -n "$PORT" ] || die "No free port found. Tell Claude."
printf 'FUMBULL_PUSH_PORT=%s\n' "$PORT" > "$PORTF"
chown root:fumbull "$PORTF"; chmod 640 "$PORTF"
echo "Using 127.0.0.1:$PORT"
LINE="reverse_proxy /push/* 127.0.0.1:$PORT"

say "Installing the systemd units"
COMMON="User=fumbull
Group=fumbull
EnvironmentFile=$PORTF
Environment=FUMBULL_PUSH_KEY=$KEY
Environment=FUMBULL_PUSH_DB=/var/lib/fumbull-push/push.db
Environment=FUMBULL_DATA=$DIR/web/data
StateDirectory=fumbull-push
StateDirectoryMode=0700
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true"
cat > /etc/systemd/system/fumbull-push.service <<UNIT
[Unit]
Description=Fumbull phone alerts API (127.0.0.1:$PORT, served at fumbull.com/push/)
After=network-online.target
Wants=network-online.target

[Service]
$COMMON
ExecStart=$VENV/bin/python $DIR/push/fumbull_push.py serve
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
cat > /etc/systemd/system/fumbull-push-notify.service <<UNIT
[Unit]
Description=Send Fumbull phone alerts for followed players
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
$COMMON
ExecStart=$VENV/bin/python $DIR/push/fumbull_push.py notify
UNIT
cat > /etc/systemd/system/fumbull-push-notify.timer <<UNIT
[Unit]
Description=Check for Fumbull phone alerts every minute

[Timer]
OnBootSec=2min
OnUnitActiveSec=1min
AccuracySec=10s

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable fumbull-push.service >/dev/null
systemctl restart fumbull-push.service
systemctl enable --now fumbull-push-notify.timer

say "Adding /push/ to the fumbull.com site in Caddy"
[ -f "$CADDYFILE" ] || die "$CADDYFILE not found."
if grep -qF "$LINE" "$CADDYFILE"; then
  echo "Already there."
else
  grep -qE '^fumbull\.com[[:space:]]*\{' "$CADDYFILE" || die "Couldn't find the 'fumbull.com {' block in $CADDYFILE. Tell Claude how it looks."
  BACKUP="$CADDYFILE.bak.$(date +%Y%m%d%H%M%S)"
  cp "$CADDYFILE" "$BACKUP"
  if grep -qE 'reverse_proxy /push/\* 127\.0\.0\.1:[0-9]+' "$CADDYFILE"; then
    # an earlier run used another port: only that line changes
    sed -i -E "s#reverse_proxy /push/\* 127\.0\.0\.1:[0-9]+#$LINE#" "$CADDYFILE"
  else
    sed -i -E "/^fumbull\.com[[:space:]]*\{/a\\	$LINE" "$CADDYFILE"
  fi
  if ! caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null 2>&1; then
    cp "$BACKUP" "$CADDYFILE"
    die "Caddy rejected the change, so the original was restored from $BACKUP. Nothing else changed in Caddy."
  fi
  systemctl reload caddy
  echo "Backed up the old config to $BACKUP"
fi

say "Checking"
sleep 2
if curl -fsS --max-time 5 "http://127.0.0.1:$PORT/push/key" | grep -q '"key"' && curl -fsS --max-time 10 https://fumbull.com/push/key | grep -q '"key"'; then
  echo "Phone alerts are on. Open https://fumbull.com, follow a player, and tap 'Turn on phone alerts' in the Alerts card on Home."
else
  echo "Something isn't answering yet. Look at: journalctl -u fumbull-push -n 30"
fi
