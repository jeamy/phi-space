"""Icons of the plants of the nature book's update: tomato, chamomile, mint, chives, pea, bean, sea buckthorn, cornelian
cherry, their seeds, and what the hearth makes of them. python3 plants.py <out dir>; needs Pillow (uses garden.py's tools)."""
import math
import os
import re
import sys
from PIL import Image

# garden.py draws when it is run: only its tools and its seed bag are taken from it
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "garden.py")).read()
G = {}
exec(src[:re.search(r"^def flower\(", src, re.M).start()], G)
rgb, shade, new, disc, rect, line, outline, seeds = (G[k] for k in ("rgb", "shade", "new", "disc", "rect", "line", "outline", "seeds"))
GREEN, GREEND, GREENL = rgb("#4f9a48"), rgb("#2f6a34"), rgb("#86c86a")


def leaf(px, x, y, dx, dy, n, col, dark):
    for i in range(n):
        half = math.sin(math.pi * (i + 0.5) / n) * n * 0.28
        cx, cy = x + dx * i, y + dy * i
        for k in range(-int(half + 0.5), int(half + 0.5) + 1):
            a, b = round(cx - dy * k), round(cy + dx * k)
            if 0 <= a < 32 and 0 <= b < 32: px[a, b] = dark if k > 0 else col


def tomato():
    img = new(); px = img.load()
    disc(px, 16, 19, 10, rgb("#d83a2a"))
    disc(px, 12, 15, 2, rgb("#ffb09a"), light=False)
    for a in range(5): leaf(px, 16, 10, math.cos(a * 1.257 - 1.57), math.sin(a * 1.257 - 1.57) * 0.7, 7, GREEN, GREEND)
    rect(px, 15, 5, 16, 10, GREEND)
    return outline(img)


def chamomile():
    img = new(); px = img.load()
    for (x, y, bx) in ((10, 12, 15), (21, 9, 16), (17, 19, 17)):
        line(px, x, y, bx, 29, GREEN)
    for (x, y) in ((10, 12), (21, 9), (17, 19)):
        for a in range(8): disc(px, x + 0.5 + math.cos(a * 0.785) * 4, y + 0.5 + math.sin(a * 0.785) * 4, 1.7, rgb("#f6f2e6"), light=False)
        disc(px, x + 0.5, y + 0.5, 2.4, rgb("#f0be20"))
    return outline(img)


def mint():
    img = new(); px = img.load()
    line(px, 16, 6, 16, 29, GREEND)
    for i, y in enumerate((24, 18, 12)):
        n = 11 - i * 2
        leaf(px, 15, y, -0.86, -0.5, n, rgb("#6fc080"), rgb("#3f8a58")); leaf(px, 17, y, 0.86, -0.5, n, rgb("#5aa868"), rgb("#3f8a58"))
    leaf(px, 16, 10, 0, -1, 7, rgb("#8ad89a"), rgb("#5aa868"))
    return outline(img)


def chives():
    img = new(); px = img.load()
    for i in range(9): line(px, 12 + i, 29, 5 + i * 2.7, 6 + abs(i - 4), GREENL if i % 3 == 0 else GREEN if i % 3 == 1 else GREEND)
    rect(px, 11, 21, 21, 23, rgb("#c8a870"))
    disc(px, 8, 7, 2.6, rgb("#b88ad8")); disc(px, 25, 8, 2.6, rgb("#b88ad8"))
    return outline(img)


def pod(colour, peas):
    img = new(); px = img.load()
    c = rgb(colour)
    for i in range(27):
        x = 3 + i; mid = 22 - math.sin(math.pi * i / 26) * 8 if peas else 25 - i * 0.62 - math.sin(math.pi * i / 26) * 3
        half = math.sin(math.pi * (i + 1) / 28) * (6 if peas else 3)
        for y in range(int(mid - half), int(mid + half) + 1): px[x, y] = shade(c, 1.25 if y < mid - half * 0.4 else 0.75 if y > mid + half * 0.5 else 1)
    if peas:
        for i in range(5): disc(px, 7 + i * 4.6, 21 - math.sin(math.pi * (i + 0.8) / 5.6) * 6.5, 2.5, rgb("#b8e878"))
    else:
        for i in range(4): disc(px, 8 + i * 5, 20.5 - i * 3.4, 1.5, rgb("#86bc5a"), light=False)
        leaf(px, 27, 9, 0.5, -0.85, 6, GREEN, GREEND)
    return outline(img)


