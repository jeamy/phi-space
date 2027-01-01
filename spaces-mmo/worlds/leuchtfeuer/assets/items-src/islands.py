"""Icons of the treasures and the rare animals of the islands (docs/naturliste-2026-12-31.en.md). python3 islands.py <out dir>; needs Pillow."""
import math
import os
import re
import sys

src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "newyear.py")).read()
N = {"__file__": os.path.abspath(__file__), "__name__": "icons"}
exec(src[:re.search(r"^def bulb\(", src, re.M).start()], N)
rgb, shade, new, disc, rect, outline, line, oval, blade = (N[k] for k in ("rgb", "shade", "new", "disc", "rect", "outline", "line", "oval", "blade"))
EYE, WHITE, DARK = (17, 17, 17, 255), (255, 255, 255, 255), rgb("#1c1e24")


def poly(px, pts, col):
    for y in range(32):
        xs = []
        for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
            if (y0 <= y + 0.5) != (y1 <= y + 0.5): xs.append(x0 + (y + 0.5 - y0) * (x1 - x0) / (y1 - y0))
        xs.sort()
        for a, b in zip(xs[::2], xs[1::2]):
            for x in range(max(0, round(a)), min(32, round(b))): px[x, y] = col


def salt():
    img = new(); px = img.load()
    for i, c in enumerate(("#ffffff", "#f4b8d0", "#b8dcf4", "#ffffff", "#f4b8d0", "#b8dcf4")):
        a = i * math.pi / 3 - math.pi / 2; x, y = 16 + math.cos(a) * 12, 16 + math.sin(a) * 12; n = a + math.pi / 2
        mx, my = 16 + math.cos(a) * 6, 16 + math.sin(a) * 6
        poly(px, [(16, 16), (mx + math.cos(n) * 4, my + math.sin(n) * 4), (x, y), (mx - math.cos(n) * 4, my - math.sin(n) * 4)], rgb(c)); poly(px, [(16, 16), (mx + math.cos(n) * 4, my + math.sin(n) * 4), (x, y)], shade(rgb(c), 0.86))
    disc(px, 16, 16, 2.4, rgb("#fff4b8"), light=False)
    return outline(img)


def ammonite():
    img = new(); px = img.load(); c = rgb("#b8935c")
    for i in range(0, 1000):
        t = i / 1000 * 5.2 * math.pi; r = 0.9 + t * 0.68; w = 0.8 + t * 0.19; x, y = 16 + math.cos(t) * r, 16 + math.sin(t) * r
        disc(px, x, y, w, shade(c, 0.78 if int(t * 3.2) % 2 else 1.12), light=False)
    for i in range(0, 700):
        t = i / 700 * 4.9 * math.pi; r = 0.2 + t * 0.66; x, y = round(16 + math.cos(t) * (r - 0.9)), round(16 + math.sin(t) * (r - 0.9))
        if 0 <= x < 32 and 0 <= y < 32 and t > 3: px[x, y] = rgb("#6a4e2c")
    return outline(img)


def malachite():
    img = new(); px = img.load(); poly(px, [(5, 20), (8, 9), (17, 4), (26, 9), (29, 20), (22, 28), (10, 28)], rgb("#1f7a50"))
    for x in range(32):
        for y in range(32):
            if px[x, y][3]:
                d = math.hypot(x - 13, (y - 15) * 1.15); px[x, y] = rgb(("#1f7a50", "#2f9a68", "#63c896", "#2a8a5c")[int(d / 1.7) % 4])
    return outline(img)


def pearl():
    img = new(); px = img.load(); oval(px, 16, 22, 14, 7.5, rgb("#d8c8c0")); oval(px, 16, 20.5, 11, 4.8, rgb("#f4ecea"), False)
    for x in range(5, 29, 4): line(px, x, 27, 16 + (x - 16) * 0.7, 23, rgb("#a89890"))
    disc(px, 16, 15, 7.5, rgb("#2c2a3a"), light=False); disc(px, 14, 12.5, 3.2, rgb("#4a6a70"), light=False); disc(px, 19, 17, 2.6, rgb("#5a4478"), light=False); disc(px, 13.5, 11.5, 1.4, rgb("#d8f0ec"), light=False)
    return outline(img)


