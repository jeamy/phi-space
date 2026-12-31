"""Icons of the fish pond: carp and brown trout, the young ones to put in (in a bucket) and grilled. python3 fishpond.py <out dir>;
needs Pillow (uses garden.py's tools)."""
import os
import re
import sys

src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "garden.py")).read()
G = {}
exec(src[:re.search(r"^def flower\(", src, re.M).start()], G)
rgb, shade, new, rect, _line, outline = (G[k] for k in ("rgb", "shade", "new", "rect", "line", "outline"))


def line(px, x0, y0, x1, y1, col, width=1):
    _line(px, round(x0), round(y0), round(x1), round(y1), col, width)


def oval(px, cx, cy, rx, ry, col, light=True):
    for x in range(32):
        for y in range(32):
            dx, dy = (x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry
            if dx * dx + dy * dy <= 1: px[x, y] = shade(col, 1.2 if dy < -0.45 and dx < 0.2 else 0.78 if dy > 0.45 else 1) if light else col


def body(px, cx, cy, k, kind, grilled=False):
    """A fish looking left, `k` its size."""
    deep = 6.6 if kind == "carp" else 4.4
    back = rgb("#8a4a1c" if grilled else "#8a7428" if kind == "carp" else "#7a6e3e")
    belly = rgb("#c8843a" if grilled else "#e0b850" if kind == "carp" else "#e8d8a0")
    fin = shade(back, 0.75)
    for i in range(round(6 * k) + 1): line(px, cx + 9 * k + i, cy - i * 0.9, cx + 9 * k + i, cy + i * 0.9, fin)      # the tail
    line(px, cx - 3 * k, cy - deep * k, cx + 5 * k, cy - (deep + 1) * k, fin, 2)                                     # the back fin
    oval(px, cx, cy, 11 * k, deep * k, back); oval(px, cx - 0.5, cy + deep * 0.35 * k, 9.5 * k, deep * 0.55 * k, belly, False)
    if k == 1:
        if grilled:
            for x in (-4, 0, 4): line(px, cx + x + 1, cy - deep + 2, cx + x - 1, cy + deep - 2, rgb("#4a2410"))
        elif kind == "carp":
            for x in range(-3, 8, 3):
                for y in (-2, 1): px[round(cx + x), round(cy + y)] = shade(back, 0.7)
            line(px, cx - 11, cy + 2, cx - 13, cy + 5, back)                                                          # a barbel
        else:
            for (x, y) in ((-3, -1), (0, 0), (3, -1), (6, 0), (-1, 2)): rect(px, round(cx + x), round(cy + y), round(cx + x), round(cy + y) + 1, rgb("#c03a2a"))
    px[round(cx - 7.5 * k), round(cy - 1.5 * k)] = (17, 17, 17, 255)


def fish(kind, grilled=False):
    img = new(); px = img.load()
    if grilled: oval(px, 16, 22, 14, 6, rgb("#d8d0c0")); oval(px, 16, 21, 11, 4, rgb("#efe8da"), False)
    body(px, 14, 15 if not grilled else 18, 1, kind, grilled)
    if grilled:
        for (x, y) in ((25, 23), (23, 24), (26, 21)): rect(px, x, y, x + 1, y + 1, rgb("#5a9a3a"))
    return outline(img)


def bucket(kind):
    img = new(); px = img.load(); wood = rgb("#9a6a3c")
    for y in range(14, 29): line(px, 7 + (y - 14) * 0.2, y, 24 - (y - 14) * 0.2, y, shade(wood, 1.1 if y < 17 else 0.95 if y % 5 else 0.7))
    for y in (18, 25): line(px, 7, y, 24, y, rgb("#6a6a70"))
    oval(px, 15.5, 14, 9, 3.4, rgb("#4a94bc"), False)
    body(px, 14, 10.5, 0.62, kind)
    return outline(img)


out = sys.argv[1]
for key, img in {"karpfen": fish("carp"), "forelle": fish("trout"), "grillkarpfen": fish("carp", True), "grillforelle": fish("trout", True), "setzkarpfen": bucket("carp"), "setzforelle": bucket("trout")}.items():
    img.save(f"{out}/{key}.png")
