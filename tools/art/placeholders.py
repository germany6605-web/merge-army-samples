#!/usr/bin/env python3
"""Placeholder store/loading art composed from the unit sprites in public/units.

Run:  python3 tools/art/placeholders.py                       # writes public/art/*
      python3 tools/art/placeholders.py --fit IN OUT WxH [--title]  # cover-crop + resize (+ logo)

These images are temporary. `npm run art:fibo` (tools/fibo) replaces them with
FIBO-generated key art once an API key is configured.
"""
import math
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
UNITS = ROOT / "public" / "units"
OUT = ROOT / "public" / "art"
FONT = ROOT / "node_modules/@fontsource/russo-one/files/russo-one-cyrillic-400-normal.woff"
FONT_LATIN = ROOT / "node_modules/@fontsource/russo-one/files/russo-one-latin-400-normal.woff"


def font(size, latin=False):
    try:
        return ImageFont.truetype(str(FONT_LATIN if latin else FONT), size)
    except OSError:
        return ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", size)


def unit(tier):
    return Image.open(UNITS / f"unit_{tier:02d}.webp").convert("RGBA")


def gradient(w, h, top, bottom):
    img = Image.new("RGB", (w, h), top)
    d = ImageDraw.Draw(img)
    for y in range(h):
        k = y / max(1, h - 1)
        c = tuple(int(top[i] + (bottom[i] - top[i]) * k) for i in range(3))
        d.line([(0, y), (w, y)], fill=c)
    return img


def rays(img, cx, cy, color, n=18, alpha=60):
    w, h = img.size
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    r = math.hypot(w, h)
    for i in range(n):
        a0 = (i / n) * math.tau
        a1 = a0 + math.tau / n / 2
        d.polygon([(cx, cy), (cx + math.cos(a0) * r, cy + math.sin(a0) * r), (cx + math.cos(a1) * r, cy + math.sin(a1) * r)], fill=color + (alpha,))
    img.alpha_composite(layer.filter(ImageFilter.GaussianBlur(3)))