def coin(c, mark):
    img = new(); px = img.load(); c = rgb(c); disc(px, 16, 16, 13, shade(c, 0.72), light=False); disc(px, 15.5, 15.5, 12, c, light=False); disc(px, 16, 16, 9.5, shade(c, 0.86), light=False)
    if mark == "ship": poly(px, [(9, 18), (23, 18), (20, 22), (12, 22)], shade(c, 1.25)); line(px, 16, 8, 16, 18, shade(c, 1.25)); poly(px, [(17, 9), (22, 16), (17, 16)], shade(c, 1.25))
    else: [line(px, 16, 16, 16 + math.cos(i * math.pi / 4) * 7, 16 + math.sin(i * math.pi / 4) * 7, shade(c, 1.25)) for i in range(8)]; disc(px, 16, 16, 3.6, shade(c, 1.3), light=False)
    line(px, 7, 9, 10, 6, shade(c, 1.5))
    return outline(img)


def oak():
    img = new(); px = img.load(); c = rgb("#3a2e26")
    poly(px, [(2, 21), (22, 7), (29, 14), (9, 28)], c)
    for k in range(4): line(px, 4 + k * 1.8, 21 + k * 1.7, 22 + k * 1.8, 8.5 + k * 1.7, shade(c, (1.5, 0.7, 1.3, 0.6)[k]))
    oval(px, 25.5, 10.5, 4, 5, rgb("#6a5442"), False); oval(px, 25.5, 10.5, 2, 2.8, rgb("#4a382c"), False); line(px, 12, 14, 9, 8, c, 3)
    return outline(img)


def gem(c, pts, facets):
    img = new(); px = img.load(); c = rgb(c); poly(px, pts, c)
    for (f, k) in facets: poly(px, f, shade(c, k))
    return outline(img)


def amethyst():
    img = new(); px = img.load(); oval(px, 16, 27, 13, 4, rgb("#6a6470")); c = rgb("#9a5ad0")
    for (x, b, h, w, lean) in ((8, 27, 13, 3, -3), (24, 27, 14, 3, 3), (12, 28, 18, 3.4, -1), (20, 28, 20, 3.6, 1), (16, 28, 25, 4, 0)):
        t = b - h; poly(px, [(x - w, b), (x - w + lean, t + 5), (x + lean, t), (x + w + lean, t + 5), (x + w, b)], c); poly(px, [(x, b), (x + lean, t), (x + w + lean, t + 5), (x + w, b)], shade(c, 0.72)); line(px, x - w + 1 + lean, t + 6, x - w + 1, b - 2, shade(c, 1.45))
    return outline(img)


def shell():
    img = new(); px = img.load(); c = rgb("#3f94e0")
    for x in range(32):
        for y in range(32):
            u, v = (x + 0.5 - 16), (y + 0.5 - 16); a = -0.75; p, q = u * math.cos(a) - v * math.sin(a), u * math.sin(a) + v * math.cos(a)
            w = 7.5 * math.sqrt(max(0, 1 - (p / 14) ** 2)) * (1 + p * 0.022)
            if abs(p) < 14 and abs(q) < w: d = math.hypot(p + 13, q * 1.4); px[x, y] = shade(c, (1.35, 1.05, 1.2, 0.85)[int(d / 2.6) % 4])
    line(px, 11, 15, 15, 10, WHITE)
    return outline(img)


def bird(back, breast, leg):
    img = new(); px = img.load(); return img, px, rgb(back), rgb(breast), rgb(leg)


def hoopoe():
    img, px, c, b, g = bird("#dc9a60", "#e8b080", "#5a4a40")
    for i in range(5): x, y = 15 - i * 2.2, 2 + i * 1.3; line(px, 17, 9, x, y, c, 2); rect(px, round(x), round(y), round(x) + 1, round(y) + 1, DARK)
    oval(px, 14, 19, 7, 6, c); disc(px, 18, 11, 4, c); line(px, 21, 11, 29, 14, DARK); px[19, 10] = EYE
    for k in range(4): line(px, 6 + k * 2.5, 17 + k, 9 + k * 2.5, 23 - k * 0.3, DARK if k % 2 == 0 else WHITE, 2)
    line(px, 8, 20, 2, 25, DARK, 3); line(px, 14, 25, 13, 30, g); line(px, 17, 25, 18, 30, g)
    return outline(img)


