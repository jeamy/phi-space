"""Icons of the crops, the green manure and the dishes of 2027 (docs/naturliste-2026-12-31.en.md). python3 fields.py <out dir>; needs Pillow."""
import math
import os
import re
import sys

src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "islands.py")).read()
N = {"__file__": os.path.abspath(__file__), "__name__": "icons"}
exec(src[:re.search(r"^def salt\(", src, re.M).start()], N)
rgb, shade, new, disc, rect, outline, line, oval, blade, poly = (N[k] for k in ("rgb", "shade", "new", "disc", "rect", "outline", "line", "oval", "blade", "poly"))
seeds = N["N"]["seeds"]
GREEN, GREEND, GREENL = rgb("#4f9a48"), rgb("#2f6a34"), rgb("#86c86a")
EYE, WHITE = (17, 17, 17, 255), (255, 255, 255, 255)


def cob():
    img = new(); px = img.load(); c = rgb("#f0c030")
    oval(px, 16, 13, 5.5, 11, c)
    for y in range(3, 24, 3):
        for x in range(11, 22, 3):
            if px[x, y][3]: px[x, y] = shade(c, 0.75); px[x, y + 1] = shade(c, 1.2)
    for s in (-1, 1): poly(px, [(16, 30), (16 + s * 2, 15), (16 + s * 9, 9), (16 + s * 8, 24)], GREEN if s > 0 else GREEND)
    line(px, 16, 29, 16, 31, GREENL, 3)
    return outline(img)


def heap(c, size=1.4, n=34, stripe=None):
    img = new(); px = img.load(); c = rgb(c)
    for i in range(n):
        a = i * 2.4; r = math.sqrt(i / n); x, y = 16 + math.cos(a) * r * 11, 21 + math.sin(a) * r * 6 - (1 - r) * 7
        if size > 2: oval(px, x, y, size * 1.25, size, shade(c, 0.86 + (i % 4) * 0.09))
        else: disc(px, x, y, size, shade(c, 0.8 + (i % 4) * 0.13), light=False)
        if stripe: line(px, x - 1.5, y, x + 1.5, y, rgb(stripe))
    return outline(img)


def podded(pod, bean, n=3):
    img = new(); px = img.load(); c, b = rgb(pod), rgb(bean)
    for i in range(41): t = i / 40; x, y = 5 + t * 22, 22 - math.sin(t * math.pi) * 3 - t * 10; disc(px, x, y, 4.6 * math.sin(0.25 + t * 2.7), c, light=False)
    for i in range(n): t = (i + 0.8) / (n + 0.6); oval(px, 5 + t * 22, 22 - math.sin(t * math.pi) * 3 - t * 10, 3, 2.7, b)
    line(px, 27, 11, 29, 7, GREEND, 2)
    for (x, y) in ((8, 28), (14, 27)): oval(px, x, y, 3, 2.3, b)
    return outline(img)


def tuber():
    img = new(); px = img.load(); c = rgb("#c89a78")
    for (x, y, r) in ((14, 18, 8), (21, 13, 5.5), (8, 23, 4.5), (20, 23, 5), (11, 11, 3.6)): oval(px, x, y, r, r * 0.9, c)
    for (x, y) in ((12, 17), (18, 20), (21, 11), (8, 23), (15, 13)): line(px, x - 1, y, x + 1, y, shade(c, 0.6))
    return outline(img)


def jug(c, label):
    img = new(); px = img.load(); g, c = rgb("#dfeaf0"), rgb(c)
    rect(px, 13, 3, 18, 6, rgb("#a8743c")); rect(px, 13, 6, 18, 11, g); oval(px, 15.5, 20, 9, 9.5, g); oval(px, 15.5, 21, 7.6, 7.8, c)
    rect(px, 11, 18, 20, 24, rgb("#f6efdc")); disc(px, 15.5, 21, 2.4, rgb(label), light=False)
    for a in range(-70, 71, 10): px[min(31, round(24 + math.cos(math.radians(a)) * 4)), round(15 + math.sin(math.radians(a)) * 5)] = shade(g, 0.8)
    line(px, 10, 15, 10, 20, WHITE)
    return outline(img)


