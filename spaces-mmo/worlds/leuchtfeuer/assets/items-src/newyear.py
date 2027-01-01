"""Icons of the plants, mushrooms and animals wished for on New Year's Eve 2026 (docs/naturliste-2026-12-31.en.md). python3 newyear.py <out dir>;
needs Pillow (uses garden.py's tools)."""
import math
import os
import re
import sys

src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "garden.py")).read()
G = {}
exec(src[:re.search(r"^def flower\(", src, re.M).start()], G)
rgb, shade, new, disc, rect, _line, outline, seeds = (G[k] for k in ("rgb", "shade", "new", "disc", "rect", "line", "outline", "seeds"))
GREEN, GREEND, GREENL = rgb("#4f9a48"), rgb("#2f6a34"), rgb("#86c86a")
EYE, WHITE = (17, 17, 17, 255), (255, 255, 255, 255)


def line(px, x0, y0, x1, y1, col, width=1): _line(px, round(x0), round(y0), round(x1), round(y1), col, width)


def oval(px, cx, cy, rx, ry, col, light=True):
    for x in range(32):
        for y in range(32):
            dx, dy = (x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry
            if dx * dx + dy * dy <= 1: px[x, y] = shade(col, 1.18 if dy < -0.45 and dx < 0.2 else 0.78 if dy > 0.45 else 1) if light else col


def blade(px, x0, y0, x1, y1, col, width=2): line(px, x0, y0, x1, y1, col, width); line(px, x0, y0, (x0 + x1) / 2, (y0 + y1) / 2, shade(col, 0.8), width)


def bulb(tint):
    img = new(); px = img.load(); c = rgb(tint)
    oval(px, 16, 19, 8, 8.5, c); line(px, 16, 12, 16, 6, GREENL, 3); line(px, 16, 8, 18, 4, GREEN, 2)
    for x in (12, 16, 20): line(px, x, 13, 16 + (x - 16) * 1.5, 24, shade(c, 0.72))
    for x in (13, 16, 19): line(px, x, 27, x - 1, 30, rgb("#d8c8a0"))
    return outline(img)


def tulip():
    img = new(); px = img.load()
    for (x, h, c) in ((9, 11, "#e0503a"), (23, 12, "#e0503a"), (16, 6, "#d8402f")):
        line(px, x, h + 5, 16, 29, GREEN, 2); r = rgb(c)
        oval(px, x, h + 2, 4.3, 5, r)
        for d in (-3, 0, 3): line(px, x + d, h - 3, x + d, h, shade(r, 1.2 if d else 0.85), 2)
    blade(px, 15, 29, 6, 19, GREEND); blade(px, 17, 29, 26, 20, GREEND)
    return outline(img)


def daffodil():
    img = new(); px = img.load()
    line(px, 16, 14, 16, 30, GREEN, 2); blade(px, 15, 30, 8, 16, GREEND); blade(px, 17, 30, 24, 17, GREEND)
    for i in range(6): a = i * math.pi / 3 + 0.3; oval(px, 16 + math.cos(a) * 6, 10 + math.sin(a) * 6, 3.6, 3.6, rgb("#f8e26a"))
    disc(px, 16, 10, 4, rgb("#f0a020")); disc(px, 16, 10, 2.2, rgb("#b86a10"), light=False)
    return outline(img)


def crocus():
    img = new(); px = img.load()
    for (x, h) in ((9, 13), (23, 14), (16, 8)):
        line(px, x, h + 7, x, 29, rgb("#d8d0e8"), 2); c = rgb("#8a5ac8")
        oval(px, x, h + 4, 4, 6, c); line(px, x - 3, h - 1, x - 1, h + 5, shade(c, 1.3), 2); line(px, x + 3, h - 1, x + 1, h + 5, shade(c, 0.8), 2); line(px, x, h - 2, x, h + 3, rgb("#f0a020"))
    for (a, b) in ((4, 20), (28, 20), (13, 18), (20, 19)): line(px, 16, 30, a, b, GREEND)
    return outline(img)


def pasque():
    img = new(); px = img.load(); c = rgb("#7a4ab0")
    line(px, 18, 15, 15, 30, rgb("#a8b89a"), 2)
    for i in range(6): line(px, 15, 23, 15 + math.cos(i * 1.05) * 8, 23 + math.sin(i * 1.05) * 3.5, rgb("#8aa878"))
    for i in range(5): a = math.pi * (0.95 + i * 0.27); oval(px, 17 + math.cos(a) * 6, 13 + math.sin(a) * 6, 3.4, 5, shade(c, 0.9 + (i % 2) * 0.2))
    disc(px, 17, 11, 3, rgb("#f4c830")); px[17, 11] = c
    return outline(img)


def arum():
    img = new(); px = img.load()
    line(px, 16, 20, 16, 30, GREEN, 3)
    oval(px, 16, 13, 6.5, 11, rgb("#cfe0a0")); oval(px, 17, 14, 4, 8.5, rgb("#a8c070"), False)
    line(px, 17, 8, 17, 20, rgb("#6a3a58"), 3)
    for s in (-1, 1): blade(px, 16, 29, 16 + s * 11, 21, GREEND, 3); px[16 + s * 7, 25] = EYE
    return outline(img)


def ramsons():
    img = new(); px = img.load()
    for (x, y) in ((6, 12), (26, 12), (10, 8)): 
        for w in range(-2, 3): line(px, 16 + w * 0.4, 30, x + w, y + abs(w) * 2, GREEN if w < 1 else GREEND)
    line(px, 17, 29, 20, 9, GREENL)
    for (x, y) in ((20, 6), (17, 8), (23, 8), (18, 11), (22, 11)): disc(px, x, y, 2, WHITE, light=False); px[x, y] = rgb("#c8d8a0")
    return outline(img)


def cress():
    img = new(); px = img.load()
    for (x, y) in ((8, 20), (24, 20), (11, 12), (21, 12), (16, 7)): line(px, 16, 30, x, y, GREENL)
    for (x, y, r) in ((8, 20, 3.6), (24, 20, 3.6), (11, 12, 3.9), (21, 12, 3.9), (16, 7, 4.2), (16, 18, 3.4)): oval(px, x, y, r, r * 0.9, GREEN)
    for x in range(3, 29, 4): px[x, 30] = px[x + 1, 30] = rgb("#7ab8d8")
    return outline(img)


def mushroom(cap, stem, spots=None, ring=False, volva=False, wide=10, gills=None, funnel=False, fat=3.2):
    img = new(); px = img.load(); c, s = rgb(cap), rgb(stem)
    oval(px, 16, 23, fat, 7, s)
    if funnel:
        for i in range(9): line(px, 16 - 2 - i, 20 - i, 16 + 2 + i, 20 - i, shade(c, 0.8 + 0.05 * (i % 3)))
        for x in range(-9, 10, 3): line(px, 16 + x * 0.3, 21, 16 + x, 12, shade(c, 0.7))
        oval(px, 16, 11, 11, 3.6, c)
    else:
        for y in range(4, 16):
            half = wide * math.sqrt(max(0, 1 - ((15.5 - y) / 11.5) ** 2))
            for x in range(round(16 - half), round(16 + half) + 1):
                if 0 <= x < 32: px[x, y] = shade(c, 1.2 if y < 8 and x < 17 else 0.8 if y > 13 else 1)
        line(px, 16 - wide + 1, 16, 16 + wide - 1, 16, rgb(gills or "#f4ecd8"), 2)
    for (x, y) in (spots or ()): disc(px, x, y, 1.5, WHITE, light=False)
    if ring: line(px, 12, 20, 20, 20, rgb("#f8f4e8"), 2)
    if volva: oval(px, 16, 28, 5.5, 3, rgb("#f0ecdc"))
    for (x, y) in ((6, 30), (10, 29), (23, 30), (26, 29)): line(px, x, y, x + 1, y - 3, GREEN)
    return outline(img)


def pan():
    img = new(); px = img.load()
    line(px, 24, 20, 31, 13, rgb("#6a4a30"), 3); oval(px, 14, 21, 13, 7, rgb("#3a3a40")); oval(px, 14, 20, 11, 5.2, rgb("#5a4028"), False)
    for (x, y, c) in ((8, 19, "#f0a82a"), (13, 17, "#f0ebe0"), (19, 19, "#a8703a"), (11, 22, "#a8703a"), (17, 22, "#f0a82a"), (14, 20, "#5aa04a")): disc(px, x, y, 2.3, rgb(c))
    for (x, y) in ((9, 10), (15, 8)): line(px, x, y, x + 1, y - 4, rgb("#d8dce0"))
    return outline(img)


def stag():
    img = new(); px = img.load(); c = rgb("#96602e")
    for s in (-1, 1):
        line(px, 21, 9, 21 + s * 5, 2, rgb("#d8c090"), 2); line(px, 21 + s * 3, 5, 21 + s * 7, 5, rgb("#d8c090")); line(px, 21 + s * 2, 7, 21 + s * 5, 8, rgb("#d8c090"))
    oval(px, 12, 19, 9, 5, c); line(px, 19, 18, 22, 11, c, 5); oval(px, 23, 11, 4.5, 3, c); rect(px, 27, 11, 28, 12, EYE); px[23, 10] = EYE
    for x in (5, 9, 16, 19): line(px, x, 22, x, 30, shade(c, 0.7), 2)
    disc(px, 3, 17, 2, rgb("#f0e4cc"), light=False)
    return outline(img)


def boar():
    img = new(); px = img.load(); c = rgb("#4e4038")
    oval(px, 13, 17, 11, 7.5, c); oval(px, 23, 19, 6, 5, shade(c, 1.1)); line(px, 27, 20, 30, 21, rgb("#8a6a60"), 4)
    for x in range(4, 22, 2): line(px, x, 11, x - 1, 7, rgb("#2e2622"))
    line(px, 27, 23, 29, 19, WHITE); px[24, 17] = px[25, 17] = EYE; line(px, 20, 14, 18, 10, shade(c, 0.8), 3)
    for x in (6, 10, 17, 21): line(px, x, 23, x, 29, rgb("#2e2622"), 2)
    return outline(img)


def squirrel():
    img = new(); px = img.load(); c = rgb("#b0562a")
    for i in range(15): a = math.pi * (0.45 + i * 0.085); oval(px, 11 + math.cos(a) * 6, 15 + math.sin(a) * -9, 4, 4, shade(c, 0.9 + (i % 3) * 0.08))
    oval(px, 18, 21, 5.5, 7, c); oval(px, 20, 22, 3, 5, rgb("#f4ead8")); oval(px, 20, 11, 4.6, 4.2, c)
    line(px, 18, 7, 17, 3, c, 2); line(px, 22, 7, 22, 3, c, 2); px[22, 10] = px[22, 11] = EYE; px[25, 12] = EYE
    oval(px, 25, 19, 2.3, 2.8, rgb("#8a6a34")); line(px, 21, 18, 24, 19, c, 2); rect(px, 16, 28, 23, 29, shade(c, 0.8))
    return outline(img)


def glow():
    img = new(); px = img.load()
    for (x, y, r) in ((9, 11, 6.5), (23, 9, 5), (18, 22, 7.5), (6, 25, 3.8)):
        for i in range(32):
            for k in range(32):
                d = math.hypot(i - x, k - y)
                if d < r and (px[i, k][3] < 255 * (1 - d / r)): px[i, k] = (190, 255, 90, int(255 * (1 - d / r) ** 1.1))
        disc(px, x, y, 1.6, rgb("#f4ffc0"), light=False); px[x, y - 2] = px[x - 1, y - 2] = rgb("#4a3a20")
    return img


def falter(tint, edge, spot, pointed):
    img = new(); px = img.load(); c = rgb(tint)
    for s in (-1, 1):
        oval(px, 16 + s * 7, 11, 6.8, 6.5, c); oval(px, 16 + s * 6, 21, 5.4, 5.2, c)
        if pointed: disc(px, 16 + s * 12.5, 6, 1.8, c, light=False); disc(px, 16 + s * 10.5, 27 - 1, 1.5, c, light=False)
        for (x, y) in ((8, 12), (6.5, 21)): disc(px, 16 + s * x, y, 1.3, rgb(spot), light=False)
        if edge:
            for a in range(-60, 61, 12): px[min(31, max(0, round(16 + s * (7 + 6.6 * math.cos(math.radians(a)))))), round(11 + 6.3 * math.sin(math.radians(a)))] = rgb(edge)
        line(px, 16, 7, 16 + s * 4, 2, rgb("#5a4a30"))
    rect(px, 15, 7, 16, 25, rgb("#5a4a30"))
    return outline(img)


def mole():
    img = new(); px = img.load(); soil = rgb("#6a4a30"); fur = rgb("#3a3640"); pink = rgb("#eaa09a")
    oval(px, 16, 27, 14, 6, soil)
    oval(px, 16, 17, 8, 9, fur); oval(px, 16, 11.5, 3, 3.5, pink); px[15, 10] = px[17, 10] = EYE; px[12, 13] = px[20, 13] = EYE
    for s in (-1, 1):
        oval(px, 16 + s * 9, 21, 4, 3, pink)
        for k in range(3): line(px, 16 + s * (8 + k * 2), 23, 16 + s * (9 + k * 2), 25, WHITE)
    for (x, y) in ((5, 25), (11, 28), (22, 27), (27, 25)): disc(px, x, y, 1.6, shade(soil, 0.75), light=False)
    return outline(img)


SPOTS = ((11, 9), (17, 6), (21, 11), (14, 13), (24, 14), (8, 14))
out = sys.argv[1]
for key, img in {"zwiebel-tulpe": bulb("#b0743c"), "zwiebel-narzisse": bulb("#c89a5a"), "zwiebel-krokus": bulb("#8a5a3a"), "tulpe": tulip(), "narzisse": daffodil(), "krokus": crocus(), "kuhschelle": pasque(), "aronstab": arum(),
                 "samen-baerlauch": seeds("#2f2a24"), "baerlauch": ramsons(), "samen-brunnenkresse": seeds("#a07a3c"), "brunnenkresse": cress(), "pfifferling": mushroom("#f0a82a", "#e89a24", funnel=True),
                 "champignon": mushroom("#f4f0e6", "#ece4d4", gills="#d88a8a"), "steinpilz": mushroom("#8a5428", "#e8d4ac", wide=12, gills="#e8dca8", fat=5.4), "knollenblaetterpilz": mushroom("#a8b468", "#f0ecd8", ring=True, volva=True, gills="#ffffff"),
                 "fliegenpilz": mushroom("#d82a20", "#f4ecdc", SPOTS, ring=True, wide=12, gills="#ffffff"), "pilzpfanne": pan(), "hirsch": stag(), "wildschwein": boar(), "eichhoernchen": squirrel(), "gluehwuermchen": glow(), "zitronenfalter": falter("#f0e24a", None, "#e08a2a", True), "blaeuling": falter("#4a78e0", "#f4f6ff", "#2a48a8", False), "maulwurf": mole()}.items():
    img.save(f"{out}/{key}.png")
