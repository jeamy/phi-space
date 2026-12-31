"""Icons of the meadow's animals (engine/commands/meadow.ts): blackbird, robin, little owl, peacock butterfly, bumblebee, ladybird,
hedgehog, frog, dragonfly, skylark. python3 meadow.py <out dir>; needs Pillow (uses garden.py's tools)."""
import math
import os
import re
import sys

src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "garden.py")).read()
G = {}
exec(src[:re.search(r"^def flower\(", src, re.M).start()], G)
rgb, shade, new, disc, rect, line, outline = (G[k] for k in ("rgb", "shade", "new", "disc", "rect", "line", "outline"))

_line = line


def line(px, x0, y0, x1, y1, col, width=1):
    _line(px, round(x0), round(y0), round(x1), round(y1), col, width)


def oval(px, cx, cy, rx, ry, col, light=True):
    for x in range(32):
        for y in range(32):
            dx, dy = (x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry
            if dx * dx + dy * dy <= 1: px[x, y] = shade(col, 1.2 if dy < -0.45 and dx < 0.2 else 0.78 if dy > 0.45 else 1) if light else col


def songbird(back, breast, beak, crest=False):
    img = new(); px = img.load(); b = rgb(back)
    line(px, 4, 23, 11, 19, b, 3)                                   # the tail
    oval(px, 15, 18, 8, 6.5, b); oval(px, 18.5, 19, 5, 5, rgb(breast)); oval(px, 21, 11, 5, 5, b)
    if breast == "#e0662c": oval(px, 22.5, 12.5, 3.4, 3.4, rgb(breast))
    oval(px, 12, 17, 5, 3.2, shade(b, 0.7), False)                 # the wing
    line(px, 26, 11, 29, 12, rgb(beak), 2)
    px[22, 9] = px[23, 9] = px[22, 10] = (17, 17, 17, 255); px[23, 10] = (255, 255, 255, 255)
    if crest: line(px, 18, 6, 21, 7, b, 2)
    for x in (14, 18): line(px, x, 24, x, 28, rgb("#8a5a34")); line(px, x, 28, x + 2, 28, rgb("#8a5a34"))
    return outline(img)


def owl():
    img = new(); px = img.load()
    oval(px, 16, 20, 8, 9, rgb("#7a6044")); oval(px, 16, 21, 5.5, 7, rgb("#d8caa8")); oval(px, 16, 9, 9, 6.5, rgb("#86694a"))
    for (x, y) in ((13, 19), (17, 18), (15, 23), (19, 22)): rect(px, x, y, x + 1, y + 1, rgb("#7a6044"))
    for x in (12, 20): disc(px, x, 9.5, 3.4, rgb("#f2d23a"), light=False); disc(px, x, 9.5, 1.6, (17, 17, 17, 255), light=False)
    rect(px, 15, 11, 16, 13, rgb("#c8a850")); line(px, 6, 5, 25, 5, rgb("#e0d4bc"))
    for x in (13, 18): rect(px, x, 28, x + 1, 29, rgb("#c8a850"))
    return outline(img)


def butterfly():
    img = new(); px = img.load(); r = rgb("#c0482a")
    for s in (-1, 1):
        oval(px, 16 + s * 7, 11, 6.5, 6.5, r); oval(px, 16 + s * 6, 21, 5, 5, r)
        disc(px, 16 + s * 9.5, 9.5, 2.6, rgb("#f0d070"), light=False); disc(px, 16 + s * 9.5, 9.5, 1.6, rgb("#3a5ab8"), light=False)
        disc(px, 16 + s * 7, 22, 2.4, rgb("#d8ccb0"), light=False); disc(px, 16 + s * 7, 22, 1.5, rgb("#2a3a78"), light=False)
        line(px, 16, 7, 16 + s * 4, 2, rgb("#3a2a20"))
    rect(px, 15, 7, 16, 25, rgb("#3a2a20"))
    return outline(img)


def bumblebee():
    img = new(); px = img.load()
    oval(px, 12, 8, 6, 4.5, rgb("#dce8ee")); oval(px, 20, 8, 5, 4, rgb("#c8dce6"))
    oval(px, 15, 18, 10.5, 8, rgb("#2a221e")); oval(px, 25, 17, 4, 4.5, rgb("#2a221e"))
    for (x0, x1, c) in ((18, 21, "#f0b820"), (9, 12, "#f0b820"), (4, 7, "#f4eee2")):
        for x in range(x0, x1 + 1):
            for y in range(32):
                if px[x, y][3] and y > 9: px[x, y] = shade(rgb(c), 1.1 if y < 15 else 0.85 if y > 22 else 1)
    px[27, 15] = px[27, 16] = (255, 255, 255, 255); line(px, 27, 12, 30, 9, (23, 17, 26, 255))
    return outline(img)


def ladybird():
    img = new(); px = img.load()
    oval(px, 16, 7, 5.5, 4, rgb("#2a2226")); oval(px, 16, 18, 11, 10.5, rgb("#d0281e"))
    line(px, 16, 8, 16, 28, rgb("#2a2226"))
    for (x, y) in ((10, 14), (22, 14), (11, 22), (21, 22), (16, 11)): disc(px, x + 0.5, y, 2.2, rgb("#2a2226"), light=False)
    for x in (13, 18): rect(px, x, 5, x + 1, 6, rgb("#f4eee2"))
    disc(px, 11, 11, 1.2, rgb("#ff9a8a"), light=False)
    return outline(img)


def hedgehog():
    img = new(); px = img.load()
    for i in range(17):
        a = math.pi * (1.02 + i / 17 * 0.92); line(px, 13 + math.cos(a) * 7, 20 + math.sin(a) * 7, 13 + math.cos(a) * 12, 20 + math.sin(a) * 13, rgb("#8a6a48" if i % 2 else "#cab48a"), 2)
    oval(px, 13, 19, 10, 8.5, rgb("#5a4430"))
    for (x, y) in ((8, 14), (12, 12), (16, 14), (10, 18), (14, 17), (6, 19), (18, 18)): line(px, x, y, x - 1, y + 2, rgb("#a88a60"))
    oval(px, 23, 21, 5.5, 4.5, rgb("#c8a47a")); rect(px, 28, 20, 29, 21, (17, 17, 17, 255)); rect(px, 23, 18, 24, 19, (17, 17, 17, 255))
    for x in (9, 16, 21): rect(px, x, 26, x + 2, 27, rgb("#a07a50"))
    return outline(img)


def frog():
    img = new(); px = img.load(); g = rgb("#8a9a44")
    oval(px, 16, 20, 11, 7.5, g); oval(px, 16, 13, 9, 6.5, g); oval(px, 16, 22, 7, 5, rgb("#dcd8a0"))
    for x in (9.5, 22.5): disc(px, x, 8, 3.4, g); disc(px, x, 8, 1.9, rgb("#f0d050"), light=False); disc(px, x, 8, 1, (17, 17, 17, 255), light=False)
    line(px, 10, 15, 16, 17, rgb("#4a5a24")); line(px, 16, 17, 22, 15, rgb("#4a5a24"))
    for x in (4, 23): oval(px, x + 2.5, 24, 4, 3.5, shade(g, 0.85)); rect(px, x - 1, 27, x + 6, 28, shade(g, 0.8))
    for (x, y) in ((13, 11), (19, 12), (7, 18), (25, 19)): rect(px, x, y, x + 1, y, rgb("#5a6a2c"))
    return outline(img)


def dragonfly():
    img = new(); px = img.load()
    for (y, dy) in ((11, -5), (14, 5)):
        for s in (-1, 1):
            for i in range(13):
                for k in range(-2, 2): px[16 + s * (2 + i), round(y + dy * i / 13 + k * (1 if 2 < i < 11 else 0.5))] = rgb("#cfe6ee" if (i + k) % 4 else "#9cc4d4")
    for y in range(8, 30): rect(px, 15 if y < 17 else 15, y, 17 if y < 17 else 16, y, rgb("#2a8ac8") if y % 3 else rgb("#1a5a88"))
    oval(px, 16.5, 11, 2.8, 4, rgb("#3a9ad0"))
    for x in (13.5, 19): disc(px, x, 6, 2.6, rgb("#3aa070"))
    return outline(img)


def heron(back, front, beak, crest):
    img = new(); px = img.load(); b, f = rgb(back), rgb(front)
    for x in (13, 17): line(px, x, 21, x, 30, rgb("#8a7a4a" if crest else "#3a3a38"))
    oval(px, 13, 17, 8, 4.5, b); line(px, 3, 19, 8, 17, b, 2)
    line(px, 19, 15, 22, 11, f, 3); line(px, 21, 11, 19, 6, f, 2); oval(px, 21.5, 5, 3.4, 2.4, f)
    line(px, 25, 5, 31, 6, rgb(beak)); line(px, 25, 4, 29, 5, rgb(beak))
    if crest: line(px, 15, 3, 21, 3, rgb("#22262a"))
    px[22, 4] = (17, 17, 17, 255)
    return outline(img)


def cormorant():
    img = new(); px = img.load(); b, w = rgb("#2a3034"), rgb("#3c464a")
    for s in (-1, 1):
        for i in range(12): line(px, 16 + s * (3 + i), 12 + abs(i - 5) * 0.4, 16 + s * (3 + i), 21 - i * 0.35, w if i % 3 else b)
    oval(px, 16, 19, 5, 8, b); line(px, 15, 12, 16, 5, b, 3); oval(px, 17.5, 4.5, 3.2, 2.5, b)
    line(px, 20, 4, 25, 5, rgb("#d8b868"), 1); rect(px, 19, 6, 20, 7, rgb("#f0c848")); px[18, 4] = rgb("#2ac8a0")
    for x in (13, 18): rect(px, x, 27, x + 2, 29, rgb("#4a4a48"))
    return outline(img)


def plover(back, ring):
    img = songbird(back, "#f4f0e6", "#3a3028"); px = img.load()
    if ring: line(px, 18, 15, 24, 16, (28, 22, 26, 255), 2); line(px, 20, 6, 24, 7, (28, 22, 26, 255), 2); px[21, 9] = px[24, 9] = px[22, 8] = rgb("#f0c030")
    return img


out = sys.argv[1]
for key, img in {"amsel": songbird("#2a282e", "#36343c", "#f0a020"), "rotkehlchen": songbird("#8a7250", "#e0662c", "#4a3c30"), "lerche": songbird("#a8865a", "#ece0c4", "#8a6a44", True), "steinkauz": owl(),
                 "schmetterling": butterfly(), "hummel": bumblebee(), "marienkaefer": ladybird(), "igel": hedgehog(), "frosch": frog(), "libelle": dragonfly(),
                 "flussregenpfeifer": plover("#a88a62", True), "flussuferlaeufer": plover("#7a6a50", False), "kormoran": cormorant(), "graureiher": heron("#8c98a4", "#eef0f0", "#e0a030", True), "silberreiher": heron("#ecece6", "#ffffff", "#f0b830", False)}.items():
    img.save(f"{out}/{key}.png")