def puffin():
    img, px, c, b, g = bird("#1c1e24", "#f6f4ee", "#e8722a")
    oval(px, 14, 19, 8, 9.5, c); oval(px, 16.5, 20, 5.8, 8, b); disc(px, 16, 8, 5.5, c); disc(px, 17.5, 8.5, 4, rgb("#e8e6e0")); px[18, 7] = EYE; px[18, 8] = EYE
    poly(px, [(21, 4), (29, 9), (21, 13)], rgb("#e8622a")); rect(px, 21, 5, 22, 12, rgb("#3a5a78")); rect(px, 23, 6, 23, 11, rgb("#f0c848"))
    line(px, 12, 28, 10, 30, g, 2); line(px, 18, 28, 20, 30, g, 2); rect(px, 9, 30, 13, 30, g); rect(px, 17, 30, 22, 30, g)
    return outline(img)


def barnowl():
    img, px, c, b, g = bird("#d8a45c", "#f8f2e4", "#e8dcc0")
    oval(px, 16, 20, 8, 10, c); oval(px, 16, 21, 5, 8.5, b); oval(px, 16, 10, 8.5, 7.5, c)
    oval(px, 12.8, 10, 4.4, 5, WHITE, False); oval(px, 19.2, 10, 4.4, 5, WHITE, False); poly(px, [(10, 12), (22, 12), (16, 17)], WHITE)
    for x in (13, 19): rect(px, x - 1, 9, x, 10, EYE)
    line(px, 16, 11, 16, 14, rgb("#d8a888"), 2)
    for (x, y) in ((14, 19), (17, 21), (15, 24), (18, 25)): px[x, y] = rgb("#a87c48")
    line(px, 13, 29, 12, 30, g, 2); line(px, 18, 29, 19, 30, g, 2)
    return outline(img)


def turtle():
    img = new(); px = img.load(); s, c = rgb("#a8834c"), rgb("#8a5a30")
    for (x0, y0, x1, y1) in ((9, 11, 2, 8), (22, 11, 29, 8), (10, 24, 6, 29), (21, 24, 25, 29)): line(px, x0, y0, x1, y1, s, 4)
    disc(px, 15.5, 5, 3.6, s); px[14, 4] = px[17, 4] = EYE
    oval(px, 15.5, 17.5, 10, 11, c)
    for (x, y) in ((15.5, 11), (15.5, 17), (15.5, 23), (10, 14), (21, 14), (10, 20.5), (21, 20.5)): disc(px, x, y, 2.5, rgb("#b87c44"), light=False); disc(px, x, y, 1.3, rgb("#d09a5c"), light=False)
    return outline(img)


def lynx():
    img = new(); px = img.load(); c = rgb("#bd8d5a")
    for s in (-1, 1):
        poly(px, [(16 + s * 10, 13), (16 + s * 9, 3), (16 + s * 2, 9)], c); line(px, 16 + s * 9, 4, 16 + s * 10, 0, DARK, 2)
        poly(px, [(16 + s * 8, 17), (16 + s * 13, 25), (16 + s * 4, 24)], rgb("#f0e4cc"))
    oval(px, 16, 16, 10, 9, c); oval(px, 16, 21, 6, 4.6, rgb("#f8f0e0"), False)
    for s in (-1, 1): oval(px, 16 + s * 4.5, 14.5, 2.2, 1.7, rgb("#e8c034"), False); px[15 + (s > 0) * 1 + s * 4, 14] = EYE; line(px, 16 + s * 3, 8, 16 + s * 4, 11, rgb("#6a4a30")); px[16 + s * 8, 17] = px[16 + s * 7, 12] = rgb("#5a3e28")
    rect(px, 15, 18, 17, 19, rgb("#b0605a")); line(px, 16, 20, 13, 22, EYE); line(px, 16, 20, 19, 22, EYE)
    return outline(img)


