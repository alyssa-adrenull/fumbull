#!/usr/bin/env bash
# One-time setup for Fumbull on a droplet that already runs Caddy.
# Run as root (or with sudo):
#   curl -fsSL https://raw.githubusercontent.com/alyssa-adrenull/fumbull/main/deploy/setup-droplet.sh | sudo bash
#
# What it does:
#   1. Clones the repo to /opt/fumbull (owned by a "fumbull" system user).
#   2. Adds a fumbull.com site to /etc/caddy/Caddyfile (backed up first; restored if Caddy rejects it).
#   3. Adds a systemd timer that pulls the repo every 10 minutes, so the daily data
#      refresh (a GitHub Action) and any code changes go live on their own.
# Safe to run again.
set -euo pipefail

REPO="https://github.com/alyssa-adrenull/fumbull.git"
DIR="/opt/fumbull"
CADDYFILE="/etc/caddy/Caddyfile"
DOMAIN="fumbull.com"

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Run this as root, for example with sudo."
command -v caddy >/dev/null || die "Caddy isn't installed on the host. If Tintricate runs Caddy in Docker, stop here and tell Claude."
[ -f "$CADDYFILE" ] || die "$CADDYFILE not found. Tell Claude where Tintricate's Caddy config lives."
systemctl is-active --quiet caddy || die "The caddy service isn't running under systemd. Tell Claude how Caddy is started."

say "Installing git if needed"
command -v git >/dev/null || { apt-get update -qq && apt-get install -y -qq git; }

say "Creating the fumbull user and cloning the repo"
id fumbull >/dev/null 2>&1 || useradd --system --home "$DIR" --shell /usr/sbin/nologin fumbull
if [ -d "$DIR/.git" ]; then
  sudo -u fumbull git -C "$DIR" pull --ff-only
else
  git clone --depth 1 "$REPO" "$DIR"
  chown -R fumbull:fumbull "$DIR"
fi
chmod 755 "$DIR" "$DIR/web"

say "Adding $DOMAIN to Caddy"
if grep -qE "^\s*$DOMAIN\s*\{" "$CADDYFILE"; then
  echo "$DOMAIN is already in $CADDYFILE, leaving it alone."
else
  BACKUP="$CADDYFILE.bak.$(date +%Y%m%d%H%M%S)"
  cp "$CADDYFILE" "$BACKUP"
  printf '\n' >> "$CADDYFILE"
  cat "$DIR/deploy/Caddyfile.fumbull" >> "$CADDYFILE"
  if ! caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null 2>&1; then
    cp "$BACKUP" "$CADDYFILE"
    caddy validate --config "$CADDYFILE" --adapter caddyfile || true
    die "Caddy rejected the new config, so the original was restored from $BACKUP. Tintricate is untouched."
  fi
  echo "Backed up the old config to $BACKUP"
fi
systemctl reload caddy

say "Installing the auto-update timer"
cat > /etc/systemd/system/fumbull-pull.service <<UNIT
[Unit]
Description=Pull the latest Fumbull code and data
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=fumbull
ExecStart=/usr/bin/git -C $DIR pull --ff-only --quiet
UNIT
cat > /etc/systemd/system/fumbull-pull.timer <<UNIT
[Unit]
Description=Pull Fumbull every 10 minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=10min
Persistent=true

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now fumbull-pull.timer

say "Done"
echo "Fumbull is served from $DIR/web."
echo "Once DNS for $DOMAIN and www.$DOMAIN points at this droplet, Caddy fetches HTTPS certificates by itself."
echo "This droplet's public IPv4 (use it for the DNS A records):"
curl -fsS --max-time 3 http://169.254.169.254/metadata/v1/interfaces/public/0/ipv4/address 2>/dev/null || hostname -I | awk '{print $1}'
echo
