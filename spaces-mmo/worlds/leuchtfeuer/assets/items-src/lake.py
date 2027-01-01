"""Icons of the birds of the reed lake (world 83) and the reed of its banks. python3 lake.py <assets dir> [sheet.png]; needs Pillow."""
import os
import re
import sys

src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "meadow.py")).read()
N = {"__file__": os.path.abspath(__file__), "__name__": "icons"}
exec(src[:re.search(r"^out = sys", src, re.M).start()], N)
rgb, shade, new, disc, rect, line, oval, outline, songbird = (N[k] for k in ("rgb", "shade", "new", "disc", "rect", "line", "oval", "outline", "songbird"))
EYE = (17, 17, 17, 255)


def water(px):
    for x in range(3, 30): px[x, 26] = rgb("#4f9ac0"); px[x, 27] = rgb("#3a7ea6")
    for x in (5, 6, 7, 14, 15, 24, 25, 26): px[x, 25] = rgb("#a8d8ea")


def duck(body, breast, head, beak, flank=None, crest=None, ring=None, eye="#111111", small=0, shield=None):
    """Swimming: body, breast, head, beak, and what tells the kind."""
    img = new(); px = img.load(); b, h = rgb(body), rgb(head); k = 1 - small * 0.16
    line(px, 15 - 11 * k, 19, 15 - 7 * k, 21, shade(b, 0.8), 2)
    oval(px, 14, 22, 9.5 * k, 4.6 * k, b); oval(px, 20, 21.5, 4.2 * k, 4 * k, rgb(breast))
    if flank: oval(px, 13, 23, 7 * k, 2.6 * k, rgb(flank))
    line(px, 21, 19, 22, 14, h, 3); oval(px, 23, 12.5, 3.9 * k, 3.6 * k, h)
    if ring: line(px, 21, 17, 24, 17, rgb(ring))
    if crest: line(px, 20, 11, 17, 14, rgb(crest), 2)
    line(px, 26, 13, 29, 14, rgb(beak), 2)
    if shield: line(px, 26, 10, 26, 13, rgb(shield), 1)
    px[24, 11] = rgb(eye); water(px)
    return outline(img)


def swan():
    img = new(); px = img.load(); w = rgb("#f6f6f2")
    oval(px, 13, 20, 10, 5.5, w); oval(px, 10, 17, 7, 3.6, shade(w, 0.93))
    line(px, 20, 19, 22, 14, w, 3); line(px, 22, 14, 20, 8, w, 3); oval(px, 22, 6, 3.4, 2.8, w)
    line(px, 25, 7, 28, 9, rgb("#e8722a"), 2); rect(px, 24, 5, 25, 6, EYE); px[22, 5] = EYE; water(px)
    return outline(img)


def goose(body, head, leg, beak, patch=None):
    img = new(); px = img.load(); b, h = rgb(body), rgb(head)
    for x in (12, 17): line(px, x, 22, x, 28, rgb(leg)); line(px, x, 28, x + 2, 28, rgb(leg))
    oval(px, 13, 18, 9, 5.5, b); oval(px, 11, 17, 6, 3, shade(b, 0.78), False); line(px, 3, 17, 6, 18, shade(b, 1.25), 2)
    line(px, 20, 17, 22, 9, h, 3); oval(px, 23, 7, 3.4, 2.9, h)
    if patch: disc(px, 23.5, 7, 2, rgb(patch), light=False); oval(px, 16, 20, 2, 1.6, rgb(patch))
    line(px, 26, 7, 29, 8, rgb(beak), 2); px[24, 6] = EYE
    return outline(img)


def grebe():
    img = new(); px = img.load(); b = rgb("#6a5442")
    oval(px, 14, 22, 9, 4.2, b); oval(px, 18, 23, 6, 3, rgb("#f4efe4"))
    line(px, 20, 20, 21, 12, rgb("#f4efe4"), 3); oval(px, 22, 10, 4.6, 4, rgb("#b0582a")); oval(px, 23.5, 9, 2.8, 2.6, rgb("#f8f4ea"))
    line(px, 20, 5, 18, 2, EYE, 2); line(px, 23, 5, 24, 2, EYE, 2); line(px, 20, 6, 24, 6, EYE, 2)
    line(px, 26, 9, 31, 10, rgb("#d88a6a")); px[24, 9] = rgb("#c02a20"); water(px)
    return outline(img)


