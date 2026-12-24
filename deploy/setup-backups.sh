#!/usr/bin/env bash
# Turns on nightly encrypted backups of Fumbull's databases and keys to Backblaze B2.
#
# Run once on the droplet, after setup-accounts.sh:
#   sudo bash /opt/fumbull/deploy/setup-backups.sh
# Safe to run again: press Enter to keep each saved answer. Run it again after deploy/fumbull_backup.py changes too.
#
# First, on backblaze.com (B2 Cloud Storage):
#   1. Create a bucket: Private, Object Lock off. In its Lifecycle Settings pick "Keep only the last version of the file".
#   2. Add an application key: that bucket only, "Allow List All Bucket Names" ticked, Read and Write.
#
# What it does:
#   1. Installs restic, which encrypts everything on this server before sending it.
#   2. Asks for the bucket, its endpoint, and the key, and saves them in /etc/fumbull/backup.env (root only, never in the repo).
#   3. Makes a backup password. Without it the backups can't be opened, so keep a copy away from this server.
#   4. Makes the first backup, and downloads it again to prove that it works.
#   5. Runs a backup every night at 08:30 UTC (3:30 or 4:30 AM Eastern), and emails you if one fails.
#
# On a new server: paste the old backup password when asked. See "Backups" in README.md.
set -euo pipefail

DIR="/opt/fumbull"
ENVF="/etc/fumbull/backup.env"
BIN="/usr/local/sbin/fumbull-backup"
STATE="/var/lib/fumbull-backup"

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "Run this as root, for example with sudo."
[ -f "$DIR/deploy/fumbull_backup.py" ] || die "$DIR/deploy/fumbull_backup.py not found. Run: sudo -u fumbull git -C $DIR pull"
mkdir -p /etc/fumbull
umask 077

saved() { [ -f "$ENVF" ] && sed -n "s/^$1=//p" "$ENVF" || true; }
# ask VAR "question" "saved answer" [hidden]
ask() {
  local a hint=""
  [ -n "$3" ] && hint=" (press Enter to keep the saved one)"
  if [ -n "${4:-}" ]; then read -r -s -p "$2$hint: " a; echo; else read -r -p "$2$hint: " a; fi
  a="$(printf '%s' "$a" | tr -d '[:space:]')"
  printf -v "$1" '%s' "${a:-$3}"
}

say "Installing restic"
command -v restic >/dev/null || { apt-get update -qq && apt-get install -y -qq restic; }
restic version

say "Your Backblaze bucket"
OLD_REPO="$(saved RESTIC_REPOSITORY)"; OLD_REPO="${OLD_REPO#s3:https://}"
ask ENDPOINT "Endpoint, on the bucket's page (like s3.us-east-005.backblazeb2.com)" "${OLD_REPO%%/*}"
ENDPOINT="${ENDPOINT#https://}"; ENDPOINT="${ENDPOINT%/}"
[[ "$ENDPOINT" =~ ^s3\.([a-z0-9-]+)\.backblazeb2\.com$ ]] || die "That doesn't look like a Backblaze endpoint."
REGION="${BASH_REMATCH[1]}"
ask BUCKET "Bucket name" "${OLD_REPO#*/}"
[[ "$BUCKET" =~ ^[A-Za-z0-9-]{6,63}$ ]] || die "That doesn't look like a bucket name."
ask KEY_ID "keyID" "$(saved AWS_ACCESS_KEY_ID)"
ask APP_KEY "applicationKey (hidden)" "$(saved AWS_SECRET_ACCESS_KEY)" hidden
[ -n "$KEY_ID" ] && [ -n "$APP_KEY" ] || die "Both parts of the application key are needed."
REPO="s3:https://$ENDPOINT/$BUCKET"

say "Backup password"
PASS="$(saved RESTIC_PASSWORD)"; NEW_PASS=""; PASTED=""
if [ -n "$PASS" ]; then
  echo "Keeping the saved one."
else
  read -r -s -p "If this bucket already has Fumbull backups, paste their backup password (hidden). Otherwise press Enter: " PASTED; echo
  PASS="$(printf '%s' "$PASTED" | tr -d '[:space:]')"
  [ -n "$PASS" ] || { PASS="$(python3 -c 'import secrets; print("-".join(secrets.token_hex(4) for _ in range(5)))')"; NEW_PASS=1; }
fi

