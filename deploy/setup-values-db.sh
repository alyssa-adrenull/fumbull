#!/usr/bin/env bash
# Keeps Dynasty Dealer values forever in a SQLite database on the droplet (scripts/values_db.py) and
# exports per-player history files (web/data/vh/) for the value history charts on player pages.
# Runs once a day at 14:30 UTC, after the daily data refresh has landed on the droplet. No keys needed.
# The first run also backfills estimated weekly dynasty values since 2019 from DynastyProcess (scripts/backfill_dp.py).
#
# Run once on the droplet:
#   sudo bash /opt/fumbull/deploy/setup-values-db.sh
# Database: /var/lib/fumbull-values/values.db. Safe to run again.
set -euo pipefail

DIR="/opt/fumbull"
DBDIR="/var/lib/fumbull-values"

die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "Run this as root, for example with sudo."
[ -f "$DIR/scripts/values_db.py" ] || die "$DIR/scripts/values_db.py not found. Wait for the 10-minute pull, or run: sudo -u fumbull git -C $DIR pull"
command -v python3 >/dev/null || { apt-get update -qq && apt-get install -y -qq python3; }

mkdir -p "$DBDIR"; chown fumbull:fumbull "$DBDIR"; chmod 750 "$DBDIR"

cat > /etc/systemd/system/fumbull-values.service <<UNIT
[Unit]
Description=Store Dynasty Dealer values in Fumbull's history database

[Service]
Type=oneshot
User=fumbull
Environment=VALUES_DB=$DBDIR/values.db
ExecStart=/usr/bin/python3 $DIR/scripts/values_db.py
UNIT
cat > /etc/systemd/system/fumbull-values.timer <<UNIT
[Unit]
Description=Store Dynasty Dealer values daily

[Timer]
OnCalendar=*-*-* 14:30:00 UTC
Persistent=true

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now fumbull-values.timer

echo "Loading today's values and the history kept so far..."
sudo -u fumbull VALUES_DB="$DBDIR/values.db" python3 "$DIR/scripts/values_db.py" --seed
echo "Backfilling estimated dynasty history from DynastyProcess (back to 2019, takes a couple of minutes)..."
command -v git >/dev/null || { apt-get update -qq && apt-get install -y -qq git; }
sudo -u fumbull VALUES_DB="$DBDIR/values.db" python3 "$DIR/scripts/backfill_dp.py" || echo "Backfill failed (see above); the daily saving still works. Run it again with: sudo bash $DIR/deploy/setup-values-db.sh"
echo "Done. The database is $DBDIR/values.db and grows by one day each afternoon."
