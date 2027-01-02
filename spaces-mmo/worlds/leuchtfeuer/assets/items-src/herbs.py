"""Icons of the kitchen herbs, their dishes and the ant hill (2 January 2027). python3 herbs.py <out dir> [sheet.png]; needs Pillow."""
import math
import os
import re
import sys

s = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "orchard.py")).read()
O = {"__file__": os.path.abspath(__file__), "__name__": "icons"}
exec(s[:re.search(r"^things = ", s, re.M).start()], O)
rgb, shade, new, disc, rect, outline, line, oval, blade, poly, seeds, jar, jug, bowl, cup = (O[k] for k in ("rgb", "shade", "new", "disc", "rect", "outline", "line", "oval", "blade", "poly", "seeds", "jar", "jug", "bowl", "cup"))


def bunch(c, style, flower=None):
    """A bunch of a herb, tied with a string; `style` how its leaves are."""
    img = new(); px = img.load(); c = rgb(c); dark = shade(c, 0.72)
    for k, (x, y) in enumerate(((5, 11), (10, 6), (16, 4), (22, 6), (27, 11))):
        line(px, 16, 28, x, y + 3, dark)
        t = lambda f: (16 + (x - 16) * f, 28 + (y - 28) * f)
        if style == "curly":
            for (dx, dy) in ((0, 0), (-3, 1), (3, 1), (-2, -3), (2, -3), (0, 4)): disc(px, x + dx * 0.9, y + dy + 1, 2.1, shade(c, 0.85 + ((dx + dy + k) % 3) * 0.16), light=False)
        elif style == "feather":
            for f in (0.45, 0.6, 0.75, 0.9, 1): (a, b) = t(f); line(px, a, b, a - 4, b - 3, c); line(px, a, b, a + 4, b - 3, shade(c, 1.2))
        elif style == "needle":
            for i in range(3, 11): (a, b) = t(i / 10); line(px, a, b, a - 3, b - 1, c); line(px, a, b, a + 3, b - 1, shade(c, 1.25))
        elif style == "small":
            for i in range(3, 11): (a, b) = t(i / 10); disc(px, a - 1.8, b, 1.2, c, light=False); disc(px, a + 1.8, b - 1, 1.2, shade(c, 1.2), light=False)
        elif style == "broad":
            for f in (0.55, 0.8, 1): (a, b) = t(f); oval(px, a - 2.6, b + 1, 2.8, 1.9, c); oval(px, a + 2.6, b, 2.8, 1.9, shade(c, 1.12))
        elif style == "lobed":
            blade(px, 16, 27, x, y, c, 2)
            for f in (0.5, 0.7, 0.9): (a, b) = t(f); disc(px, a - 2.4, b, 1.6, c, light=False); disc(px, a + 2.4, b, 1.6, shade(c, 1.12), light=False)
        if flower and k % 2 == 0: disc(px, x, y, 1.7, rgb(flower), light=False); px[int(x), int(y)] = shade(rgb(flower), 1.3)
    rect(px, 13, 23, 19, 24, rgb("#d8b878")); line(px, 19, 24, 22, 27, rgb("#d8b878"))
    return outline(img)


def sunflowerlike(c, eye):
    img = new(); px = img.load(); line(px, 16, 13, 16, 30, rgb("#4f7a3a"), 2); oval(px, 9, 23, 5.5, 3, rgb("#6a9a52")); oval(px, 23, 21, 5.5, 3, rgb("#5a8a46"))
    for i in range(26): a = i * math.tau / 26; line(px, 16, 11, 16 + math.cos(a) * 10, 11 + math.sin(a) * 9.5, shade(rgb(c), 0.9 + (i % 2) * 0.2))
    disc(px, 16, 11, 3.8, rgb(eye)); return outline(img)


def salt():
    img = jar("#eef0ea", "#8a6a44"); px = img.load()
    for i, (x, y) in enumerate(((12, 12), (15, 13), (19, 12), (11, 25), (14, 26), (18, 25), (20, 26), (16, 12), (21, 14))): px[x, y] = rgb(("#4f9a48", "#7a9a6a")[i % 2])
    return img


def loaf():
    img = new(); px = img.load(); c = rgb("#b87838"); oval(px, 16, 19, 13, 8.5, c)
    for x in (9, 15, 21): line(px, x, 13, x + 3, 20, rgb("#e8c890"), 2)
    for (x, y) in ((7, 17), (12, 23), (18, 22), (24, 19), (13, 13), (20, 14), (25, 22)): px[x, y] = rgb("#5a3a1c")
    return outline(img)


