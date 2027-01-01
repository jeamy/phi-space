"""Icons for the farm animals of 2027 (llama, horse, donkey, turkey, rabbit) and what they give. python3 farm.py <out dir> [sheet.png]; needs Pillow."""
import math
import os
import re
import sys

src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "fields.py")).read()
N = {"__file__": os.path.abspath(__file__), "__name__": "icons"}
exec(src[:re.search(r"^def cob\(", src, re.M).start()], N)
rgb, shade, new, disc, rect, outline, line, oval, blade = (N[k] for k in ("rgb", "shade", "new", "disc", "rect", "outline", "line", "oval", "blade"))
EYE = (0x17, 0x11, 0x1a, 255)


def legs(px, xs, top, c, hoof):
    for i, x in enumerate(xs): line(px, x, top, x, 28, c if i % 2 else shade(c, 0.8), 2); rect(px, x, 28, x + 1, 29, hoof)


def llama():
    img = new(); px = img.load(); c, w = rgb("#c89a68"), rgb("#f0e4cc")
    legs(px, (7, 10, 17, 20), 21, w, rgb("#4a3a2c"))
    oval(px, 13.5, 18, 8.5, 5.2, c)
    for (x, y) in ((8, 16), (12, 15), (16, 16), (10, 20), (15, 20), (19, 18)): oval(px, x, y, 2, 1.6, shade(c, 1.15), False)
    line(px, 20, 16, 22, 7, w, 4); line(px, 20, 17, 21, 12, c, 4)
    oval(px, 25, 7, 3.6, 2.4, w); px[28, 8] = EYE; px[25, 6] = EYE
    line(px, 22, 5, 22, 1, w, 2); line(px, 25, 4, 25, 1, w)
    line(px, 5, 16, 4, 19, shade(c, 0.85), 2)
    return outline(img)


def horse():
    img = new(); px = img.load(); c, m = rgb("#8a5230"), rgb("#33241c")
    legs(px, (7, 10, 18, 21), 20, c, m)
    oval(px, 14, 17, 9, 4.8, c)
    for i in range(6): line(px, 19 + i * 0.8, 15 - i * 1.6, 22 + i * 0.8, 17 - i * 1.6, c, 3)
    line(px, 24, 5, 28, 11, c, 4); rect(px, 28, 12, 30, 13, shade(c, 0.7))
    line(px, 24, 2, 24, 4, c, 2); px[26, 7] = EYE
    line(px, 22, 4, 17, 13, m, 2)
    line(px, 5, 15, 3, 18, m, 2); line(px, 3, 18, 4, 25, m, 2)
    line(px, 27, 6, 28, 10, rgb("#f0e8dc"))
    return outline(img)


def donkey():
    img = new(); px = img.load(); c, l, d = rgb("#8c8880"), rgb("#e4ddcf"), rgb("#3c3834")
    legs(px, (7, 10, 17, 20), 21, c, d)
    oval(px, 13.5, 18, 8.6, 4.8, c); oval(px, 13, 21, 6, 1.6, l, False)
    line(px, 19, 16, 22, 10, c, 4); oval(px, 25, 12, 4.2, 2.8, c); oval(px, 28, 13, 1.9, 1.9, l, False); px[29, 13] = d; px[25, 11] = EYE
    line(px, 21, 9, 19, 2, c, 2); line(px, 24, 9, 25, 2, c, 2); px[20, 4] = l; px[25, 4] = l
    line(px, 18, 14, 21, 9, d); line(px, 17, 14, 17, 18, d)
    line(px, 5, 17, 4, 23, c); rect(px, 3, 23, 5, 25, d)
    return outline(img)


def turkey():
    img = new(); px = img.load(); b, t = rgb("#4a3a34"), rgb("#8a5a3a")
    for i in range(9):
        a = math.pi * (0.62 + i * 0.085 + 0.02); x, y = 14 + math.cos(a) * 11, 17 - math.sin(a) * 13
        line(px, 14, 18, x, y, shade(t, 0.8 + (i % 2) * 0.35), 3); oval(px, x, y, 1.8, 1.8, rgb("#ecdcbc"), False)
    oval(px, 15, 20, 7.5, 6, b)
    for (x, y) in ((11, 19), (14, 21), (12, 23), (17, 23)): line(px, x, y, x + 2, y, rgb("#b8864a"))
    line(px, 20, 17, 23, 10, rgb("#6a8ab8"), 3); oval(px, 24, 8.5, 2.5, 2.3, rgb("#7a9ac8"))
    line(px, 27, 9, 29, 10, rgb("#e0b050"), 1); line(px, 26, 11, 25, 16, rgb("#cc3c34"), 2); px[25, 8] = EYE
    for x in (13, 17): line(px, x, 25, x, 29, rgb("#d08a60")); line(px, x - 1, 29, x + 2, 29, rgb("#d08a60"))
    return outline(img)


def rabbit():
    img = new(); px = img.load(); c, l = rgb("#b89878"), rgb("#f6eee2")
    oval(px, 13, 21, 8.5, 6.6, c); oval(px, 9, 24, 4.6, 3.8, shade(c, 1.1)); oval(px, 4.5, 21, 2.3, 2.3, l, False)
    oval(px, 22, 17, 4.8, 4.2, c); oval(px, 25, 19, 2, 1.6, l, False); px[26, 18] = rgb("#d88a8a"); px[23, 16] = EYE
    line(px, 19, 13, 16, 4, c, 3); line(px, 23, 13, 23, 3, c, 3); line(px, 18, 11, 17, 6, rgb("#e8b4a4")); line(px, 24, 11, 24, 5, rgb("#e8b4a4"))
    oval(px, 19, 27, 3.2, 1.5, l, False); oval(px, 9, 28, 4, 1.5, l, False)
    return outline(img)


