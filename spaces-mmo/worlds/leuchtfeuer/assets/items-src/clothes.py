"""Icons of the clothes (engine/commands/clothes.ts): dress, shirt and trousers in linen and in the six colours of world.clothes, the dyers'
plants with their seeds, and the pots of dye. python3 clothes.py <out dir>; needs Pillow (uses garden.py's tools)."""
import math
import os
import re
import sys

src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "garden.py")).read()
G = {}
exec(src[:re.search(r"^def flower\(", src, re.M).start()], G)
rgb, shade, new, disc, rect, outline, seeds = (G[k] for k in ("rgb", "shade", "new", "disc", "rect", "outline", "seeds"))


def line(px, x0, y0, x1, y1, col, width=1): G["line"](px, round(x0), round(y0), round(x1), round(y1), col, width)


def cloth(px, rows, col):
    for y, (a, b) in rows.items():
        for x in range(round(a), round(b) + 1): px[x, y] = shade(col, 1.18 if x < a + 2 else 0.78 if x > b - 2 else 1)


def sleeves(px, col, long):
    for s in (-1, 1):
        for i in range(long):
            for k in range(4): px[round(15.5 + s * (6 + i * 0.75)), 7 + i + k] = shade(col, 1.1 if s < 0 else 0.85)
        line(px, 15.5 + s * (5 + long * 0.75) - 1, 9 + long, 15.5 + s * (5 + long * 0.75) + 1, 9 + long, shade(col, 0.6))


def dress(c):
    img = new(); px = img.load(); col = rgb(c)
    sleeves(px, col, 7)
    cloth(px, {y: (10, 21) if y < 9 else (11, 20) if y < 15 else (11 - (y - 15) * 0.42, 20 + (y - 15) * 0.42) for y in range(5, 29)}, col)
    rect(px, 11, 14, 20, 15, shade(col, 0.6)); rect(px, 5, 27, 26, 28, shade(col, 0.7))
    for x in (11, 15, 20): line(px, x, 17, x + (x - 15.5) * 0.35, 26, shade(col, 0.82))
    rect(px, 13, 5, 18, 6, (0, 0, 0, 0)); rect(px, 14, 7, 17, 7, shade(col, 0.6))
    return outline(img)


def shirt(c):
    img = new(); px = img.load(); col = rgb(c)
    sleeves(px, col, 11)
    cloth(px, {y: (9.5, 21.5) for y in range(6, 27)}, col)
    rect(px, 10, 25, 21, 26, shade(col, 0.7)); rect(px, 13, 6, 18, 7, (0, 0, 0, 0)); line(px, 13, 8, 15, 11, shade(col, 0.6)); line(px, 18, 8, 16, 11, shade(col, 0.6))
    for y in (14, 18, 22): rect(px, 15, y, 16, y, shade(col, 0.55))
    return outline(img)


def trousers(c):
    img = new(); px = img.load(); col = rgb(c)
    cloth(px, {y: (9, 22) for y in range(5, 13)}, col)
    cloth(px, {y: (8.5 - (y - 13) * 0.08, 14) for y in range(13, 28)}, col); cloth(px, {y: (17, 22.5 + (y - 13) * 0.08) for y in range(13, 28)}, col)
    rect(px, 9, 5, 22, 7, shade(col, 0.65)); rect(px, 15, 5, 16, 7, rgb("#c9a24a"))
    rect(px, 7, 26, 14, 27, shade(col, 0.75)); rect(px, 17, 26, 24, 27, shade(col, 0.75)); line(px, 15, 8, 15, 12, shade(col, 0.7))
    return outline(img)


def leaf(px, x, y, a, n, col):
    for i in range(n):
        half = math.sin(math.pi * (i + 0.5) / n) * n * 0.24
        for k in range(-int(half + 0.5), int(half + 0.5) + 1):
            u, v = round(x + math.cos(a) * i - math.sin(a) * k), round(y + math.sin(a) * i + math.cos(a) * k)
            if 0 <= u < 32 and 0 <= v < 32: px[u, v] = shade(col, 0.8 if k > 0 else 1.08)