def reed(px, xs, top=2, foot=31):
    for i, x in enumerate(xs):
        t = top + (i * 5) % 7; line(px, x, foot, x + (1 if i % 2 else -1), t + 4, rgb("#7f9a48" if i % 2 else "#94a854"))
        line(px, x + (1 if i % 2 else -1), t, x + (1 if i % 2 else -1), t + 5, rgb("#7a5236"), 2)
        line(px, x, 20, x + (4 if i % 2 else -4), 12 + i % 3, rgb("#a8b860"))


def bittern():
    img = new(); px = img.load(); reed(px, (3, 7, 26, 29)); b = rgb("#b8904e")
    oval(px, 16, 21, 5.5, 8, b); line(px, 16, 15, 17, 7, b, 4); oval(px, 18, 6, 2.8, 2.6, b); line(px, 19, 4, 22, 0, rgb("#a8a048"), 2)
    for y in range(9, 28, 3): line(px, 15, y, 16, y + 1, rgb("#5e3f22")); line(px, 18, y + 1, 19, y + 2, rgb("#5e3f22"))
    px[18, 5] = EYE
    for x in (14, 18): line(px, x, 28, x, 31, rgb("#8a9a48"))
    return outline(img)


def harrier():
    img = new(); px = img.load(); b = rgb("#6e4a30")
    for s in (-1, 1):
        for i in range(13): x = 16 + s * (2 + i); y = 15 - i * 0.75; line(px, x, y, x, y + 5 - i * 0.18, rgb("#a8a8a6") if 5 < i < 10 else (EYE if i >= 10 else b))
    oval(px, 16, 17, 3, 6, b); line(px, 15, 22, 16, 28, rgb("#b0aca4"), 3); oval(px, 16, 10, 2.8, 2.8, rgb("#d8b878")); px[16, 13] = EYE
    return outline(img)


out = sys.argv[1]
birds = {"stockente": duck("#a8a49c", "#6a3a26", "#1f7a48", "#d8c040", ring="#f4f4f0"), "reiherente": duck("#26242c", "#26242c", "#2c2438", "#8aa0b8", flank="#f4f2ec", crest="#2c2438", eye="#f0c830"),
         "tafelente": duck("#b8b8b6", "#262426", "#9a4a28", "#5a6a7a", eye="#d83a2a"), "gaensesaeger": duck("#f2eee4", "#f6ece0", "#1e5a40", "#c83a2a"), "hoeckerschwan": swan(),
         "graugans": goose("#8e8578", "#a0968a", "#e0a090", "#e8965a"), "nilgans": goose("#b89a74", "#d8c8ac", "#e08a9a", "#e0909a", "#7a3a22"), "haubentaucher": grebe(),
         "zwergtaucher": duck("#5a4232", "#6a4a36", "#4a2e24", "#2a2420", flank="#a88a64", small=1), "blaesshuhn": duck("#2c2e34", "#2c2e34", "#1e2024", "#f4f2ec", eye="#c83a2a", shield="#ffffff"),
         "teichralle": duck("#4a4038", "#3e464e", "#343a42", "#f0c830", flank="#f0eee6", eye="#c83a2a", small=1, shield="#d8342a"), "rohrdommel": bittern(), "teichrohrsaenger": songbird("#a07a50", "#efe2c4", "#7a6048"), "rohrweihe": harrier()}
for key, img in birds.items(): img.save(f"{out}/items/{key}.png")
# the reed as a plant of the map, one cell wide and two high
from PIL import Image
tall = Image.new("RGBA", (32, 32), (0, 0, 0, 0)); reed(tall.load(), (4, 9, 14, 18, 23, 28)); tall.save(f"{out}/tilesets/Schilf.png")
if len(sys.argv) > 2:
    sheet = Image.new("RGBA", (8 * 110, 220), (58, 72, 52, 255))
    for i, img in enumerate([*birds.values(), tall]): sheet.alpha_composite(img.resize((96, 96), Image.NEAREST), (i % 8 * 110 + 7, i // 8 * 110 + 7))
    sheet.save(sys.argv[2])
