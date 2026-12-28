#!/usr/bin/env python3
# Copyright since 2026 Mifos Initiative
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""Mifos brand assets (brands/mifos), in the structured layout:

assets/logos  assets/icons  assets/cards  assets/headers  assets/backgrounds
resources/icon  resources/splash

The logo is the supplied Mifos artwork traced to vectors (mifos-paths.json, see trace.py), so every size is drawn
sharp with cairo. Palette: Mifos blue #1172ba with navy and a teal accent.
"""
import math
import sys
from pathlib import Path

import cairocffi as cairo
import imagequant
from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mlogo  # noqa: E402

HERE = Path(__file__).resolve().parent
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / 'out'

BLUE = (0x11, 0x72, 0xBA)
BLUE_LIGHT = (0x3D, 0x9B, 0xE0)
BLUE_DARK = (0x0D, 0x5C, 0x97)
NAVY = (0x0A, 0x2F, 0x52)
ABYSS = (0x06, 0x1A, 0x2E)
TEAL = (0x2B, 0xB3, 0xA3)
TEAL_LIGHT = (0x8F, 0xE0, 0xD6)
GREY = mlogo.GREY
WHITE = (255, 255, 255)


def font(weight, size):
    return ImageFont.truetype(str(HERE / 'fonts' / f'Figtree-{weight}.ttf'), size)


def rgba(c, a=1.0):
    return (c[0] / 255, c[1] / 255, c[2] / 255, a)


def to_image(surf):
    return mlogo.to_image(surf)


def save_small(im, path):
    q = imagequant.quantize_pil_image(im.convert('RGBA'), dithering_level=1.0, max_colors=256,
                                      min_quality=70, max_quality=95)
    q.save(path, compress_level=9)


def gradient(w, h, stops, angle=135):
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, w, h)
    ctx = cairo.Context(surf)
    a = math.radians(angle)
    cx, cy = w / 2, h / 2
    r = (abs(w * math.cos(a)) + abs(h * math.sin(a))) / 2
    g = cairo.LinearGradient(cx - r * math.cos(a), cy - r * math.sin(a), cx + r * math.cos(a), cy + r * math.sin(a))
    for off, c in stops:
        g.add_color_stop_rgb(off, *rgba(c)[:3])
    ctx.set_source(g)
    ctx.paint()
    return to_image(surf)


def rounded_mask(w, h, r):
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, w, h)
    ctx = cairo.Context(surf)
    ctx.new_sub_path()
    ctx.arc(w - r, r, r, -math.pi / 2, 0)
    ctx.arc(w - r, h - r, r, 0, math.pi / 2)
    ctx.arc(r, h - r, r, math.pi / 2, math.pi)
    ctx.arc(r, r, r, math.pi, 3 * math.pi / 2)
    ctx.close_path()
    ctx.set_source_rgba(1, 1, 1, 1)
    ctx.fill()
    return to_image(surf).split()[3]


def logo_on_dark(height):
    """White wordmark, white disc with the X open (the background shows through)."""
    return mlogo.render(height, mark=WHITE, text=WHITE)


def logo_colour(height):
    return mlogo.render(height)


def mark(height, colour=BLUE, x_colour=None):
    return mlogo.render(height, parts=('mark',), mark=colour, mark_x=x_colour)


def fit(im, max_w, max_h):
    s = min(max_w / im.width, max_h / im.height, 1.0)
    return im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS) if s < 1 else im


# ───────────────────────────────────────────────────────────── logos

def logos():
    d = OUT / 'assets' / 'logos'
    d.mkdir(parents=True, exist_ok=True)
    lk = fit(logo_on_dark(124), 716, 124)
    c = Image.new('RGBA', (720, 128), (0, 0, 0, 0))
    c.alpha_composite(lk, (0, (128 - lk.height) // 2))
    c.save(d / 'logo-horizontal-on-dark.png')
    lk = fit(logo_colour(400), 900, 400)
    c = Image.new('RGBA', (1000, 818), (0, 0, 0, 0))
    c.alpha_composite(lk, ((1000 - lk.width) // 2, (818 - lk.height) // 2))
    c.save(d / 'logo-on-light.png')


# ───────────────────────────────────────────────────────────── icons

def icon_tile(size, mark_ratio):
    bg = gradient(size, size, [(0.0, WHITE), (1.0, (0xE8, 0xF1, 0xFA))], 135)
    m = mark(size * mark_ratio)
    sh = Image.new('RGBA', bg.size, (0, 0, 0, 0))
    shm = mark(size * mark_ratio, colour=NAVY)
    sh.alpha_composite(shm, ((size - m.width) // 2, (size - m.height) // 2 + int(size * 0.014)))
    sh = sh.filter(ImageFilter.GaussianBlur(size * 0.016))
    sh.putalpha(sh.split()[3].point(lambda v: int(v * 0.28)))
    bg.alpha_composite(sh)
    bg.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    return bg


def icons():
    d = OUT / 'assets' / 'icons'
    d.mkdir(parents=True, exist_ok=True)
    icon_tile(768, 0.56).resize((192, 192), Image.LANCZOS).convert('RGB').save(d / 'app-icon.png')
    fav = icon_tile(512, 0.66).resize((64, 64), Image.LANCZOS)
    fav.putalpha(rounded_mask(64, 64, 14))
    fav.save(d / 'favicon.png')

    r = OUT / 'resources' / 'icon'
    r.mkdir(parents=True, exist_ok=True)
    icon_tile(1024, 0.50).convert('RGB').save(r / 'icon-only.png')
    gradient(1024, 1024, [(0.0, WHITE), (1.0, (0xE8, 0xF1, 0xFA))], 135).convert('RGB').save(r / 'icon-background.png')
    fg = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
    m = mark(1024 * 0.40)  # inside the 66 % safe zone of the adaptive icon
    fg.alpha_composite(m, ((1024 - m.width) // 2, (1024 - m.height) // 2))
    fg.save(r / 'icon-foreground.png')


# ───────────────────────────────────────────────────────────── splash

def rings(w, h, cx, cy, radii, alpha, width):
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, w, h)
    ctx = cairo.Context(surf)
    for i, rr in enumerate(radii):
        ctx.new_path()
        ctx.arc(cx, cy, rr, 0, 2 * math.pi)
        ctx.set_source_rgba(1, 1, 1, alpha * (1 - i / (len(radii) + 1)))
        ctx.set_line_width(width)
        ctx.stroke()
    return to_image(surf)


def splashes():
    d = OUT / 'resources' / 'splash'
    d.mkdir(parents=True, exist_ok=True)
    S = 2732
    # Light: white with the full-colour logo (Android crops to the centre).
    bg = gradient(S, S, [(0.0, WHITE), (1.0, (0xEE, 0xF4, 0xFA))], 90)
    lk = logo_colour(260)
    bg.alpha_composite(lk, ((S - lk.width) // 2, (S - lk.height) // 2))
    bg.convert('RGB').save(d / 'splash.png', compress_level=9)
    # Dark: navy with white wordmark and the blue disc.
    bg = gradient(S, S, [(0.0, NAVY), (1.0, ABYSS)], 90)
    bg.alpha_composite(rings(S, S, S / 2, S / 2, [420, 620, 860, 1140], 0.05, 3))
    lk = mlogo.render(260, mark=BLUE_LIGHT, text=WHITE)
    bg.alpha_composite(lk, ((S - lk.width) // 2, (S - lk.height) // 2))
    bg.convert('RGB').save(d / 'splash-dark.png', compress_level=9)


# ───────────────────────────────────────────────────────────── cards

CARD_W, CARD_H, CARD_R = 1756, 1136, 72


def card(variant):
    if variant == 'savings':
        stops = [(0.0, BLUE), (0.45, BLUE_DARK), (1.0, NAVY)]
    else:
        stops = [(0.0, (0x0B, 0x5B, 0x78)), (0.5, (0x08, 0x3A, 0x5C)), (1.0, ABYSS)]
    im = gradient(CARD_W, CARD_H, stops, 125)

    # Watermark: the disc, large and faint, bleeding off the right edge.
    wm = mark(CARD_H * 1.25, colour=WHITE)
    wm.putalpha(wm.split()[3].point(lambda v: int(v * 0.07)))
    im.alpha_composite(wm, (int(CARD_W * 0.56), int(-CARD_H * 0.08)))

    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, CARD_W, CARD_H)
    ctx = cairo.Context(surf)
    # light sweep
    g = cairo.LinearGradient(0, 0, CARD_W, CARD_H)
    g.add_color_stop_rgba(0.0, 1, 1, 1, 0.10)
    g.add_color_stop_rgba(0.35, 1, 1, 1, 0.0)
    g.add_color_stop_rgba(0.55, 1, 1, 1, 0.0)
    g.add_color_stop_rgba(0.62, 1, 1, 1, 0.05)
    g.add_color_stop_rgba(0.70, 1, 1, 1, 0.0)
    ctx.set_source(g)
    ctx.paint()
    # bottom shade
    g = cairo.LinearGradient(0, 0, 0, CARD_H)
    g.add_color_stop_rgba(0.7, 0, 0, 0, 0.0)
    g.add_color_stop_rgba(1.0, 0, 0, 0, 0.22)
    ctx.set_source(g)
    ctx.paint()
    # teal hairline
    y = CARD_H * 0.885
    g = cairo.LinearGradient(0, 0, CARD_W, 0)
    g.add_color_stop_rgba(0.0, *rgba(TEAL_LIGHT, 0.0))
    g.add_color_stop_rgba(0.1, *rgba(TEAL_LIGHT, 0.7))
    g.add_color_stop_rgba(0.6, *rgba(TEAL, 0.4))
    g.add_color_stop_rgba(1.0, *rgba(TEAL, 0.0))
    ctx.set_source(g)
    ctx.set_line_width(3)
    ctx.move_to(CARD_W * 0.06, y)
    ctx.line_to(CARD_W * 0.94, y)
    ctx.stroke()
    # inner border
    r = CARD_R - 6
    x0, y0, x1, y1 = 6, 6, CARD_W - 6, CARD_H - 6
    ctx.new_sub_path()
    ctx.arc(x1 - r, y0 + r, r, -math.pi / 2, 0)
    ctx.arc(x1 - r, y1 - r, r, 0, math.pi / 2)
    ctx.arc(x0 + r, y1 - r, r, math.pi / 2, math.pi)
    ctx.arc(x0 + r, y0 + r, r, math.pi, 3 * math.pi / 2)
    ctx.close_path()
    ctx.set_source_rgba(1, 1, 1, 0.14)
    ctx.set_line_width(3)
    ctx.stroke()
    # contactless
    cx, cy = CARD_W * 0.905, CARD_H * 0.175
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    for rr in (26, 50, 74):
        ctx.new_path()
        ctx.arc(cx - 50, cy, rr, -math.radians(48), math.radians(48))
        ctx.set_source_rgba(1, 1, 1, 0.92)
        ctx.set_line_width(13)
        ctx.stroke()
    im.alpha_composite(to_image(surf))

    lk = logo_on_dark(132)
    im.alpha_composite(lk, (int(CARD_W * 0.056), int(CARD_H * 0.10)))

    if variant == 'savings':
        im.alpha_composite(chip(220, 165), (150, 455))

    d = ImageDraw.Draw(im)
    f = font(700, 34)
    word = 'DÉBITO' if variant == 'savings' else 'CRÉDITO'
    sp = 6
    tw = sum(d.textlength(c, font=f) for c in word) + sp * (len(word) - 1)
    x = CARD_W * 0.94 - tw
    for ch in word:
        d.text((x, CARD_H * 0.915), ch, font=f, fill=TEAL_LIGHT + (230,))
        x += d.textlength(ch, font=f) + sp

    alpha = Image.composite(im.split()[3], Image.new('L', im.size, 0), rounded_mask(CARD_W, CARD_H, CARD_R))
    im.putalpha(alpha)
    return im


def chip(w, h):
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, w, h)
    ctx = cairo.Context(surf)
    r = h * 0.16

    def rr(x, y, ww, hh, rad):
        ctx.new_sub_path()
        ctx.arc(x + ww - rad, y + rad, rad, -math.pi / 2, 0)
        ctx.arc(x + ww - rad, y + hh - rad, rad, 0, math.pi / 2)
        ctx.arc(x + rad, y + hh - rad, rad, math.pi / 2, math.pi)
        ctx.arc(x + rad, y + rad, rad, math.pi, 3 * math.pi / 2)
        ctx.close_path()

    rr(2, 2, w - 4, h - 4, r)
    g = cairo.LinearGradient(0, 0, w, h)
    g.add_color_stop_rgb(0.0, 0.93, 0.95, 0.97)
    g.add_color_stop_rgb(0.45, 0.76, 0.80, 0.85)
    g.add_color_stop_rgb(1.0, 0.56, 0.61, 0.68)
    ctx.set_source(g)
    ctx.fill_preserve()
    ctx.set_source_rgba(0.25, 0.30, 0.38, 0.55)
    ctx.set_line_width(2.5)
    ctx.stroke()
    ctx.set_source_rgba(0.25, 0.30, 0.38, 0.5)
    ctx.set_line_width(3)
    for x in (0.33, 0.67):
        ctx.move_to(w * x, 4); ctx.line_to(w * x, h * 0.30)
        ctx.move_to(w * x, h - 4); ctx.line_to(w * x, h * 0.70)
    ctx.move_to(4, h * 0.5); ctx.line_to(w * 0.30, h * 0.5)
    ctx.move_to(w - 4, h * 0.5); ctx.line_to(w * 0.70, h * 0.5)
    ctx.stroke()
    rr(w * 0.30, h * 0.30, w * 0.40, h * 0.40, h * 0.07)
    ctx.stroke()
    return to_image(surf)


def cards():
    d = OUT / 'assets' / 'cards'
    d.mkdir(parents=True, exist_ok=True)
    save_small(card('savings'), d / 'card-savings.png')
    save_small(card('loan'), d / 'card-loan.png')


# ───────────────────────────────────────────────────────────── headers and backgrounds

HERO_SVG = """<?xml version="1.0" encoding="utf-8"?>
<!-- Mifos: fondo de los encabezados. Azul Mifos a marino, con anillos concéntricos que evocan el disco del logotipo. -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 105.9 44.3">
  <defs>
    <clipPath id="hero"><path d="M0,32c32.8,16.1,71.4,16.4,104.5,0.7l1.4-0.7V0H0Z"/></clipPath>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="0.4">
      <stop offset="0" stop-color="#1172ba"/><stop offset="0.55" stop-color="#0d5c97"/><stop offset="1" stop-color="#0a2f52"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.85" cy="0.1" r="0.6">
      <stop offset="0" stop-color="#3d9be0" stop-opacity="0.45"/><stop offset="1" stop-color="#3d9be0" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <g clip-path="url(#hero)">
    <rect width="105.9" height="44.3" fill="url(#bg)"/>
    <rect width="105.9" height="44.3" fill="url(#glow)"/>
    <g fill="none" stroke="#ffffff" stroke-linecap="round">
      <circle cx="92" cy="8" r="9" stroke-opacity="0.16" stroke-width="0.5"/>
      <circle cx="92" cy="8" r="16" stroke-opacity="0.11" stroke-width="0.45"/>
      <circle cx="92" cy="8" r="24" stroke-opacity="0.07" stroke-width="0.4"/>
      <circle cx="92" cy="8" r="33" stroke-opacity="0.045" stroke-width="0.35"/>
      <path d="M0,38 C26,30 52,30 78,20 S100,4 105.9,2" stroke="#2bb3a3" stroke-opacity="0.35" stroke-width="0.35"/>
    </g>
  </g>