def woad():
    img = new(); px = img.load()
    for a in (-2.7, -2.2, -0.9, -0.45): leaf(px, 16, 28, a, 14, rgb("#5f9484"))
    line(px, 16, 28, 16, 8, rgb("#6a9a5a"), 2); line(px, 16, 16, 9, 8, rgb("#6a9a5a")); line(px, 17, 16, 23, 8, rgb("#6a9a5a"))
    for (x, y) in ((16, 4), (13, 6), (19, 6), (16, 8), (8, 7), (10, 9), (24, 7), (22, 9), (6, 9), (26, 9)): disc(px, x, y, 1.9, rgb("#ecd23c"))
    return outline(img)


def madder():
    img = new(); px = img.load()
    for (x, dx) in ((13, -5), (16, 1), (19, 6)):
        line(px, 16, 13, x + dx * 0.4, 20, rgb("#b0452c"), 3); line(px, x + dx * 0.4, 20, x + dx, 29, rgb("#96341f"), 2)
    line(px, 16, 13, 16, 3, rgb("#5a8a44"), 2)
    for y in (4, 9): 
        for a in (0.25, math.pi - 0.25, -0.5, math.pi + 0.5): leaf(px, 16, y, a, 9, rgb("#66a04c"))
    return outline(img)


def dyers_chamomile():
    img = new(); px = img.load()
    for (x, y, bx) in ((9, 11, 14), (22, 9, 17), (16, 19, 16)): line(px, x, y, bx, 29, rgb("#5f9448"))
    for a in (-2.6, -0.5): leaf(px, 16, 27, a, 9, rgb("#7fae6a"))
    for (x, y) in ((9, 11), (22, 9), (16, 19)):
        for i in range(9): disc(px, x + 0.5 + math.cos(i * 0.698) * 4.2, y + 0.5 + math.sin(i * 0.698) * 4.2, 1.6, rgb("#f2c21c"), light=False)
        disc(px, x + 0.5, y + 0.5, 2.8, rgb("#d08a14"))
    return outline(img)


def pot(c):
    img = new(); px = img.load(); clay = rgb("#a8714a"); col = rgb(c)
    for y in range(12, 29):
        half = 8 + math.sin(math.pi * (y - 9) / 23) * 3.2
        for x in range(round(16 - half), round(16 + half)): px[x, y] = shade(clay, 1.2 if x < 16 - half * 0.5 else 0.72 if x > 16 + half * 0.5 else 1)
    for x in range(32):
        for y in range(5, 17):
            d = ((x + 0.5 - 16) / 10) ** 2 + ((y + 0.5 - 11) / 4) ** 2
            if d <= 1: px[x, y] = shade(clay, 1.25) if d > 0.7 else shade(col, 1.2 if y < 10 else 1)
    for (x, n) in ((10, 6), (13, 9), (21, 5)): rect(px, x, 13, x + 1, 13 + n, col)
    return outline(img)


out = sys.argv[1]
DYES = {"blau": "#3f6fb0", "rot": "#b5402f", "gelb": "#e0b63a", "gruen": "#4f8f4a", "orange": "#d9782c", "violett": "#7f5aa6"}
icons = {"waid": woad(), "krapp": madder(), "faerberkamille": dyers_chamomile(), "samen-waid": seeds("#4a5a9a"), "samen-krapp": seeds("#a8402a"), "samen-faerberkamille": seeds("#f0c020"),
         "farbe-blau": pot("#3a5fa8"), "farbe-rot": pot("#b03a2c"), "farbe-gelb": pot("#e8b830")}
for key, draw in {"leinenkleid": dress, "leinenhemd": shirt, "leinenhose": trousers}.items():
    icons[key] = draw("#e6dcc4")
    for dye, c in DYES.items(): icons[f"{key}-{dye}"] = draw(c)
for key, img in icons.items(): img.save(f"{out}/{key}.png")
