#!/usr/bin/env bash
# Turns on optional Fumbull accounts (email sign-in links, pick'em, trivia leaderboards).
#
# Run once on the droplet, after setup-droplet.sh:
#   sudo bash /opt/fumbull/deploy/setup-accounts.sh
# Safe to run again: it keeps the database and the saved Postmark token (press Enter to keep it), and restarts
# the service, so run it again after accounts/ code changes too.
#
# What it does:
#   1. Asks for the Postmark server API token (typed hidden) and saves it in /etc/fumbull/accounts.env,
#      readable by root and the fumbull user only. It never goes in the repo.
#      Also asks where to email what people send with the Send feedback button. That stays in the same file.
#   2. Picks a free local port (8809 or the next free one; other apps keep theirs).
#   3. Installs the fumbull-accounts systemd service (Python standard library only, nothing to pip install).
#      The SQLite database is /var/lib/fumbull-accounts/accounts.db.
#   4. Adds "reverse_proxy /api/* 127.0.0.1:<port>" to the fumbull.com block of the Caddyfile (backed up first;
#      restored if Caddy rejects it).
#   5. Optionally sends you a test email, and lets an account start full fantasy leagues while they're being tested.
set -euo pipefail

DIR="/opt/fumbull"
CADDYFILE="/etc/caddy/Caddyfile"
ENVF="/etc/fumbull/accounts.env"

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "Run this as root, for example with sudo."
[ -f "$DIR/accounts/fumbull_accounts.py" ] || die "$DIR/accounts/fumbull_accounts.py not found. Wait for the 10-minute pull, or run: sudo -u fumbull git -C $DIR pull"
id fumbull >/dev/null 2>&1 || die "The fumbull user is missing. Run setup-droplet.sh first."
mkdir -p /etc/fumbull

say "Postmark"
OLD_TOKEN=""; [ -f "$ENVF" ] && OLD_TOKEN="$(sed -n 's/^POSTMARK_TOKEN=//p' "$ENVF")"
if [ -n "$OLD_TOKEN" ]; then
  read -r -s -p "Postmark server API token (press Enter to keep the saved one): " TOKEN; echo
  TOKEN="${TOKEN:-$OLD_TOKEN}"
else
  read -r -s -p "Paste the Postmark server API token for the fumbull server (hidden): " TOKEN; echo
fi
TOKEN="$(printf '%s' "$TOKEN" | tr -d '[:space:]')"
[[ "$TOKEN" =~ ^[A-Za-z0-9-]{20,80}$ ]] || die "That doesn't look like a Postmark token (Postmark > fumbull server > API Tokens)."

say "Feedback"
# From the last run, or else the address setup-backups.sh already has
OLD_FEEDBACK=""
if [ -f "$ENVF" ] && grep -q '^FEEDBACK_TO=' "$ENVF"; then
  OLD_FEEDBACK="$(sed -n 's/^FEEDBACK_TO=//p' "$ENVF")"
elif [ -f /etc/fumbull/backup.env ]; then
  OLD_FEEDBACK="$(sed -n 's/^ALERT_EMAIL=//p' /etc/fumbull/backup.env)"
fi
read -r -p "Email address for what people send with the Send feedback button (press Enter for ${OLD_FEEDBACK:-none}, or type none): " FEEDBACK
FEEDBACK="$(printf '%s' "${FEEDBACK:-$OLD_FEEDBACK}" | tr -d '[:space:]')"
[ "$FEEDBACK" != "none" ] || FEEDBACK=""
[ -z "$FEEDBACK" ] || [[ "$FEEDBACK" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$ ]] || die "That doesn't look like an email address."

say "Picking a free local port"
systemctl stop fumbull-accounts.service 2>/dev/null || true
taken() { ss -ltnH "sport = :$1" 2>/dev/null | grep -q .; }
OLD_PORT=""; [ -f "$ENVF" ] && OLD_PORT="$(sed -n 's/^FUMBULL_ACCOUNTS_PORT=//p' "$ENVF")"
PORT=""
for p in $OLD_PORT 8809 8819 8829 8839 8849 8859; do
  taken "$p" || { PORT="$p"; break; }