def bowl(c, top, dots=True, dish="#b8563c"):
    img = new(); px = img.load(); b, c = rgb(dish), rgb(c)
    for y in range(17, 29): h = 13 * math.sqrt(max(0, 1 - ((y - 16) / 13) ** 2)); rect(px, round(16 - h), y, round(16 + h), y, shade(b, 1.15 if y < 20 else 0.85 if y > 25 else 1))
    oval(px, 16, 17, 13, 5, shade(b, 1.25), False); oval(px, 16, 16.5, 11, 4, c, False); oval(px, 14, 15.5, 6, 2, shade(c, 1.15), False)
    if dots:
        for (x, y) in ((11, 16), (17, 15), (21, 17), (15, 18)): disc(px, x, y, 1.1, rgb(top), light=False)
    else: [disc(px, 16 + math.cos(k * 0.5) * k * 0.35, 16.5 + math.sin(k * 0.5) * k * 0.13, 0.8, rgb(top), light=False) for k in range(20)]
    for x in (11, 17): line(px, x, 9, x + 1, 5, rgb("#d8dce0")); line(px, x + 1, 5, x, 2, rgb("#d8dce0"))
    return outline(img)


def fritters():
    img = new(); px = img.load(); oval(px, 16, 23, 14, 6, rgb("#dfe6ec")); oval(px, 16, 22, 11, 4, rgb("#f6fafc"), False)
    for (x, y) in ((10, 20), (21, 20), (16, 15)): oval(px, x, y, 6, 3.8, rgb("#b8822e")); disc(px, x - 2, y - 1, 1, rgb("#e0b050"), light=False); disc(px, x + 2, y, 0.9, GREEN, light=False)
    return outline(img)


def tofu():
    img = new(); px = img.load(); c = rgb("#f6f2e4")
    poly(px, [(4, 14), (16, 8), (28, 14), (16, 20)], shade(c, 1.05)); poly(px, [(4, 14), (16, 20), (16, 29), (4, 23)], shade(c, 0.9)); poly(px, [(28, 14), (16, 20), (16, 29), (28, 23)], shade(c, 0.78))
    for (x, y) in ((9, 20), (12, 24), (21, 23), (24, 19), (16, 13)): px[x, y] = shade(c, 0.68)
    return outline(img)


def cup():
    img = new(); px = img.load(); c = rgb("#e8ddc8"); oval(px, 15, 27, 13, 3.4, shade(c, 0.9))
    for y in range(13, 27): h = 9 - max(0, y - 21) * 0.8; rect(px, round(15 - h), y, round(15 + h), y, shade(c, 1.08 if y < 17 else 1))
    oval(px, 15, 13, 9, 3.4, shade(c, 1.15), False); oval(px, 15, 13, 7.4, 2.4, rgb("#4a2c18"), False)
    for a in range(-80, 81, 8): disc(px, 24 + math.cos(math.radians(a)) * 4, 18 + math.sin(math.radians(a)) * 4, 1, c, light=False)
    for x in (12, 18): line(px, x, 8, x + 1, 5, rgb("#d8dce0")); line(px, x + 1, 5, x, 2, rgb("#d8dce0"))
    return outline(img)


