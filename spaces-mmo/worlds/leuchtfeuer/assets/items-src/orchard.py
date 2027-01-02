"""Icons of the berries, fruit trees, wild shrubs and flowers of 2 January 2027 and of what the kitchen makes of them. python3 orchard.py <out dir> [sheet.png]; needs Pillow."""
import math
import os
import re
import sys

src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "gardens.py")).read()
G = {"__file__": os.path.abspath(__file__), "__name__": "icons"}
exec(src[:re.search(r"^out = sys", src, re.M).start()], G)
rgb, shade, new, disc, rect, outline, line, oval, blade, poly, seeds, cutting = (G[k] for k in ("rgb", "shade", "new", "disc", "rect", "outline", "line", "oval", "blade", "poly", "seeds", "cutting"))
GREEN, GREEND, GREENL, WHITE, DARK = rgb("#4f9a48"), rgb("#2f6a34"), rgb("#86c86a"), (255, 255, 255, 255), (28, 20, 24, 255)


def leafy(px, x, y, s, c=GREEN): poly(px, [(x, y), (x + s * 4, y - 4), (x + s * 9, y - 3), (x + s * 5, y + 1)], c); line(px, x, y, x + s * 7, y - 2, GREENL)


def fruit(c, blush=None, n=1, stalk=True, furry=False):
    img = new(); px = img.load(); c = rgb(c)
    spots = {1: [(16, 19, 9.5)], 2: [(10, 22, 6.5), (22, 20, 6.5)], 3: [(9, 22, 5.5), (22, 22, 5.5), (16, 15, 5.5)]}[n]
    for (x, y, r) in spots:
        if stalk: line(px, x, y - r, 16, 4, rgb("#6a4a2c"), 1 if n > 1 else 2)
        disc(px, x, y, r, c)
        if blush: oval(px, x + r * 0.35, y + r * 0.1, r * 0.5, r * 0.62, rgb(blush), False)
        if furry: line(px, x - r * 0.1, y - r + 1, x - r * 0.3, y + r * 0.5, shade(c, 0.78))
        oval(px, x - r * 0.4, y - r * 0.45, r * 0.22, r * 0.18, shade(c, 1.5), False)
    leafy(px, 16, 7, 1); leafy(px, 16, 7, -1, GREEND)
    return outline(img)


def quince():
    img = new(); px = img.load(); c = rgb("#e8c83a")
    oval(px, 16, 20, 9.5, 8.5, c); oval(px, 16, 12, 5.5, 5, c); line(px, 16, 7, 17, 3, rgb("#6a4a2c"), 2); leafy(px, 17, 6, 1)
    for (x, y) in ((11, 18), (20, 23), (14, 25), (19, 15)): disc(px, x, y, 1.2, rgb("#d8d0a8"), light=False)
    return outline(img)


def bramble(c):
    """Raspberry, blackberry: made of little balls."""
    img = new(); px = img.load(); c = rgb(c)
    for (ox, oy, k) in ((10, 20, 1), (22, 18, 1)):
        for (dx, dy) in ((-3, -3), (0, -4), (3, -3), (-4, 0), (-1, -1), (2, 0), (4, 1), (-2, 3), (1, 3), (0, 6), (-3, 2), (3, 4)): disc(px, ox + dx, oy + dy, 2.1, shade(c, 0.9 + ((dx + dy) % 3) * 0.12)); px[int(ox + dx - 1), int(oy + dy - 1)] = shade(c, 1.6)
        for s in (-1, 0, 1): line(px, ox, oy - 6, ox + s * 4, oy - 8, GREEN, 1)
        line(px, ox, oy - 7, 16, 3, GREEND)
    return outline(img)


def cluster(c, r=3, n=7, leaf=True, crown=False, stripes=False):
    img = new(); px = img.load(); c = rgb(c)
    line(px, 16, 3, 16, 14, rgb("#6a4a34"), 2)
    for i in range(n):
        a = i * 2.4; d = math.sqrt(i / n) * (11 - r); x, y = 16 + math.cos(a) * d, 19 + math.sin(a) * d * 0.8
        line(px, 16, 10, x, y, rgb("#6a7a44")); disc(px, x, y, r, shade(c, 0.92 + (i % 3) * 0.1)); px[int(x - r * 0.4), int(y - r * 0.5)] = shade(c, 1.7)
        if crown: px[int(x), int(y - r + 1)] = shade(c, 0.5); px[int(x + 1), int(y - r + 1)] = shade(c, 0.5)
        if stripes: line(px, x, y - r + 1, x, y + r - 1, shade(c, 1.35))
    if leaf: leafy(px, 16, 6, 1); leafy(px, 16, 6, -1, GREEND)
    return outline(img)