def berries(colour, long, silver):
    img = new(); px = img.load()
    line(px, 4, 27, 28, 5, rgb("#7a5a3c"), 2)
    lc, ld = (rgb("#a8bc9c"), rgb("#74886c")) if silver else (GREEN, GREEND)
    for (x, y, dx, dy) in ((11, 20, -0.7, -0.7), (20, 12, -0.7, -0.7), (24, 9, 0.8, 0.5), (13, 21, 0.6, 0.8)): leaf(px, x, y, dx, dy, 10 if silver else 9, lc, ld)
    spots = ((12, 16), (17, 11), (18, 18), (23, 13), (14, 23), (20, 23)) if not long else ((11, 15), (19, 19), (24, 14))
    for (x, y) in spots:
        if long:
            for k in range(4): disc(px, x, y + k * 1.4, 2.9, rgb(colour))
        else: disc(px, x, y, 3, rgb(colour))
        px[int(x) - 1, int(y) - 1] = rgb("#fff0dc")
    return outline(img)


def stones(colour):
    img = new(); px = img.load()
    for (x, y) in ((10, 13), (20, 10), (14, 22), (23, 20)):
        for k in range(4): disc(px, x + k * 0.7, y + k, 3, rgb(colour))
        px[x - 1, y - 1] = rgb("#fff4e0")
    return outline(img)


def bowl(colour, bits):
    img = new(); px = img.load()
    B, BD, BL = rgb("#b5835a"), rgb("#7a5236"), rgb("#e0b48a")
    for y in range(15, 29):
        half = 12.5 * math.sqrt(max(0, 1 - ((y - 15) / 15) ** 2))
        for x in range(int(16 - half), int(16 + half)): px[x, y] = BL if x < 16 - half * 0.6 else BD if x > 16 + half * 0.55 or y > 26 else B
    for x in range(32):
        for y in range(8, 20):
            d = ((x + 0.5 - 16) / 13) ** 2 + ((y + 0.5 - 14) / 5) ** 2
            if d <= 1: px[x, y] = BL if d > 0.72 else shade(rgb(colour), 1.15 if y < 13 else 1)
    for i, b in enumerate(bits):
        x, y = ((10, 13), (15, 11), (20, 14), (14, 15), (22, 12))[i % 5]
        rect(px, x, y, x + 1, y + 1, rgb(b))
    return outline(img)


def jar(colour, lid):
    img = new(); px = img.load()
    rect(px, 8, 10, 23, 28, rgb("#cfe0e4")); rect(px, 9, 13, 22, 27, rgb(colour)); rect(px, 10, 14, 11, 25, shade(rgb(colour), 1.6))
    rect(px, 7, 6, 24, 10, rgb(lid)); rect(px, 8, 6, 23, 7, shade(rgb(lid), 1.3)); rect(px, 12, 17, 20, 23, rgb("#f2e8cc"))
    return outline(img)


def jug(colour):
    img = new(); px = img.load()
    for y in range(9, 29):
        half = 6 + math.sin(math.pi * (y - 6) / 26) * 3
        for x in range(int(14 - half), int(14 + half)): px[x, y] = rgb("#e8d8c0") if x < 14 - half * 0.4 else rgb("#a88a6c") if x > 14 + half * 0.55 else rgb("#ccb494")
    rect(px, 8, 6, 20, 9, rgb("#ccb494")); rect(px, 9, 7, 19, 8, rgb(colour)); rect(px, 10, 15, 18, 21, rgb(colour))
    line(px, 22, 11, 27, 15, rgb("#a88a6c"), 2); line(px, 27, 15, 23, 22, rgb("#a88a6c"), 2)
    return outline(img)


out = sys.argv[1]
for key, img in {
    "samen-tomate": seeds("#e8b04a"), "samen-kamille": seeds("#f0e060"), "samen-minze": seeds("#5aa868"), "samen-schnittlauch": seeds("#8a5ab0"),
    "tomate": tomato(), "kamille": chamomile(), "minze": mint(), "schnittlauch": chives(), "erbse": pod("#6ab044", True), "bohne": pod("#5a9a3c", False),
    "sanddorn": berries("#f08a1c", False, True), "kornelkirsche": berries("#b81e30", True, False), "sanddornkern": stones("#6a4428"), "kornelkern": stones("#c8a878"),
    "kraeutertee": jug("#b8a038"), "tomatensuppe": bowl("#d8502c", ["#5a9a3c", "#6fb04a", "#5a9a3c", "#6fb04a"]), "erbsensuppe": bowl("#88a840", ["#b8d868", "#e8902c", "#b8d868", "#e8902c", "#b8d868"]),
    "bohneneintopf": bowl("#9a7a44", ["#5a9a3c", "#e0c878", "#5a9a3c", "#e0c878", "#5a9a3c"]), "sanddornsaft": jug("#f0962c"), "kornelkonfituere": jar("#8a1828", "#c05048"),
}.items():
    img.save(f"{out}/{key}.png")