def bridge(img, horizon, road_w_bottom):
    """Perspective bridge deck with lane dashes, rails and sea."""
    w, h = img.size
    d = ImageDraw.Draw(img)
    # sea
    sea = gradient(w, h - horizon, (14, 84, 150), (8, 52, 110)).convert("RGBA")
    img.alpha_composite(sea, (0, horizon))
    cx = w / 2
    top_w = road_w_bottom * 0.08
    d.polygon([(cx - top_w, horizon), (cx + top_w, horizon), (cx + road_w_bottom, h), (cx - road_w_bottom, h)], fill=(168, 174, 184, 255))
    for side in (-1, 1):
        d.line([(cx + side * top_w, horizon), (cx + side * road_w_bottom, h)], fill=(240, 240, 240, 255), width=max(2, w // 160))
        d.line([(cx + side * top_w * 1.2, horizon - 4), (cx + side * road_w_bottom * 1.08, h - h * 0.12)], fill=(60, 111, 158, 255), width=max(2, w // 120))
    for k in range(14):
        t0 = (k / 14) ** 2
        t1 = ((k + 0.45) / 14) ** 2
        for lane in (-0.5, 0.5):
            x0 = cx + lane * (top_w + (road_w_bottom - top_w) * t0)
            x1 = cx + lane * (top_w + (road_w_bottom - top_w) * t1)
            y0 = horizon + (h - horizon) * t0
            y1 = horizon + (h - horizon) * t1
            d.line([(x0, y0), (x1, y1)], fill=(255, 255, 255, 230), width=max(2, int(w / 220 * (0.4 + t1))))


def gate(img, x, y, w, h, text, color):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle([x, y, x + w, y + h], radius=int(h * 0.12), fill=color + (150,), outline=color + (255,), width=max(3, int(h * 0.07)))
    f = font(int(h * 0.62), latin=True)
    tw = d.textlength(text, font=f)
    d.text((x + (w - tw) / 2, y + h * 0.14), text, font=f, fill=(255, 255, 255, 255), stroke_width=max(2, int(h * 0.06)), stroke_fill=(11, 26, 51, 255))
    img.alpha_composite(layer)


def paste_unit(img, tier, cx, bottom, height, shadow=True):
    u = unit(tier)
    k = height / u.height
    u = u.resize((int(u.width * k), int(u.height * k)), Image.LANCZOS)
    x = int(cx - u.width / 2)
    y = int(bottom - u.height)
    if shadow:
        sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).ellipse([cx - u.width * 0.38, bottom - height * 0.05, cx + u.width * 0.38, bottom + height * 0.05], fill=(0, 0, 0, 110))
        img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(max(2, height // 40))))
    img.alpha_composite(u, (x, y))


def title(img, cy, size, sub=True):
    w, _ = img.size
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    f = font(size)
    text = "БРАВЫЙ ОТРЯД"
    tw = d.textlength(text, font=f)
    while tw > w * 0.92:
        size = int(size * 0.92)
        f = font(size)
        tw = d.textlength(text, font=f)
    d.text(((w - tw) / 2, cy), text, font=f, fill=(255, 214, 90, 255), stroke_width=max(3, size // 9), stroke_fill=(26, 34, 58, 255))
    if sub:
        f2 = font(int(size * 0.38))
        s = "ШТУРМ МОСТА"
        sw = d.textlength(s, font=f2)
        d.text(((w - sw) / 2, cy + size * 1.12), s, font=f2, fill=(220, 238, 255, 255), stroke_width=max(2, size // 20), stroke_fill=(16, 26, 46, 255))
    glow = layer.filter(ImageFilter.GaussianBlur(size // 10))
    img.alpha_composite(glow)
    img.alpha_composite(layer)


def scene(w, h, with_title):
    random.seed(7)
    img = gradient(w, h, (47, 127, 220), (191, 227, 255)).convert("RGBA")
    horizon = int(h * (0.42 if h > w else 0.48))
    rays(img, w / 2, horizon, (255, 236, 170), alpha=45)
    bridge(img, horizon, w * (0.62 if h > w else 0.42))
    s = min(w, h)
    gate(img, int(w * 0.18), int(horizon + (h - horizon) * 0.08), int(s * 0.26), int(s * 0.12), "+10", (46, 166, 255))
    gate(img, int(w * 0.56), int(horizon + (h - horizon) * 0.08), int(s * 0.26), int(s * 0.12), "×2", (138, 92, 255))
    base = h * 0.98
    big = h * (0.42 if h > w else 0.55)
    paste_unit(img, 8, w * 0.24, base - big * 0.1, big * 0.72)
    paste_unit(img, 7, w * 0.78, base - big * 0.08, big * 0.74)
    paste_unit(img, 10, w * 0.5, base, big)
    if with_title:
        title(img, int(h * (0.08 if h > w else 0.06)), int(s * (0.13 if h > w else 0.12)))
    return img


def icon(size):
    img = gradient(size, size, (255, 170, 40), (240, 90, 30)).convert("RGBA")
    rays(img, size / 2, size * 0.45, (255, 240, 170), n=16, alpha=70)
    paste_unit(img, 10, size * 0.5, size * 0.97, size * 0.9)
    gate(img, int(size * 0.6), int(size * 0.06), int(size * 0.34), int(size * 0.17), "×10", (46, 166, 255))
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * 0.18), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def fit(src, dst, w, h, with_title=False):
    """Cover-crop + resize a generated image; optionally draw the game logo (Cyrillic) on top."""
    im = Image.open(src).convert("RGB")
    k = max(w / im.width, h / im.height)
    im = im.resize((math.ceil(im.width * k), math.ceil(im.height * k)), Image.LANCZOS)
    x = (im.width - w) // 2
    y = (im.height - h) // 2
    im = im.crop((x, y, x + w, y + h)).convert("RGBA")
    if with_title:
        s = min(w, h)
        title(im, int(h * (0.06 if h > w else 0.05)), int(s * (0.13 if h > w else 0.12)), sub=h >= 400)
    out = im if dst.lower().endswith(".png") else im.convert("RGB")
    out.save(dst, quality=90)


def main():
    if len(sys.argv) >= 5 and sys.argv[1] == "--fit":
        w, h = (int(v) for v in sys.argv[4].lower().split("x"))
        fit(sys.argv[2], sys.argv[3], w, h, "--title" in sys.argv[5:])
        return
    OUT.mkdir(parents=True, exist_ok=True)
    big = icon(1024)
    for s in (576, 512, 278, 190):
        big.resize((s, s), Image.LANCZOS).save(OUT / f"icon_{s}.png")
    scene(1080, 1920, True).convert("RGB").save(OUT / "splash.jpg", quality=86)
    wide = scene(1920, 1080, True).convert("RGB")
    wide.save(OUT / "cover_1920x1080.jpg", quality=88)
    wide.resize((1120, 630), Image.LANCZOS).save(OUT / "cover_1120x630.jpg", quality=88)
    snip = scene(1074, 480, False).convert("RGB")
    snip.resize((537, 240), Image.LANCZOS).save(OUT / "snippet_537x240.jpg", quality=88)
    print("placeholder art written to", OUT)


if __name__ == "__main__":
    main()