def strawberry():
    img = new(); px = img.load(); c = rgb("#d8302e")
    poly(px, [(6, 11), (26, 11), (24, 20), (16, 30), (8, 20)], c); oval(px, 16, 13, 10, 5, c, False); oval(px, 11, 14, 2.4, 2, shade(c, 1.35), False)
    for (x, y) in ((10, 18), (14, 15), (19, 15), (22, 18), (13, 21), (17, 19), (20, 22), (16, 25)): px[x, y] = rgb("#f8e080")
    for a in range(-80, 81, 32): blade(px, 16, 9, 16 + math.sin(math.radians(a)) * 9, 9 - math.cos(math.radians(a)) * 2 + 3, GREEN, 2)
    line(px, 16, 8, 18, 3, GREEND, 2)
    return outline(img)


def hazel():
    img = new(); px = img.load(); c = rgb("#b0783c")
    for (x, y) in ((11, 20), (22, 18)): disc(px, x, y, 6.5, c); oval(px, x, y - 4.5, 4.6, 2.2, rgb("#e0c090"), False); line(px, x, y - 2, x, y + 5, shade(c, 0.8)); [blade(px, x, y - 5, x + s * 7, y - 9 + abs(s) * 2, GREEN, 2) for s in (-1, 0, 1)]
    return outline(img)


def olives():
    img = new(); px = img.load(); line(px, 4, 8, 28, 5, rgb("#7a6a50"), 2)
    for (x, y, s) in ((8, 7, 1), (14, 6, -1), (20, 6, 1), (26, 5, -1)): blade(px, x, y, x + s * 5, y + (-5 if s > 0 else 9), rgb("#8a9a78"), 3)
    for (x, y, c) in ((10, 19, "#6a7a34"), (18, 21, "#4a3a4c"), (25, 17, "#7a8a3c")): line(px, x, y - 5, x, 7, rgb("#7a6a50")); oval(px, x, y, 4, 5.5, rgb(c)); px[x - 1, y - 3] = WHITE
    return outline(img)


def cabbage():
    img = new(); px = img.load(); c = rgb("#7a3a78")
    disc(px, 16, 18, 11.5, c)
    for a in (-60, -25, 10, 45, 80): line(px, 16, 28, 16 + math.sin(math.radians(a)) * 11, 18 - math.cos(math.radians(a)) * 10, rgb("#c890c0"))
    for k in range(3): oval(px, 16, 13 - k, 5.5 - k * 1.4, 4 - k, shade(c, 1.15 + k * 0.15), False)
    return outline(img)


def stem(px, x=16, top=14, foot=30, c=GREEND): line(px, x, top, x, foot, c, 2)


def poppy():
    img = new(); px = img.load(); c = rgb("#d8302a"); stem(px)
    for (x, y) in ((10, 11), (22, 11), (16, 7), (16, 15)): oval(px, x, y, 6.6, 5.4, shade(c, 0.9 + (x % 3) * 0.1))
    disc(px, 16, 11, 3, DARK, light=False); disc(px, 16, 11, 1.3, rgb("#8aa060"), light=False); blade(px, 16, 28, 7, 20, GREEN, 2); blade(px, 16, 28, 25, 22, GREEN, 2)
    return outline(img)


def rays(c, n, r, heart, hr, y=11, w=1, foot=True, tint=None):
    img = new(); px = img.load(); c = rgb(c)
    if foot: stem(px); blade(px, 16, 28, 7, 22, GREEN, 3); blade(px, 16, 28, 25, 22, GREEND, 3)
    for i in range(n):
        a = i * math.tau / n; line(px, 16, y, 16 + math.cos(a) * r, y + math.sin(a) * r, shade(c, 1.1 if i % 2 else 0.88), w)
        if tint: px[min(31, int(16 + math.cos(a) * r)), max(0, int(y + math.sin(a) * r))] = rgb(tint)
    if hr: disc(px, 16, y, hr, rgb(heart))
    return outline(img)