def plant(c, form):
    """A green manure plant in flower: heads (clover), curls (phacelia), crosses (mustard), peas (vetch), stars."""
    img = new(); px = img.load(); c = rgb(c)
    for (x, h) in ((16, 9), (8, 14), (24, 13)):
        line(px, x, h, 16 + (x - 16) * 0.25, 30, GREEN, 2)
        for s in (-1, 1):
            y = h + 9
            if form == "clover": [oval(px, x * 0.6 + 6.4 + s * 4 + math.cos(k * 2.1) * 2, y + 2 + math.sin(k * 2.1) * 1.8, 1.9, 1.7, GREENL if s > 0 else GREEN, False) for k in range(3)]
            elif form == "vetch": [oval(px, x * 0.6 + 6.4 + s * (2 + k * 2.4), y + k * 0.6, 1.5, 1.1, GREENL, False) for k in range(3)]
            else: blade(px, x * 0.6 + 6.4, y + 4, x * 0.6 + 6.4 + s * 6, y + 1, GREEND)
    for (x, h) in ((16, 9), (8, 14), (24, 13)):
        if form == "clover": oval(px, x, h - 1, 3.7, 4.6, c); [px.__setitem__((int(x + dx), int(h + dy)), shade(c, 1.35)) for dx, dy in ((-2, -2), (1, -4), (1, 0), (-1, 1))]
        elif form == "vetch": [oval(px, x + (1.6 if k % 2 else -1.6), h - 3 + k * 2.2, 2.5, 1.7, shade(c, 1.1 if k % 2 else 0.9), False) for k in range(4)]
        elif form == "curl": [disc(px, x + math.cos(k * 0.55) * (5 - k * 0.36), h - 1 + math.sin(k * 0.55) * (5 - k * 0.36), 1.5, shade(c, 0.85 + (k % 3) * 0.17), light=False) for k in range(12)]
        elif form == "star": [disc(px, x + math.cos(k * 1.05) * 3, h + math.sin(k * 1.05) * 3, 1.8, c, light=False) for k in range(6)]; disc(px, x, h, 1.7, rgb("#a86a1c"), light=False)
        elif form == "cross": [[disc(px, x + ox + math.cos(k * 1.57) * 1.7, h + oy + math.sin(k * 1.57) * 1.7, 1.2, c, light=False) for k in range(4)] + [px.__setitem__((int(x + ox), int(h + oy)), shade(c, 0.6))] for ox, oy in ((0, -3), (-3, 1), (3, 1))]
    return outline(img)


FORM = {"phacelia": "curl", "buchweizen": "star", "ramtillkraut": "star", "oellein": "star", "saatwicke": "vetch", "winterwicke": "vetch", "wintererbse": "vetch", "oelrettich": "cross", "gelbsenf": "cross"}
GREENS = (("phacelia", "#8a7ae0"), ("buchweizen", "#f6dfe4"), ("ramtillkraut", "#f2c830"), ("oellein", "#7a9ae0"), ("alexandrinerklee", "#f0ecd0"), ("perserklee", "#e8a0c8"), ("saatwicke", "#b868c0"), ("inkarnatklee", "#d82a3a"), ("winterwicke", "#7a4ab8"),
          ("wintererbse", "#d88ac0"), ("oelrettich", "#e8dcf4"), ("gelbsenf", "#f0dc2a"))
out = sys.argv[1]
A = {"mais": cob(), "hirse": heap("#e0b248", 1.2, 60), "sonnenblumenkerne": heap("#46403a", 2.1, 18, "#e8e0d0"), "rapssamen": heap("#3a3238", 1.3, 54), "kuerbiskerne": heap("#6a8a42", 2.3, 18), "lupine": podded("#8aa060", "#f4e8b8"), "kichererbse": heap("#d8b878", 2.4, 20),
     "ackerbohne": podded("#6a9a48", "#b0c878"), "sojabohne": podded("#b0a468", "#ecdca0", 4), "topinambur": tuber(), "sonnenblumenoel": jug("#f2c82e", "#f0a820"), "rapsoel": jug("#e0a818", "#f0e030"), "kuerbiskernoel": jug("#24421e", "#e8862a"),
     "polenta": bowl("#f2c640", "#4f9a48"), "hirsebrei": bowl("#f0dca0", "#c03048", dish="#4a78a8"), "hummus": bowl("#dcb87c", "#e0a020", False, "#5a8a6a"), "bohnenpuffer": fritters(), "tofu": tofu(), "topinambursuppe": bowl("#e4d0a0", "#24421e", False, "#6a5a8a"), "lupinenkaffee": cup()}
for k, c in GREENS: A[k] = plant(c, FORM.get(k, "clover")); A["samen-" + k] = seeds(c)
for key, img in A.items(): img.save(f"{out}/{key}.png")
