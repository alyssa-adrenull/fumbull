#!/usr/bin/env python3
"""Check that every inline <script> in web/ is allowed by the Content-Security-Policy in
deploy/Caddyfile.fumbull, so a change to a page's inline script can't silently break the site.

Inline scripts must be listed by their sha256 hash in script-src. JSON-LD blocks
(type="application/ld+json") are data, not code, so they don't need a hash.
Exits 1 and prints the hash to add when something is missing.

style-src has no 'unsafe-inline', so pages and page scripts can't use inline style attributes
or <style> blocks. Scripts write data-s="..." instead (app.js and embed.js apply it).
A line that only shows code for people to copy (not live markup) can opt out with "csp-ok".
"""
import base64
import hashlib
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
caddy = open(os.path.join(ROOT, "deploy", "Caddyfile.fumbull")).read()
m = re.search(r"script-src ([^;]*);", caddy)
if not m:
    sys.exit("No script-src in deploy/Caddyfile.fumbull")
allowed = set(re.findall(r"'sha256-([A-Za-z0-9+/=]+)'", m.group(1)))

INLINE = re.compile(r"<script(?![^>]*\bsrc=)([^>]*)>(.*?)</script>", re.S | re.I)
HANDLER = re.compile(r"<[^>]+\son[a-z]+\s*=", re.I)
STYLE = re.compile(r"""\sstyle=["']|<style[\s>]""", re.I)
missing, handlers, styles, pages = {}, [], [], 0
for d, _, files in os.walk(os.path.join(ROOT, "web")):
    if os.sep + "data" in d or os.path.join("web", "min") in d:  # web/min/ = minified copies of the checked sources
        continue
    for f in files:
        if f.endswith(".js"):
            p = os.path.join(d, f)
            for n, line in enumerate(open(p, encoding="utf-8"), 1):
                if STYLE.search(line) and "csp-ok" not in line:
                    styles.append(f"{os.path.relpath(p, ROOT)}:{n}")
            continue
        if not f.endswith(".html"):
            continue
        p = os.path.join(d, f)
        html = open(p, encoding="utf-8").read()
        pages += 1
        for attrs, body in INLINE.findall(html):
            if "ld+json" in attrs:
                continue
            h = base64.b64encode(hashlib.sha256(body.encode()).digest()).decode()
            if h not in allowed:
                missing.setdefault(h, os.path.relpath(p, ROOT))
        if STYLE.search(re.sub(r"<script[^>]*type=\"application/ld\+json\".*?</script>", "", html, flags=re.S)):
            styles.append(os.path.relpath(p, ROOT))
        if HANDLER.search(html):
            handlers.append(os.path.relpath(p, ROOT))

ok = True
for h, p in missing.items():
    ok = False
    print(f"Inline script in {p} isn't allowed by the CSP. Add 'sha256-{h}' to script-src in deploy/Caddyfile.fumbull (and on the droplet).")
for p in handlers[:10]:
    ok = False
    print(f"{p} has an inline event handler (onclick= and so on), which the CSP blocks. Use addEventListener instead.")
for p in styles[:10]:
    ok = False
    print(f"{p} has an inline style attribute or <style> block, which the CSP blocks. Write data-s=\"...\" instead, or use a class.")
print(f"Checked {pages} pages: {'all inline scripts allowed' if ok else 'problems above'}.")
sys.exit(0 if ok else 1)