def carnation():
    img = new(); px = img.load(); c = rgb("#f08ab0"); stem(px, top=17, c=rgb("#7a9a80"))
    for i in range(26): a = i * 2.4; d = math.sqrt(i / 26) * 9; disc(px, 16 + math.cos(a) * d, 10 + math.sin(a) * d * 0.72, 2.2, shade(c, 0.82 + (i % 4) * 0.13), light=False)
    rect(px, 14, 16, 17, 20, rgb("#6a8a70")); blade(px, 16, 28, 8, 20, rgb("#7a9a80"), 2); blade(px, 16, 28, 24, 20, rgb("#7a9a80"), 2)
    return outline(img)


def cloud(c):
    img = new(); px = img.load(); c = rgb(c); stem(px, top=14, c=rgb("#8a5a44"))
    for i in range(44): a = i * 2.4; d = math.sqrt(i / 44) * 11; disc(px, 16 + math.cos(a) * d, 10 + math.sin(a) * d * 0.65, 1.5, shade(c, 0.86 + (i % 3) * 0.1), light=False)
    for s in (-1, 1): poly(px, [(16, 27), (16 + s * 5, 21), (16 + s * 12, 22), (16 + s * 7, 26)], GREEN if s > 0 else GREEND)
    return outline(img)


def teasel():
    img = new(); px = img.load(); c = rgb("#9a7a5a"); stem(px, top=18, c=rgb("#7a8a4a"))
    oval(px, 16, 11, 5, 8, c)
    for y in range(4, 19, 2): line(px, 12, y, 20, y + 1, shade(c, 0.7)); px[11, y] = px[21, y] = shade(c, 1.4)
    line(px, 11, 11, 21, 11, rgb("#b090d8"), 2)
    for s in (-1, 1): line(px, 16, 20, 16 + s * 10, 7, rgb("#7a8a4a")); blade(px, 16, 27, 16 + s * 10, 22, GREEN, 2)
    return outline(img)


def rose(c, full=True):
    img = new(); px = img.load(); c = rgb(c); stem(px, top=18); blade(px, 16, 26, 7, 21, GREEN, 3); blade(px, 16, 24, 25, 19, GREEND, 3)
    for i in range(7): a = i * 0.9; disc(px, 16 + math.cos(a) * 6.5, 11 + math.sin(a) * 5.5, 4.6, shade(c, 0.85 + (i % 3) * 0.12))
    for i in range(20): a = i * 0.62; d = i * 0.24; px[int(16 + math.cos(a) * d), int(11 + math.sin(a) * d)] = shade(c, 0.6)
    disc(px, 16, 11, 1.6, shade(c, 1.25), light=False)
    return outline(img)


def jar(c, lid="#c8563c"):
    img = new(); px = img.load(); c = rgb(c)
    rect(px, 7, 9, 24, 28, c); rect(px, 7, 9, 9, 28, shade(c, 1.3)); rect(px, 22, 9, 24, 28, shade(c, 0.78)); rect(px, 8, 4, 23, 8, rgb(lid)); rect(px, 8, 4, 23, 5, shade(rgb(lid), 1.25))
    rect(px, 10, 15, 21, 23, rgb("#f6efdc")); disc(px, 15.5, 19, 2.6, c, light=False); line(px, 9, 11, 9, 25, WHITE)
    return outline(img)


def cake(c, top="#f0d8a0"):
    img = new(); px = img.load(); b = rgb(top)
    poly(px, [(4, 15), (27, 9), (29, 15), (29, 25), (4, 26)], b); poly(px, [(4, 15), (27, 9), (29, 15), (4, 17)], shade(b, 1.12)); rect(px, 5, 19, 28, 21, rgb(c))
    for (x, y) in ((9, 14), (14, 12), (19, 11), (24, 10), (17, 14), (23, 13)): disc(px, x, y, 2, rgb(c))
    return outline(img)


def dumplings():
    img = new(); px = img.load(); oval(px, 16, 24, 14, 5, rgb("#e8e8e4"))
    for (x, y) in ((10, 19), (21, 19), (16, 13)): disc(px, x, y, 5.8, rgb("#f2dca8")); [disc(px, x + dx, y + dy, 0.8, rgb("#a8743c"), light=False) for (dx, dy) in ((-2, -2), (1, -3), (3, 0), (-3, 1))]
    disc(px, 21, 20, 3.4, rgb("#f09a3a"), light=False)
    return outline(img)


