#!/usr/bin/env python3
"""Encrypted nightly backups of Fumbull's databases and keys to Backblaze B2, using restic.

deploy/setup-backups.sh installs this as /usr/local/sbin/fumbull-backup (a root-owned copy, so a change to the repo
never runs as root by itself) with a nightly timer. By hand, on the droplet:

  sudo fumbull-backup run                          back up now (add --verify to test-restore it too)
  sudo fumbull-backup list                         the backups there are
  sudo fumbull-backup restore accounts [ID]        put a database back: accounts, push, or values (newest unless ID is given)
  sudo fumbull-backup restore keys [ID]            put back the files of /etc/fumbull
  sudo fumbull-backup fetch FOLDER [ID]            only download a backup's files into a new folder

What's in a backup: a consistent copy of each SQLite database (taken while the site keeps running), plus the keys in
/etc/fumbull except backup.env. Everything is encrypted here before it's sent. Backups are kept for 30 days.
The privacy page promises that a deleted account leaves the backups within 35 days, so change both together.
Settings are in /etc/fumbull/backup.env. Python standard library only, plus the restic command.
"""
import json, os, pathlib, shutil, sqlite3, subprocess, sys, time, urllib.request
from contextlib import closing

ROOT = pathlib.Path(os.environ.get("FUMBULL_BACKUP_ROOT", "/"))  # another root is only for tests
ETC = ROOT / "etc/fumbull"
STATE = ROOT / "var/lib/fumbull-backup"
KEEP = "30d"
# name: (database, table to count, systemd units to stop during a restore and start again)
DBS = {
    "accounts": (ROOT / "var/lib/fumbull-accounts/accounts.db", "users", ["fumbull-accounts.service"]),
    "push": (ROOT / "var/lib/fumbull-push/push.db", "subs", ["fumbull-push-notify.timer", "fumbull-push.service"]),
    "values": (ROOT / "var/lib/fumbull-values/values.db", None, ["fumbull-values.timer"]),
}


def die(msg):
    sys.exit(f"ERROR: {msg}")


def read_env(name):
    f = ETC / name
    if not f.is_file():
        return {}
    return dict(line.split("=", 1) for line in f.read_text().splitlines() if "=" in line and not line.startswith("#"))


def restic(*args, **kw):
    env = {**os.environ, **{k: v for k, v in read_env("backup.env").items() if k.startswith(("RESTIC_", "AWS_"))},
           "RESTIC_CACHE_DIR": str(STATE / "cache"), "GOMAXPROCS": "1", "GOGC": "20"}  # small, shared droplet
    if "RESTIC_REPOSITORY" not in env:
        die("Backups aren't set up. Run: sudo bash /opt/fumbull/deploy/setup-backups.sh")
    return subprocess.run(["restic", *args], env=env, check=kw.pop("check", True), **kw)


def fresh(name):
    d = STATE / name
    shutil.rmtree(d, ignore_errors=True)
    d.mkdir(parents=True, mode=0o700)
    return d


def check_db(path):
    with closing(sqlite3.connect(path)) as c:
        ok = c.execute("PRAGMA quick_check").fetchone()[0]
    if ok != "ok":
        raise RuntimeError(f"{path.name} is damaged: {ok}")


def slim(name, path):
    """Leaves out what the site promises to forget: sign-in links, the 2-day email log, and leftovers of deleted rows."""
    if name == "values":
        return
    with closing(sqlite3.connect(path, isolation_level=None)) as c:
        if name == "accounts":
            c.execute("DELETE FROM tokens")
            c.execute("DELETE FROM mail_log")
        c.execute("VACUUM")  # deleted accounts would otherwise linger in the file's free pages


def count(name, path):
    """How many accounts or phones a database holds, to compare two copies. None when that can't be told."""
    table = DBS[name][1]
    if not table or not path.is_file():
        return None
    try:
        with closing(sqlite3.connect(path)) as c:
            return c.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
    except sqlite3.Error:
        return None