done
[ -n "$PORT" ] || die "No free port found. Tell Claude."
echo "Using 127.0.0.1:$PORT"

umask 077
cat > "$ENVF" <<ENV
FUMBULL_ACCOUNTS_PORT=$PORT
POSTMARK_TOKEN=$TOKEN
POSTMARK_STREAM=outbound
MAIL_FROM=signin@fumbull.com
MAIL_DAILY_CAP=300
FEEDBACK_TO=$FEEDBACK
ENV
chown root:fumbull "$ENVF"; chmod 640 "$ENVF"
umask 022

say "Installing the fumbull-accounts service"
cat > /etc/systemd/system/fumbull-accounts.service <<UNIT
[Unit]
Description=Fumbull accounts API (127.0.0.1:$PORT, served at fumbull.com/api/)
After=network-online.target
Wants=network-online.target

[Service]
User=fumbull
Group=fumbull
EnvironmentFile=$ENVF
Environment=FUMBULL_ACCOUNTS_DB=/var/lib/fumbull-accounts/accounts.db
Environment=FUMBULL_DATA=$DIR/web/data
StateDirectory=fumbull-accounts
StateDirectoryMode=0700
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ExecStart=/usr/bin/python3 $DIR/accounts/fumbull_accounts.py serve
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable fumbull-accounts.service >/dev/null
systemctl restart fumbull-accounts.service

say "Adding /api/ to the fumbull.com site in Caddy"
LINE="reverse_proxy /api/* 127.0.0.1:$PORT"
[ -f "$CADDYFILE" ] || die "$CADDYFILE not found."
if grep -qF "$LINE" "$CADDYFILE"; then
  echo "Already there."
else
  grep -qE '^fumbull\.com[[:space:]]*\{' "$CADDYFILE" || die "Couldn't find the 'fumbull.com {' block in $CADDYFILE. Tell Claude how it looks."
  BACKUP="$CADDYFILE.bak.$(date +%Y%m%d%H%M%S)"
  cp "$CADDYFILE" "$BACKUP"
  if grep -qE 'reverse_proxy /api/\* 127\.0\.0\.1:[0-9]+' "$CADDYFILE"; then
    sed -i -E "s#reverse_proxy /api/\* 127\.0\.0\.1:[0-9]+#$LINE#" "$CADDYFILE"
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
if curl -fsS --max-time 5 "http://127.0.0.1:$PORT/api/health" | grep -q '"mail":true' && curl -fsS --max-time 10 https://fumbull.com/api/health | grep -q '"ok":true'; then
  echo "Accounts are on."
else
  echo "Something isn't answering yet. Look at: journalctl -u fumbull-accounts -n 30"
  exit 1
fi

read -r -p "Send a test email? Type an address, or press Enter to skip: " TO
if [ -n "$TO" ]; then
  sudo -u fumbull env $(grep -v '^#' "$ENVF" | xargs) python3 "$DIR/accounts/fumbull_accounts.py" test-mail "$TO" \
    || echo "The test email failed. If Postmark says the sender isn't confirmed, finish verifying fumbull.com under Sender Signatures."
fi
read -r -p "Let an account start full fantasy leagues (in testing)? Type its display name, or press Enter to skip: " WHO
if [ -n "$WHO" ]; then
  sudo -u fumbull env $(grep -v '^#' "$ENVF" | xargs) FUMBULL_ACCOUNTS_DB=/var/lib/fumbull-accounts/accounts.db \
    python3 "$DIR/accounts/fumbull_accounts.py" tester "$WHO" || echo "Check the name on https://fumbull.com/#account, then run this again."
fi
echo "Done. Try it: https://fumbull.com/#account"