F = {"__file__": os.path.abspath(__file__), "__name__": "icons"}
kitchen = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "fields.py")).read()
exec(kitchen[:re.search(r"^out = sys", kitchen, re.M).start()], F)
jug, bowl, cup = F["jug"], F["bowl"], F["cup"]
things = {
    "kirschkern": seeds("#d8b488"), "kirsche": fruit("#b81e34", n=2), "marillenkern": seeds("#a8743c"), "marille": fruit("#f0a03a", "#e0643a", furry=True), "pfirsichkern": seeds("#8a4a34"), "pfirsich": fruit("#f4b070", "#d8483c", furry=True),
    "quittenkern": seeds("#6a3a24"), "quitte": quince(), "nashikern": seeds("#3a2a20"), "nashi": fruit("#d8b060"), "olivensteckling": cutting(False), "olive": olives(),
    "himbeerrute": cutting(False), "himbeere": bramble("#d8385a"), "brombeerrute": cutting(False), "brombeere": bramble("#3a2444"), "stachelbeersteckling": cutting(False), "stachelbeere": cluster("#a8c05a", 4, 4, stripes=True), "heidelbeersteckling": cutting(False), "heidelbeere": cluster("#4a5a9a", 3.2, 7, crown=True),
    "preiselbeersteckling": cutting(False), "preiselbeere": cluster("#c8202c", 2.6, 9), "haselnuss": hazel(), "holundersteckling": cutting(True), "holunder": cluster("#2a1e34", 1.9, 20), "schlehenkern": seeds("#8a6a4a"), "schlehen": cluster("#3c4a78", 3.4, 6), "weissdornkern": seeds("#b07a50"), "weissdornbeere": cluster("#b8242c", 2.8, 8),
    "erdbeerpflanze": cutting(True), "erdbeere": strawberry(), "samen-rotkohl": seeds("#5a3a44"), "rotkohl": cabbage(),
    "samen-klatschmohn": seeds("#4a4650"), "klatschmohn": poppy(), "samen-aster": seeds("#a08a68"), "aster": rays("#8a78e0", 22, 10, "#f0c030", 3), "samen-gartennelke": seeds("#2e2a30"), "gartennelke": carnation(), "samen-loewenzahn": rays("#f4f4f0", 20, 9, "#b0a890", 1.6, tint="#d8d8d4"), "loewenzahn": rays("#f4c81c", 26, 8.5, "#f8da50", 4),
    "samen-gaensebluemchen": seeds("#c8b898"), "gaensebluemchen": rays("#fafaf6", 20, 7.5, "#f4c820", 3, tint="#f0a8c0"), "samen-maedesuess": seeds("#b8a070"), "maedesuess": cloud("#f6f0dc"), "samen-weberkarde": seeds("#8a7458"), "weberkarde": teasel(), "damaszenerrosensteckling": cutting(False), "damaszenerrose": rose("#f08aac"), "rosensteckling": cutting(False), "rote-rose": rose("#a8142c"),
    "himbeermarmelade": jar("#c82c4c"), "erdbeermarmelade": jar("#d83a34", "#4f8a48"), "preiselbeerkompott": jar("#a81c2a", "#f0e8d8"), "quittengelee": jar("#e8923a", "#d8b84a"), "rosengelee": jar("#f08ab0", "#f4e0e8"), "pektin": jar("#e8dcb0", "#8a8577"), "rotkraut": bowl("#8a2a6a", "#c050a0"), "rote-gruetze": bowl("#b81c34", "#4a2048", dish="#e8e4da"),
    "heidelbeerkuchen": cake("#4a4a90"), "kirschkuchen": cake("#a81c30"), "nusskuchen": cake("#a8743c", "#c89858"), "marillenknoedel": dumplings(), "holundersaft": jug("#4a1c3c", "#2a1e34"), "schlehensaft": jug("#7a2438", "#3c4a78"), "weissdorntee": cup(), "olivenoel": jug("#b0b038", "#6a7a34"),
}
for key, img in things.items(): img.save(f"{sys.argv[1]}/{key}.png")
if len(sys.argv) > 2:
    from PIL import Image
    n = 13; sheet = Image.new("RGBA", (n * 74, (len(things) + n - 1) // n * 74), (58, 72, 52, 255))
    for i, img in enumerate(things.values()): sheet.alpha_composite(img.resize((64, 64), Image.NEAREST), (i % n * 74 + 5, i // n * 74 + 5))
    sheet.save(sys.argv[2])