def run(verify=False):
    stage = fresh("staging")
    try:
        saved = []
        for name, (db, _, _) in DBS.items():
            if not db.parent.is_dir():
                print(f"{name}: not set up on this server, skipped")
                continue
            if not db.is_file():
                raise RuntimeError(f"{db} is missing")
            out = stage / f"{name}.db"
            with closing(sqlite3.connect(f"file:{db}?mode=rw", uri=True, timeout=30)) as src, closing(sqlite3.connect(out)) as dst:
                src.backup(dst)
                dst.execute("PRAGMA journal_mode=DELETE")  # one file, no -wal beside it
            slim(name, out)
            check_db(out)
            saved.append(name)
        if not saved:
            raise RuntimeError("no database found to back up")
        (stage / "keys").mkdir()
        for f in ETC.iterdir():
            if f.is_file() and f.name != "backup.env" and not f.name.startswith(".") and ".before-" not in f.name:
                shutil.copyfile(f, stage / "keys" / f.name)
        restic("unlock", "--quiet")  # only clears locks left by a run that was cut off
        restic("backup", "--quiet", "--tag", "fumbull", "--host", "fumbull", ".", cwd=stage)
        restic("forget", "--quiet", "--tag", "fumbull", "--group-by", "", "--keep-within", KEEP, "--prune")
        print(f"Backed up {', '.join(saved)}, and the keys")
        if verify:
            restic("check", "--quiet")
            back = fresh("verify")
            restic("restore", "latest", "--quiet", "--tag", "fumbull", "--target", str(back))
            for name in saved:
                check_db(back / f"{name}.db")
                if (back / f"{name}.db").read_bytes() != (stage / f"{name}.db").read_bytes():
                    raise RuntimeError(f"the downloaded {name}.db doesn't match what was sent")
            print("Downloaded it again, and every database matches and opens")
    finally:
        shutil.rmtree(stage, ignore_errors=True)
        shutil.rmtree(STATE / "verify", ignore_errors=True)


def snapshots(*args):
    out = restic("snapshots", "--json", "--tag", "fumbull", *args, stdout=subprocess.PIPE, text=True).stdout
    return sorted(json.loads(out) or [], key=lambda s: s["time"])


def pick(sid):
    snaps = snapshots(*([sid] if sid else []))
    if not snaps:
        die("No backups found.")
    return snaps[-1]


def when(s):
    return s["time"][:16].replace("T", " ")


def fetch(folder, sid=None):
    d = pathlib.Path(folder)
    if d.exists():
        die(f"{d} already exists. Give a new folder.")
    s = pick(sid)
    d.mkdir(mode=0o700, parents=True)
    restic("restore", s["id"], "--quiet", "--target", str(d))
    print(f"The backup from {when(s)} is in {d}. It holds email addresses and keys, so delete it when you're done.")


def systemctl(verb, units):
    for u in units:
        if subprocess.run(["systemctl", "cat", u], capture_output=True).returncode == 0:
            subprocess.run(["systemctl", verb, u], check=True)


def confirm(q):
    if input(f"{q} Type yes to go on: ").strip().lower() != "yes":
        sys.exit("Nothing changed.")