def dung():
    img = new(); px = img.load(); c = rgb("#6a4a2c"); s = rgb("#d8b45a")
    for (x, y, r) in ((9, 24, 5), (22, 24, 5), (16, 24, 6), (12, 18, 5), (19, 18, 5), (16, 12, 4)): oval(px, x, y, r, r * 0.8, c)
    for (x, y, a, b) in ((7, 22, 12, 20), (15, 25, 21, 23), (14, 16, 18, 13), (20, 20, 25, 23), (10, 27, 15, 28), (17, 17, 21, 15)): line(px, x, y, a, b, s)
    return outline(img)


def wool():
    img = new(); px = img.load(); c = rgb("#d4a878")
    oval(px, 16, 18, 11, 9.5, c)
    for k in range(-3, 4): line(px, 16 + k * 3 - 3, 11 + abs(k), 16 + k * 3 + 2, 25 - abs(k), shade(c, 0.82 if k % 2 else 1.14))
    line(px, 25, 23, 29, 28, c, 2); line(px, 29, 28, 24, 30, c)
    return outline(img)


def meat(c, fat):
    img = new(); px = img.load()
    oval(px, 14, 15, 9.5, 7.5, c); oval(px, 12, 14, 4, 3, shade(c, 1.2), False)
    line(px, 21, 20, 26, 26, fat, 3); disc(px, 27, 25, 2, fat); disc(px, 25, 28, 2, fat)
    return outline(img)


def roast(c, small=False):
    img = new(); px = img.load()
    oval(px, 16, 26, 14, 3.4, rgb("#d8d4c8")); oval(px, 16, 25, 11, 2.2, rgb("#f2efe6"), False)
    r = 7 if small else 9.5
    oval(px, 15, 25 - r * 0.85, r, r * 0.78, c); oval(px, 13, 21 - r * 0.8, r * 0.4, r * 0.25, shade(c, 1.35), False)
    line(px, 15 + r * 0.6, 22, 27, 18, shade(c, 0.9), 3); disc(px, 28, 17.5, 1.8, rgb("#f2efe6"))
    for x in (4, 7, 24): blade(px, x, 26, x - 1, 21, rgb("#4f9a48"), 2)
    return outline(img)


def poncho(cloth="#e6dcc4"):
    img = new(); px = img.load(); c = rgb(cloth)
    for y in range(7, 27):
        w = 4 + (y - 7) * 0.62
        line(px, 16 - w, y, 16 + w, y, shade(c, 1.08 if y < 12 else 0.96))
    for y, k in ((14, "#a8702c"), (18, "#8a4a34"), (22, "#a8702c")):
        w = 4 + (y - 7) * 0.62
        line(px, 16 - w, y, 16 + w, y, rgb(k))
        for x in range(int(18 - w), int(16 + w), 4): px[x, y + 1] = rgb(k)
    for y in range(7, 13): line(px, 16 - (13 - y) * 0.5, y, 16 + (13 - y) * 0.5, y, (0x4a, 0x3a, 0x30, 255))
    for x in range(5, 29, 2): line(px, x, 27, x, 29, shade(c, 0.9))
    return outline(img)


def jumper(cloth="#e6dcc4"):
    img = new(); px = img.load(); c = rgb(cloth)
    rect(px, 9, 8, 22, 27, c)
    for s in (-1, 1): line(px, 15 + s * 6, 9, 15 + s * 11, 23, shade(c, 0.94), 4)
    for x in range(10, 22, 3): line(px, x, 11, x, 24, shade(c, 0.85))
    rect(px, 9, 25, 22, 27, shade(c, 0.8)); rect(px, 12, 5, 19, 9, shade(c, 0.88)); rect(px, 14, 6, 17, 7, (0x4a, 0x3a, 0x30, 255))
    return outline(img)


things = {"lama": llama(), "pferd": horse(), "esel": donkey(), "truthahn": turkey(), "kaninchen": rabbit(), "mist": dung(), "lamawolle": wool(),
          "truthahnfleisch": meat(rgb("#d88a7c"), rgb("#f0e0cc")), "kaninchenfleisch": meat(rgb("#c87a78"), rgb("#f0e0cc")), "truthahnbraten": roast(rgb("#b06a2c")), "kaninchenbraten": roast(rgb("#9a5a30"), True),
          "poncho": poncho(), "lamapullover": jumper()}
for key, img in things.items(): img.save(f"{sys.argv[1]}/{key}.png")
# dyed, in the world's colours (world.ts clothes.colours)
for dye, cloth in {"blau": "#3f6fb0", "rot": "#b5402f", "gelb": "#e0b63a", "gruen": "#4f8f4a", "orange": "#d9782c", "violett": "#7f5aa6"}.items():
    poncho(cloth).save(f"{sys.argv[1]}/poncho-{dye}.png"); jumper(cloth).save(f"{sys.argv[1]}/lamapullover-{dye}.png")
if len(sys.argv) > 2:
    from PIL import Image
    sheet = Image.new("RGBA", (7 * 110, 220), (58, 72, 52, 255))
    for i, img in enumerate(things.values()): sheet.alpha_composite(img.resize((96, 96), Image.NEAREST), (i % 7 * 110 + 7, i // 7 * 110 + 7))
    sheet.save(sys.argv[2])
