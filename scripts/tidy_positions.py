#!/usr/bin/env python3
"""One label for safeties: rewrites "SAF", "FS", and "SS" as "S" in every file under web/data.

  python3 scripts/tidy_positions.py

nflverse spells the position all four ways, sometimes for the same player in different files. Runs in the data workflows
after the build scripts and before build_pages.py, so the app and the pre-rendered pages only ever see "S". Only whole
JSON values change: play-by-play text and object keys stay as they are.
"""
import os
import re

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web", "data")
SAFETY = re.compile(r'(?<=[\[,:])(\s*)"(?:SAF|FS|SS)"(?=\s*[,\]}])')


def main():
    files = 0
    for folder, _, names in os.walk(DATA):
        for name in names:
            if not name.endswith(".json") or name.startswith("."):
                continue
            path = os.path.join(folder, name)
            with open(path, encoding="utf-8", newline="") as fh:
                old = fh.read()
            new = SAFETY.sub(r'\1"S"', old)
            if new != old:
                with open(path + ".tmp", "w", encoding="utf-8", newline="") as fh:
                    fh.write(new)
                os.replace(path + ".tmp", path)
                files += 1
    print(f"positions: safeties now read S in {files} files")


if __name__ == "__main__":
    main()
