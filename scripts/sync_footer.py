"""Copy the footer from build_pages.FOOTER into web/index.html (the app) and every pre-rendered page.

The daily build already writes it into the pages it rebuilds; this catches the app shell, the hand-written
privacy and terms pages, and pages that are written once (like past weekly recaps). Run after editing FOOTER:
    python3 scripts/sync_footer.py
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_pages import FOOTER, WEB  # noqa: E402

BLOCK = re.compile(r'<footer class="foot">.*?</footer>', re.S)


def main():
    n = 0
    for f in [*WEB.rglob("index.html"), WEB / "404.html"]:
        if "embed" in f.parts:
            continue
        s = f.read_text()
        t = BLOCK.sub(lambda m: FOOTER, s, count=1)
        if t != s:
            f.write_text(t)
            n += 1
    print(f"Footer updated on {n} pages")


if __name__ == "__main__":
    main()
