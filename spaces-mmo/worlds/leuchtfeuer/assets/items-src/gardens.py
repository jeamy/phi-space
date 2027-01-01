"""Icons for the vegetable garden and the cottage garden of 2027, two shrubs and three ferns. python3 gardens.py <out dir>; needs Pillow."""
import math
import os
import re
import sys

src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "fields.py")).read()
N = {"__file__": os.path.abspath(__file__), "__name__": "icons"}
exec(src[:re.search(r"^def cob\(", src, re.M).start()], N)
rgb, shade, new, disc, rect, outline, line, oval, blade, poly, seeds = (N[k] for k in ("rgb", "shade", "new", "disc", "rect", "outline", "line", "oval", "blade", "poly", "seeds"))
GREEN, GREEND, GREENL, WHITE = rgb("#4f9a48"), rgb("#2f6a34"), rgb("#86c86a"), (255, 255, 255, 255)


def onion(small=False):
    img = new(); px = img.load(); c = rgb("#d89a44")
    for (x, y, r) in (((10, 21, 5), (22, 22, 5), (16, 14, 5)) if small else ((16, 19, 10),)):
        oval(px, x, y, r, r * 0.92, c)
        for k in (-0.55, 0, 0.55): line(px, x + k * r * 0.4, y - r * 0.8, x + k * r, y, shade(c, 0.78)); line(px, x + k * r, y, x + k * r * 0.4, y + r * 0.8, shade(c, 0.78))
        line(px, x, y - r, x + 1, y - r - (3 if small else 6), rgb("#b8803a"), 2 if small else 3)
        for k in (-2, 0, 2): line(px, x + k * 0.5, y + r * 0.9, x + k, y + r + 2, rgb("#e8dcc0"))
    return outline(img)


def lavender():
    img = new(); px = img.load(); c = rgb("#8f78d8")
    for i, x in enumerate((5, 9, 13, 16, 19, 23, 27)):
        top = 4 + abs(x - 16) * 0.45; line(px, 16 + (x - 16) * 0.2, 29, x, top + 9, rgb("#7f9a78"))
        for k in range(5): oval(px, x + (0.7 if k % 2 else -0.7), top + k * 2, 1.9, 1.5, shade(c, 1.15 if (i + k) % 2 else 0.9), False)
    rect(px, 12, 22, 20, 24, rgb("#e8d8b0")); line(px, 20, 24, 23, 28, rgb("#e8d8b0"))
    return outline(img)


def peony():
    img = new(); px = img.load(); c = rgb("#e86a9a")
    line(px, 16, 18, 16, 30, GREEND, 2); blade(px, 15, 27, 5, 20, GREEND, 3); blade(px, 17, 27, 27, 20, GREEN, 3); blade(px, 16, 29, 9, 29, GREEN, 2)
    for i in range(9): a = i * 0.7; oval(px, 16 + math.cos(a) * 7, 12 + math.sin(a) * 6, 4.2, 3.8, shade(c, 0.85 + (i % 3) * 0.14))
    for i in range(6): a = i * 1.05 + 0.4; oval(px, 16 + math.cos(a) * 3.4, 11.5 + math.sin(a) * 3, 3, 2.7, shade(c, 1.1 + (i % 2) * 0.16))
    disc(px, 16, 11.5, 1.8, rgb("#f8d070"), light=False)
    return outline(img)


def root():
    img = new(); px = img.load(); c = rgb("#9a6a48")
    for (x0, y0, x1, y1, w) in ((15, 14, 8, 28, 5), (16, 14, 17, 29, 5), (18, 14, 26, 25, 4), (11, 21, 5, 23, 3)): line(px, x0, y0, x1, y1, c, w)
    oval(px, 16, 13, 6, 4.4, shade(c, 1.15))
    for x in (12, 16, 20): oval(px, x, 8, 1.9, 3.4, rgb("#d8546a"))
    return outline(img)


def daisy():
    img = new(); px = img.load()
    for (x, y, r) in ((11, 10, 6.5), (23, 15, 5)):
        line(px, x, y, 16 + (x - 16) * 0.2, 30, GREEN, 2)
        for i in range(12): a = i * math.pi / 6; line(px, x + math.cos(a) * 2, y + math.sin(a) * 2, x + math.cos(a) * r, y + math.sin(a) * r, WHITE if i % 2 else rgb("#e8ecee"), 2)
        disc(px, x, y, r * 0.38, rgb("#f4c020"))
    blade(px, 15, 29, 7, 24, GREEND); blade(px, 17, 29, 25, 25, GREEND)
    return outline(img)


def cutting(big):
    img = new(); px = img.load(); line(px, 16, 27, 16, 8, rgb("#8a6a44"), 2)
    for (x, y, r) in (((8, 13, 6), (24, 13, 6), (16, 7, 5)) if big else ((9, 15, 4), (23, 13, 4), (10, 8, 3.6), (21, 6, 3.6))): line(px, 16, y + 3, x, y, GREEND); oval(px, x, y, r, r * 0.72, GREEN); line(px, x - r * 0.6, y, x + r * 0.6, y, GREENL)
    for k in (-5, -2, 2, 5): line(px, 16, 25, 16 + k, 30, rgb("#d8c8a0"))
    return outline(img)