</svg>
"""


def headers():
    d = OUT / 'assets' / 'headers'
    d.mkdir(parents=True, exist_ok=True)
    (d / 'hero-pattern.svg').write_text(HERO_SVG, encoding='utf-8')


def backgrounds():
    d = OUT / 'assets' / 'backgrounds'
    d.mkdir(parents=True, exist_ok=True)
    w, h = 1280, 134
    bg = gradient(w, h, [(0.0, BLUE_DARK), (0.6, NAVY), (1.0, ABYSS)], 0)
    bg.alpha_composite(rings(w, h, w * 0.12, h * 0.5, [40, 70, 104, 142], 0.10, 2))
    ImageDraw.Draw(bg).rectangle((0, 0, w, 4), fill=TEAL + (255,))
    lk = logo_on_dark(58)
    bg.alpha_composite(lk, (w - lk.width - 48, (h - lk.height) // 2 + 2))
    bg.convert('RGB').save(d / 'footer.jpeg', quality=92)

    # Login hero photo (optional slot `backgrounds.login`): community members using a phone.
    photo = Image.open(HERE / 'cover.webp').convert('RGB')
    s = 1600 / photo.width
    photo = photo.resize((1600, round(photo.height * s)), Image.LANCZOS)
    photo.save(d / 'login.jpg', quality=80, progressive=True)


if __name__ == '__main__':
    which = sys.argv[2:] or ['logos', 'icons', 'splashes', 'cards', 'headers', 'backgrounds']
    for name in which:
        globals()[name]()
        print('✓', name)