def fish():
    img = new(); px = img.load(); oval(px, 16, 22, 14.5, 7, rgb("#e8e8e4")); oval(px, 15, 20, 9.5, 4.6, rgb("#d8a058")); poly(px, [(23, 20), (29, 15), (29, 25)], rgb("#c08a48")); px[8, 19] = (20, 20, 20, 255)
    for x in (11, 15, 19): line(px, x, 17, x + 1, 23, rgb("#8a5a2c"))
    for (x, y) in ((10, 25), (14, 26), (19, 26), (23, 25)): line(px, x, y, x + 2, y - 3, rgb("#5aaa48"))
    return outline(img)


def anthill():
    img = new(); px = img.load(); c = rgb("#8a6238")
    for y in range(8, 29): h = 1.5 + (y - 8) ** 0.86 * 0.98; rect(px, max(1, round(16 - h)), y, min(30, round(16 + h)), y, shade(c, 1.12 if y < 15 else 0.9 if y > 24 else 1))
    for i in range(46): a, b = 4 + (i * 37) % 24, 12 + (i * 23) % 16; (px[a, b][3] and px[a + 1, b][3]) and line(px, a, b, a + 1 + i % 2, b - 1, rgb(("#b08850", "#5a3c20", "#c8a468")[i % 3]))
    for (x, y) in ((12, 16), (19, 20), (9, 24), (22, 26), (15, 23)): rect(px, x, y, x + 2, y, rgb("#3a1a12")); px[x - 1, y - 1] = px[x + 1, y + 1] = rgb("#a8402a")
    return outline(img)


H = {"petersilie": ("#4fa03c", "curly"), "thymian": ("#7a9a6a", "small", "#c8a0e0"), "majoran": ("#8ab07a", "small", "#f4f0ea"), "kerbel": ("#7ac058", "feather", "#fafaf4"), "liebstoeckel": ("#3a7a34", "lobed"), "basilikum": ("#4aa838", "broad"), "knoblauchsrauke": ("#62a84a", "broad", "#fafaf6"),
     "rucola": ("#4f9040", "lobed"), "dill": ("#8ab848", "feather", "#e8d840"), "bohnenkraut": ("#5a8a58", "needle", "#e8d0f0"), "pfefferminze": ("#2f8a50", "broad"), "zitronenminze": ("#8ac850", "broad"), "rosmarin": ("#4a7468", "needle", "#8aa0e8"), "koriander": ("#5cae44", "curly", "#f8eef4")}
SEED = {"petersilie": "#8a7a54", "thymian": "#6a4a34", "majoran": "#a8845a", "kerbel": "#3a342c", "liebstoeckel": "#b09458", "basilikum": "#26222a", "alant": "#8a6a44", "knoblauchsrauke": "#3e3428", "rucola": "#b08a54", "dill": "#a8905c", "bohnenkraut": "#4a3a30", "pfefferminze": "#5a4030", "zitronenminze": "#6a5034", "rosmarin": "#7a5a3a", "koriander": "#c8a868"}
things = {k: bunch(*v) for k, v in H.items()}
things["alant"] = sunflowerlike("#f0c020", "#c89020")
things |= {f"samen-{k}": seeds(c) for k, c in SEED.items()}
things |= {"kraeutersalz": salt(), "pesto": jar("#6aa03a", "#d8b878"), "kraeutersuppe": bowl("#8ab850", "#3f8a34"), "kartoffelsuppe": bowl("#e0b858", "#4f9a48", dish="#7a8a9a"), "rucolasalat": bowl("#5a9a42", "#d84a34", dish="#e8e0d0"), "dillfisch": fish(), "gewuerzbrot": loaf(), "minztee": cup(), "alanthonig": jar("#d8901c", "#f0c838"), "ameisenhuegel": anthill()}
for key, img in things.items(): img.save(f"{sys.argv[1]}/{key}.png")
if len(sys.argv) > 2:
    from PIL import Image
    n = 13; sheet = Image.new("RGBA", (n * 74, (len(things) + n - 1) // n * 74), (58, 72, 52, 255))
    for i, img in enumerate(things.values()): sheet.alpha_composite(img.resize((64, 64), Image.NEAREST), (i % n * 74 + 5, i // n * 74 + 5))
    sheet.save(sys.argv[2])
