"""Icons of the animals by the wall and the brook (2 January 2027). python3 walls.py <out dir> [sheet.png]; needs Pillow."""
import math
import os
import re
import sys

s = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "wildlife.py")).read()
W = {"__file__": os.path.abspath(__file__), "__name__": "icons"}
exec(s[:re.search(r"^things = ", s, re.M).start()], W)
rgb, shade, new, disc, rect, line, outline, oval, bird = (W[k] for k in ("rgb", "shade", "new", "disc", "rect", "line", "outline", "oval", "bird"))
BLACK, WHITE = (17, 17, 17, 255), (255, 255, 255, 255)


def lizard(back, side, spots, throat=None):
    """From above, on the run: a long tail in a bow, four spread legs."""
    img = new(); px = img.load(); c = rgb(back)
    for k in range(16): disc(px, 2 + k * 0.8, 24 + math.sin(k / 15 * 3.1) * 5 - k * 0.35, 0.7 + k * 0.09, c)
    for (x, y, dx, dy) in ((13, 18, -4, -5), (15, 21, 3, 6), (20, 11, -5, -3), (23, 14, 6, 3)): line(px, x, y, x + dx, y + dy, shade(c, 0.85), 2); px[max(0, x + dx - 1), max(0, y + dy)] = px[min(31, x + dx + 1), min(31, y + dy)] = shade(c, 0.85)
    for k in range(13): disc(px, 13.5 + k * 0.75, 20 - k * 0.8, 3, c); px[int(15.5 + k * 0.75), int(22 - k * 0.8)] = px[int(11.8 + k * 0.75), int(18.3 - k * 0.8)] = rgb(side)
    oval(px, 25, 7.5, 3.6, 3.4, c)
    if throat: line(px, 25, 10, 28, 8, rgb(throat), 2)
    for k in range(7): px[int(14 + k * 1.5), int(19 - k * 1.6)] = rgb(spots)
    px[24, 5] = px[27, 8] = BLACK
    return outline(img)


def snake(c, dark, marks=True, shine=None):
    img = new(); px = img.load(); c = rgb(c)
    for k in range(70): a = k / 70 * 7.6; x, y = 3 + k * 0.33, 22 + math.sin(a) * 5.4 - k * 0.06; disc(px, x, y, 1.1 + min(1.8, k / 16), c, light=False); (marks and k % 7 < 2) and px.__setitem__((int(x), int(y)), rgb(dark)); shine and px.__setitem__((int(x), max(0, int(y - 1))), rgb(shine))
    oval(px, 27, 14, 3.8, 2.9, c); px[28, 13] = BLACK; line(px, 30, 15, 31, 16, rgb("#c83a2a")); marks and line(px, 24, 13, 26, 12, rgb(dark))
    return outline(img)


def crayfish():
    img = W["crayfish"](); px = img.load()
    for x in range(32):
        for y in range(32):
            r, g, b, a = px[x, y]
            if a and r > g + 18: m = (r + g + b) / 3; px[x, y] = (int(m * 1.02), int(m * 1.04), int(m * 0.78), 255)
    return img


def shrimp():
    img = new(); px = img.load(); c = rgb("#c89a5a")
    for k in range(13): a = -0.3 + k * 0.24; x, y = 15 + math.cos(a) * -9.5, 21 - math.sin(a) * 11; disc(px, x, y, 3.6 - abs(k - 5) * 0.22, shade(c, 1.1 if k % 2 else 0.88), light=False)
    for k in range(5): line(px, 9 + k * 3.4, 17 - (2 - abs(k - 2)) * 2, 11 + k * 2.6, 25, shade(c, 0.7))
    line(px, 6, 21, 1, 12, shade(c, 0.7)); line(px, 7, 20, 5, 10, shade(c, 0.7)); px[7, 20] = px[8, 20] = BLACK
    return outline(img)


def caddis():
    img = new(); px = img.load(); tones = ("#a8a292", "#7a7468", "#c8b890", "#8a6a4a", "#b8b4a8")
    for i in range(54): x, y = 3 + (i * 7) % 19, 13 + (i * 5) % 9; disc(px, x, y, 1.9, rgb(tones[i % 5]), light=False); px[int(x), int(y - 1)] = shade(rgb(tones[i % 5]), 1.3)
    rect(px, 22, 15, 25, 20, rgb("#d8b878")); oval(px, 27, 17, 2.8, 2.8, rgb("#5a3a24")); px[28, 16] = WHITE
    for (x, y) in ((23, 22), (25, 23), (27, 22)): line(px, x, 20, x + 2, y + 3, rgb("#4a2f1c"))
    return outline(img)


def demoiselle():
    img = new(); px = img.load()
    for (a, c) in ((-2.35, "#1f3a9a"), (-2.75, "#2a4ab8"), (-0.8, "#1f3a9a"), (-0.4, "#2a4ab8")):
        for k in range(14): disc(px, 15.5 + math.cos(a) * k, 13 + math.sin(a) * k * 0.9 + 2, 1.2 + math.sin(k / 13 * 3) * 2.2, rgb(c), light=False)
    line(px, 15, 12, 15, 29, rgb("#1f7a88"), 2); oval(px, 15.5, 12, 2.4, 3, rgb("#1a5a6a")); disc(px, 13.8, 8.6, 1.6, rgb("#143a48"), light=False); disc(px, 17.2, 8.6, 1.6, rgb("#143a48"), light=False)
    return outline(img)


def kingfisher():
    img = bird("#1f8ad0", "#e8802a", "#2a2624", head="#1f8ad0", cheek="#f0a050", wing="#1a7a98", bar="#58c8e8", legs="#d8482a"); px = img.load()
    line(px, 26, 11, 31, 13, rgb("#2a2624"), 2); rect(px, 17, 13, 18, 14, WHITE)
    return img


things = {"zauneidechse": lizard("#8a7448", "#6aa838", "#3a2c1c"), "mauereidechse": lizard("#7a6a52", "#b0a080", "#2f2620"), "smaragdeidechse": lizard("#4ab838", "#8ad858", "#2f7a28", "#3a9ad0"), "blindschleiche": snake("#b07a48", "#8a5a30", False, "#d8a878"), "schlingnatter": snake("#8f8070", "#4a3a2c"), "aeskulapnatter": snake("#8a8448", "#a8a468", False, "#b8b470"),
          "steinkrebs": crayfish(), "bachflohkrebs": shrimp(), "koecherfliege": caddis(), "prachtlibelle": demoiselle(), "gebirgsstelze": bird("#7a8490", "#f0dc40", "#2a2a2e", wing="#3a3a40", stripe="#f6f4ec", tail="#2a2a30", fork=True), "wasseramsel": bird("#4a3830", "#fafaf6", "#2a2624", head="#5a4030", up=True, legs="#3a3430"), "eisvogel": kingfisher()}
for key, img in things.items(): img.save(f"{sys.argv[1]}/{key}.png")
if len(sys.argv) > 2:
    from PIL import Image
    sheet = Image.new("RGBA", (7 * 74, 2 * 74), (58, 72, 52, 255))
    for i, img in enumerate(things.values()): sheet.alpha_composite(img.resize((64, 64), Image.NEAREST), (i % 7 * 74 + 5, i // 7 * 74 + 5))
    sheet.save(sys.argv[2])