def lilac():
    img = new(); px = img.load(); c = rgb("#b088d8")
    line(px, 16, 22, 16, 30, rgb("#6a4a30"), 2)
    for s in (-1, 1): poly(px, [(16, 25), (16 + s * 6, 19), (16 + s * 13, 23), (16 + s * 7, 28)], GREEN if s > 0 else GREEND)
    for i in range(46):
        t = i / 46; y = 3 + t * 20; w = 1.5 + math.sin(t * 2.5) * 6.5; x = 16 + math.sin(i * 2.4) * w
        disc(px, x, y, 1.7, shade(c, 0.82 + (i % 4) * 0.13), light=False)
        if i % 5 == 0: px[min(31, round(x)), round(y)] = WHITE
    return outline(img)


def hydrangea():
    img = new(); px = img.load(); c = rgb("#6a9ae8")
    line(px, 16, 21, 16, 30, GREEND, 2)
    for s in (-1, 1): oval(px, 16 + s * 9, 24, 6, 3.6, GREEN if s > 0 else GREEND); line(px, 16 + s * 4, 25, 16 + s * 13, 24, GREENL)
    for i in range(30):
        a = i * 2.4; r = math.sqrt(i / 30) * 9.2; x, y = 16 + math.cos(a) * r, 12 + math.sin(a) * r * 0.9; k = shade(c, 0.85 + (i % 4) * 0.13) if i % 6 else rgb("#b0a0f0")
        for q in range(4): disc(px, x + math.cos(q * 1.57 + i) * 1.3, y + math.sin(q * 1.57 + i) * 1.3, 1, k, light=False)
        if 0 <= x < 32 and 0 <= y < 32: px[int(x), int(y)] = rgb("#e8f0ff")
    return outline(img)


def sachet():
    img = new(); px = img.load(); c = rgb("#ece2cc"); v = rgb("#8f78d8")
    for (x, h) in ((11, 3), (14, 1), (17, 2), (20, 4)):
        line(px, x, h, 16, 12, rgb("#7f9a78")); [disc(px, x, h + k * 2, 1.3, shade(v, 0.95 + k * 0.1), light=False) for k in range(3)]
    for y in range(12, 30): w = 9.5 - abs(y - 23) * 0.34 - (2 if y < 15 else 0); rect(px, round(16 - w), y, round(16 + w), y, shade(c, 1.05 if y < 20 else 0.92))
    rect(px, 9, 13, 23, 14, v); line(px, 22, 14, 26, 18, v)
    for (x, y) in ((12, 20), (19, 22), (14, 26), (21, 27)): disc(px, x, y, 1, v, light=False)
    return outline(img)


def fern(c, lace, curl):
    img = new(); px = img.load(); c = rgb(c)
    for (bx, by, x2, y2, k) in ((16, 30, 3, 13, 0), (16, 30, 29, 13, 1), (16, 30, 10, 4, 2), (16, 30, 23, 4, 3)):
        for i in range(13):
            t = i / 12; x = bx + (x2 - bx) * t + math.sin(t * 3) * (1.2 if k % 2 else -1.2); y = by + (y2 - by) * t; d = math.atan2(y2 - by, x2 - bx); w = (1.05 - t) * (5.5 if not lace else 6.2) * min(1, t * 4)
            for s in (-1, 1): line(px, x, y, x + math.cos(d + s * 1.2) * w, y + math.sin(d + s * 1.2) * w, shade(c, 1.15 if (i + k) % 2 else 0.86), 1 if lace else 2)
            px[min(31, max(0, round(x))), min(31, max(0, round(y)))] = shade(c, 0.6)
    if curl:
        for i in range(14): a = i * 0.5; disc(px, 16.5 + math.cos(a) * (3 - i * 0.18), 15 + math.sin(a) * (3 - i * 0.18), 0.9, rgb("#a8b860"), light=False)
        line(px, 19, 16, 17, 29, rgb("#98a850"), 2)
    return outline(img)


def tongue():
    img = new(); px = img.load(); c = rgb("#3f9a44")
    oval(px, 16, 28, 13, 4, rgb("#8a8577"))
    for (x1, y1, w, k) in ((4, 12, 3.2, 0.85), (28, 12, 3.2, 0.95), (10, 4, 3.6, 1.05), (22, 3, 3.6, 1.15)):
        for i in range(25): t = i / 24; x = 16 + (x1 - 16) * (t ** 1.25); y = 27 + (y1 - 27) * t; disc(px, x, y, w * math.sin(0.35 + t * 2.5), shade(c, k), light=False)
        line(px, 16, 27, 16 + (x1 - 16) * 0.86, 27 + (y1 - 27) * 0.9, shade(c, 1.5))
    return outline(img)


out = sys.argv[1]
for key, img in {"steckzwiebel": onion(True), "zwiebel": onion(), "samen-lavendel": seeds("#8a78c0"), "lavendel": lavender(), "samen-pfingstrose": root(), "pfingstrose": peony(), "samen-margerite": seeds("#d8d0b0"), "margerite": daisy(), "fliedersteckling": cutting(False),
                 "flieder": lilac(), "hortensiensteckling": cutting(True), "hortensie": hydrangea(), "lavendelsaeckchen": sachet(), "wurmfarn": fern("#3f8a38", False, True), "frauenfarn": fern("#84c05c", True, False), "hirschzunge": tongue()}.items(): img.save(f"{out}/{key}.png")