def restore(what, sid=None):
    if what != "keys" and what not in DBS:
        die(f"Choose one of: {', '.join(DBS)}, keys")
    s, d, stamp = pick(sid), fresh("restore"), time.strftime("%Y%m%d%H%M%S")
    try:
        restic("restore", s["id"], "--quiet", "--target", str(d))
        if what == "keys":
            files = sorted((d / "keys").iterdir())
            confirm(f"Put back {', '.join(f.name for f in files)} from {when(s)}? The files there now are kept as .before-{stamp}.")
            for f in files:
                to = ETC / f.name
                if to.exists():
                    to.rename(f"{to}.before-{stamp}")
                shared = f.name in ("accounts.env", "push.env", "push-vapid.pem")  # the ones the fumbull user reads
                os.close(os.open(to, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600))
                shutil.copyfile(f, to)
                if shared:
                    shutil.chown(to, group="fumbull")
                    to.chmod(0o640)
            print("Done. Run the setup scripts again so each service picks its keys up (press Enter to keep a saved key).")
            return
        db, table, units = DBS[what]
        new = d / f"{what}.db"
        if not new.is_file():
            die(f"The backup from {when(s)} has no {what} database.")
        check_db(new)
        if not db.parent.is_dir():
            die(f"{db.parent} doesn't exist. Run that feature's setup script first, then this again.")
        if table:
            print(f"Backup from {when(s)}: {count(what, new)} {table}. On the server now: {count(what, db)} {table}.")
        confirm(f"Replace the {what} database with the backup from {when(s)}? The one there now is kept as {db.name}.before-{stamp}.")
        owner = db.parent.stat()
        # Copied next to the database first, so a full disk can't leave half a file in its place.
        ready = db.with_name(f"{db.name}.restoring")
        ready.unlink(missing_ok=True)
        os.close(os.open(ready, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600))
        shutil.copyfile(new, ready)
        os.chown(ready, owner.st_uid, owner.st_gid)
        systemctl("stop", units)
        try:
            for end in ("", "-wal", "-shm"):  # the three belong together
                old = db.with_name(db.name + end)
                if old.exists():
                    old.rename(db.with_name(f"{db.name}.before-{stamp}{end}"))
            ready.rename(db)
        finally:
            systemctl("start", units)
        print(f"Done. The {what} database is the one from {when(s)}. Once all looks right, delete {db}.before-{stamp}*")
        if what == "accounts":
            print("Anyone who deleted their account after that is back in it. Delete them again with fumbull_accounts.py delete ID.")
    finally:
        shutil.rmtree(d, ignore_errors=True)


def alert(test=False):
    """Emails the address in backup.env through Postmark, with the accounts service's token."""
    env, mail = read_env("backup.env"), read_env("accounts.env")
    to, token = env.get("ALERT_EMAIL"), mail.get("POSTMARK_TOKEN")
    if not to or not token:
        print("No alert email sent: no address or no Postmark token saved")
        return
    if test:
        subject, text = "Fumbull backups are on", "If a nightly backup ever fails, the email about it will look like this one."
    else:
        log = subprocess.run(["journalctl", "-u", "fumbull-backup", "-n", "15", "-o", "cat", "--no-pager"], capture_output=True, text=True).stdout
        subject = "Fumbull's backup failed"
        text = f"Last night's backup didn't finish. Earlier backups are still there.\n\nWhat it said:\n\n{log}\nTry it again on the droplet: sudo fumbull-backup run"
    req = urllib.request.Request("https://api.postmarkapp.com/email", method="POST", data=json.dumps({
        "From": f"Fumbull <{mail.get('MAIL_FROM', 'signin@fumbull.com')}>", "To": to, "Subject": subject, "TextBody": text,
        "MessageStream": mail.get("POSTMARK_STREAM", "outbound")}).encode(),
        headers={"Accept": "application/json", "Content-Type": "application/json", "X-Postmark-Server-Token": token})
    with urllib.request.urlopen(req, timeout=20):
        print("Alert email sent")


def main(argv):
    cmd, args = (argv or [""])[0], argv[1:]
    if os.geteuid() != 0:
        die("Run this with sudo.")
    os.umask(0o077)
    try:
        if cmd == "run":
            # Sundays (and --verify) also download the backup again and compare it.
            run("--verify" in args or time.gmtime().tm_wday == 6)
        elif cmd == "list":
            for s in snapshots():
                print(s["short_id"], when(s), "(server time)")
        elif cmd == "restore" and args:
            restore(*args[:2])
        elif cmd == "fetch" and args:
            fetch(*args[:2])
        elif cmd == "alert":
            alert("--test" in args)
        else:
            sys.exit(__doc__)
    except subprocess.CalledProcessError as e:
        die(f"{' '.join(map(str, e.cmd[:2]))} failed (see above)")
    except (RuntimeError, OSError, sqlite3.Error) as e:
        die(e)


if __name__ == "__main__":
    main(sys.argv[1:])