def seal():
    img = new(); px = img.load(); c = rgb("#f4f2ec")
    oval(px, 13, 22, 12, 6.5, c); line(px, 3, 23, 1, 17, rgb("#dcd8cc"), 3); disc(px, 22, 14, 7.6, c)
    rect(px, 20, 12, 21, 14, EYE); rect(px, 26, 12, 27, 14, EYE); px[20, 12] = px[26, 12] = WHITE; rect(px, 23, 16, 24, 16, EYE)
    for (x0, x1) in ((19, 14), (27, 31)): line(px, x0, 17, x1, 18, rgb("#a8a49a"))
    oval(px, 18, 26, 4.5, 2, rgb("#dcd8cc"))
    return outline(img)


def salamander():
    img = new(); px = img.load(); y = rgb("#f6cc1e")
    P = [(4 + i * 0.5, 18.5 - 6.5 * math.sin(i / 48 * math.pi * 1.5)) for i in range(49)]
    for (a, b) in ((18, 1), (34, 1)):
        x, v = P[a]; line(px, x, v, x - 3, v + 6, DARK, 2); line(px, x, v, x + 3, v - 6, DARK, 2)
    for i, (x, v) in enumerate(P): disc(px, x, v, 0.8 + min(i, 20) * 0.13 + (0.8 if i > 42 else 0), DARK, light=False)
    for i in range(8, 46, 6): x, v = P[i]; disc(px, x, v - 0.6, 1.3, y, light=False)
    px[27, round(P[46][1]) - 2] = WHITE
    return outline(img)


def seahorse():
    img = new(); px = img.load(); c = rgb("#eda03e")
    for i in range(60): t = i / 60; a = 0.3 + t * 7.2; r = 4.6 * (1 - t); disc(px, 13 + math.cos(a) * r, 25 + math.sin(a) * r, 1.3 - t * 0.5, shade(c, 0.85), light=False)
    for (x, y, r) in ((17.5, 23, 2.6), (19, 20, 3.8), (18.6, 16, 4.6), (16.5, 12, 3.6)): disc(px, x, y, r, c, light=False)
    disc(px, 15.5, 7.5, 4.2, c, light=False); line(px, 13, 8.5, 6, 10.5, c, 2); rect(px, 14, 6, 15, 7, EYE)
    for x in (14, 17, 20): line(px, x, 4, x + 1, 1, rgb("#f8d080"))
    for k in range(5): line(px, 15, 13 + k * 2.4, 21, 12.4 + k * 2.4, shade(c, 0.78))
    poly(px, [(22, 13), (28, 11), (27, 18), (22, 19)], rgb("#f8dca0"))
    return outline(img)


out = sys.argv[1]
garnet = gem("#a81e34", [(16, 2), (27, 9), (27, 22), (16, 30), (5, 22), (5, 9)], [([(16, 2), (27, 9), (21, 12), (16, 9)], 1.35), ([(16, 2), (5, 9), (11, 12), (16, 9)], 1.6), ([(5, 9), (11, 12), (11, 20), (5, 22)], 1.15), ([(27, 9), (21, 12), (21, 20), (27, 22)], 0.8), ([(16, 30), (5, 22), (11, 20), (16, 23)], 0.75), ([(16, 30), (27, 22), (21, 20), (16, 23)], 0.55)])
for key, img in {"salzblume": salt(), "ammonit": ammonite(), "malachit": malachite(), "schwarze-perle": pearl(), "silbertaler": coin("#b4bcc4", "ship"), "goldtaler": coin("#f0bc2c", "sun"), "mooreiche": oak(), "granat": garnet, "amethyst": amethyst(),
                 "himmelsmuschel": shell(), "wiedehopf": hoopoe(), "papageitaucher": puffin(), "schleiereule": barnowl(), "meeresschildkroete": turtle(), "luchs": lynx(), "kegelrobbe": seal(), "feuersalamander": salamander(), "seepferdchen": seahorse()}.items():
    img.save(f"{out}/{key}.png")
