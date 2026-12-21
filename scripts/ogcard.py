"""Share images (og:image) for the pre-rendered pages: 1200x630 PNG cards in the recap card's style.

card(path, kicker, title, sub, tiles, teams=...) writes the PNG only when its bytes change, so the daily
refresh doesn't commit identical images. Cards are drawn with a 48-colour palette (64 with team badges) to stay small
(about 15 KB each). Returns False when Pillow isn't installed (pages then use the site-wide /og.png).
"""
import io
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "scripts" / "fonts" / "Rubik.ttf"
LOGO = ROOT / "web" / "icon-192.png"
INK, CARD, CREAM, MUTE, AMBER = "#0E2F36", "#15414A", "#F4F2EC", "#A9BEC2", "#C9533A"

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:  # pragma: no cover
    Image = None
    print("Pillow not installed: pages keep the site-wide share image.", file=sys.stderr)

_fonts, _logo, _looks, _badges = {}, None, {}, {}


def _font(size, weight):
    k = (size, weight)
    if k not in _fonts:
        f = ImageFont.truetype(str(FONT), size)
        try:
            f.set_variation_by_axes([weight])
        except Exception:
            pass
        _fonts[k] = f
    return _fonts[k]


def badge(im, team, x, y, h, right=False):
    """Paste a team's badge (the same design as .tmb in web/app.css, which also holds the colours) onto im.
    x is the left edge, or the right edge with right=True. Drawn at four times the size, then scaled down so the
    slants are smooth. Returns its width, or 0 for an unknown team."""
    if not _looks:
        css = (ROOT / "web" / "app.css").read_text()
        for tid, body in re.findall(r"\.tmb-([A-Z]{2,3})\{(--c:[^}]*)\}", css):
            _looks[tid] = dict(re.findall(r"--(\w):(#\w+)", body))
    look = _looks.get({"STL": "LA", "SD": "LAC", "OAK": "LV"}.get(team, team))
    if not look:
        return 0
    w = round(h * 2.3)
    if (team, h) not in _badges:
        z = 4
        W, H = w * z, h * z
        b = Image.new("RGB", (W, H), look["c"])
        d = ImageDraw.Draw(b)
        sin, cos = math.sin(math.radians(108)), -math.cos(math.radians(108))
        ln = W * sin + H * cos

        def at(t, yy):  # t: share of the way along the CSS gradient's 108 degree line
            return W / 2 + ((t - 0.5) * ln - (yy - H / 2) * cos) / sin

        for a, e in ((-1, 0.19), (0.765, 0.805), (0.845, 0.885)):
            d.polygon([(at(a, 0), 0), (at(e, 0), 0), (at(e, H), H), (at(a, H), H)], fill=look["d"])
        size = round(H * 0.47)
        d.text((W / 2 - H * 0.05, H / 2 + size * 0.35), team, font=_font(size, 800), fill=look.get("i", "#ffffff"), anchor="ms")
        d.rounded_rectangle([0, 0, W - 1, H - 1], H * 0.24, outline="#7F9599", width=2 * z)
        m = Image.new("L", (W, H), 0)
        ImageDraw.Draw(m).rounded_rectangle([0, 0, W - 1, H - 1], H * 0.24, fill=255)
        _badges[team, h] = (b.resize((w, h), Image.Resampling.LANCZOS), m.resize((w, h), Image.Resampling.LANCZOS))
    b, m = _badges[team, h]
    im.paste(b, (round(x - w if right else x), round(y)), m)
    return w


def card(path, kicker, title, sub="", tiles=(), foot="fumbull.com", teams=()):
    """kicker: small amber line top right; title: big text (wraps to two lines); sub: one muted line;
    tiles: up to three (value, label) pairs; teams: ids of the teams it's about, for their badges
    (beside the title, or large underneath when there are no tiles)."""
    global _logo
    if Image is None:
        return False
    W, H = 1200, 630
    im = Image.new("RGB", (W, H), INK)
    d = ImageDraw.Draw(im)

    def fit(txt, weight, size, maxw, minsize=14):
        while size > minsize and d.textlength(txt, font=_font(size, weight)) > maxw:
            size -= 2
        return _font(size, weight)

    d.rectangle([0, H - 10, W, H], fill=AMBER)
    if _logo is None and LOGO.exists():
        lg = Image.open(LOGO).convert("RGBA").resize((60, 60))
        m = Image.new("L", (60, 60), 0)
        ImageDraw.Draw(m).rounded_rectangle([0, 0, 59, 59], 14, fill=255)
        _logo = (lg, m)
    if _logo:
        im.paste(_logo[0], (60, 44), _logo[1])
    f = _font(38, 800)
    d.text((136, 80), "fumbu", font=f, fill=CREAM, anchor="ls")
    d.text((136 + d.textlength("fumbu", font=f), 80), "ll", font=f, fill=AMBER, anchor="ls")
    d.text((137, 102), "NEVER FUMBLE THE STATS", font=_font(15, 600), fill=MUTE, anchor="ls")
    if kicker:
        d.text((W - 60, 80), kicker.upper(), font=fit(kicker.upper(), 700, 20, 640), fill=AMBER, anchor="rs")

    tiles = [t for t in tiles if t][:3]
    tw = 1080  # room for the title
    if tiles and teams:
        x, h = W - 60, 64 if len(teams) == 1 else 52
        for t in reversed(teams):
            bw = badge(im, t, x, 176 - h // 2, h, right=True)
            x -= bw + 14 if bw else 0
        tw = x - 60 - 14 if x < W - 60 else tw
    words, size = title.split(), 68
    if tw < 1080:  # one line beside the badges when it fits at a good size
        while size > 44 and d.textlength(title, font=_font(size, 800)) > tw:
            size -= 2
        if d.textlength(title, font=_font(size, 800)) > tw:
            size = 60
    while True:
        fh = _font(size, 800)
        lines, cur = [], ""
        for w in words:
            t = (cur + " " + w).strip()
            if d.textlength(t, font=fh) <= tw:
                cur = t
            else:
                lines.append(cur)
                cur = w
        lines.append(cur)
        if len(lines) <= 2 or size <= 36:
            break
        size -= 4
    y = 200 if tiles else 225 if teams else 260
    for ln in lines[:2]:
        d.text((60, y), ln, font=fh, fill=CREAM, anchor="ls")
        y += int(size * 1.15)
    if sub:
        d.text((60, y + 4), sub, font=fit(sub, 500, 26, 1080), fill=MUTE, anchor="ls")

    if tiles:
        gap, ty = 20, 370
        tw = (1080 - gap * (len(tiles) - 1)) / len(tiles)
        for i, (v, l) in enumerate(tiles):
            x = 60 + i * (tw + gap)
            d.rounded_rectangle([x, ty, x + tw, ty + 150], 18, fill=CARD)
            d.text((x + 24, ty + 74), str(v), font=fit(str(v), 800, 56, tw - 48), fill=AMBER if i == 0 else CREAM, anchor="ls")
            d.text((x + 24, ty + 114), l, font=fit(l, 600, 22, tw - 48), fill=MUTE, anchor="ls")
    elif teams:
        x = 60
        for t in teams:
            x += badge(im, t, x, y + 44, 104) + 28
    d.text((60, H - 38), foot, font=_font(24, 800), fill=CREAM, anchor="ls")

    buf = io.BytesIO()
    im.quantize(64 if teams else 48, dither=Image.Dither.NONE).save(buf, "PNG", optimize=True)
    data = buf.getvalue()
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    if not p.exists() or p.read_bytes() != data:
        p.write_bytes(data)
    return True