say "Checking the bucket"
export RESTIC_REPOSITORY="$REPO" RESTIC_PASSWORD="$PASS" AWS_ACCESS_KEY_ID="$KEY_ID" AWS_SECRET_ACCESS_KEY="$APP_KEY" AWS_DEFAULT_REGION="$REGION"
export RESTIC_CACHE_DIR="$STATE/cache"
mkdir -p "$STATE"; chmod 700 "$STATE"
INIT=""
if OUT="$(timeout 90 restic cat config 2>&1)"; then
  echo "Found the Fumbull backups in it."
elif grep -qi "wrong password" <<<"$OUT"; then
  die "This bucket already has backups, made with another backup password. Run this again and paste that one."
elif grep -qi "key does not exist" <<<"$OUT"; then
  [ -z "$PASTED" ] || die "This bucket has no Fumbull backups yet. Check the bucket name, or run this again and press Enter at the backup password."
  INIT=1
  echo "It's empty and ready."
else
  printf '%s\n' "$OUT" | tail -n 5 >&2
  die "Couldn't open the bucket. Check the endpoint, the bucket name, and that the key is for this bucket with Read and Write."
fi

if [ -n "$NEW_PASS" ]; then
  printf '\n  Your backup password:\n\n      %s\n\n' "$PASS"
  echo "Save it in your password manager now, with the bucket name. If this server is ever lost, it's the only way to open the backups."
  while :; do
    read -r -s -p "Copy it back from your password manager and paste it here (hidden): " AGAIN; echo
    [ "$(printf '%s' "$AGAIN" | tr -d '[:space:]')" = "$PASS" ] && break
    echo "That's not the same. Try again."
  done
fi
if [ -n "$INIT" ]; then timeout 180 restic init || die "Couldn't write to the bucket. Check the bucket name, and that the key has Read and Write."; fi

say "Alerts"
OLD_MAIL="$(saved ALERT_EMAIL)"
ask MAIL "Email address to tell if a backup fails (saved on this server only; press Enter for none)" "$OLD_MAIL"

TMP="$(mktemp /etc/fumbull/.backup.env.XXXXXX)"
cat > "$TMP" <<ENV
RESTIC_REPOSITORY=$REPO
RESTIC_PASSWORD=$PASS
AWS_ACCESS_KEY_ID=$KEY_ID
AWS_SECRET_ACCESS_KEY=$APP_KEY
AWS_DEFAULT_REGION=$REGION
ALERT_EMAIL=$MAIL
ENV
chown root:root "$TMP"; chmod 600 "$TMP"; mv "$TMP" "$ENVF"
umask 022
install -o root -g root -m 755 "$DIR/deploy/fumbull_backup.py" "$BIN"

if [ -n "$PASTED" ]; then
  echo; echo "Is this a new server that still needs its data put back? Then say no here, restore it first (see Backups in README.md),"
  read -r -p "and run this again to start nightly backups. Start backing up this server now? [y/N] " GO
  [[ "$GO" =~ ^[Yy] ]] || { echo "OK. Nightly backups are off for now. See what's there with: sudo fumbull-backup list"; exit 0; }
fi

say "Installing the nightly timer"
cat > /etc/systemd/system/fumbull-backup.service <<UNIT
[Unit]
Description=Back up Fumbull's databases and keys to Backblaze B2
After=network-online.target
Wants=network-online.target
OnFailure=fumbull-backup-alert.service

[Service]
Type=oneshot
ExecStart=$BIN run
TimeoutStartSec=45min
Nice=15
IOSchedulingClass=idle
MemoryHigh=300M
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$STATE -/var/lib/fumbull-accounts -/var/lib/fumbull-push -/var/lib/fumbull-values
UNIT
cat > /etc/systemd/system/fumbull-backup-alert.service <<UNIT
[Unit]
Description=Email that Fumbull's backup failed

[Service]
Type=oneshot
ExecStart=$BIN alert
UNIT
cat > /etc/systemd/system/fumbull-backup.timer <<UNIT
[Unit]
Description=Back up Fumbull every night

[Timer]
OnCalendar=*-*-* 08:30:00 UTC
RandomizedDelaySec=10min
Persistent=true

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload

say "Making a backup, and downloading it again to check it"
"$BIN" run --verify || die "The backup didn't work, so the nightly timer wasn't turned on. Show Claude the output above (it holds no keys)."
systemctl enable --now fumbull-backup.timer
if [ -n "$MAIL" ] && [ "$MAIL" != "$OLD_MAIL" ]; then
  "$BIN" alert --test || echo "The test email failed, but the backups are on."
fi
echo
echo "Done. Fumbull is backed up every night. See the backups with: sudo fumbull-backup list"
