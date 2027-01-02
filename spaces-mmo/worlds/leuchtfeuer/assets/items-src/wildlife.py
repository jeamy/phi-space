"""Icons of the garden birds, butterflies, pond animals and the last wild shrubs (2 January 2027). python3 wildlife.py <out dir> [sheet.png]; needs Pillow."""
import math
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def tools(name, until):
    g = {"__file__": os.path.abspath(__file__), "__name__": "icons"}
    s = open(os.path.join(HERE, name)).read()
    exec(s[:re.search(until, s, re.M).start()], g)
    return g


M, O = tools("meadow.py", r"^for key, img in"), tools("orchard.py", r"^things = ")
rgb, shade, new, disc, rect, line, outline, oval = (M[k] for k in ("rgb", "shade", "new", "disc", "rect", "line", "outline", "oval"))
cutting, cluster, jar, cup, leafy = (O[k] for k in ("cutting", "cluster", "jar", "cup", "leafy"))
BLACK, WHITE = (17, 17, 17, 255), (255, 255, 255, 255)


def bird(back, breast, beak, head=None, cheek=None, wing=None, bar=None, tail=None, bib=None, legs="#8a5a34", face=None, stripe=None, crest=None, spots=None, fork=False, up=False):
    img = new(); px = img.load(); b = rgb(back); h = rgb(head or back); t = rgb(tail or back)
    if up: line(px, 9, 17, 5, 8, t, 3)
    elif fork: line(px, 1, 21, 11, 18, t, 2); line(px, 2, 26, 11, 20, t, 2)
    else: line(px, 3, 24, 11, 19, t, 3)
    oval(px, 15, 18, 8, 6.5, b); oval(px, 18, 19.5, 5.5, 5.2, rgb(breast)); oval(px, 21, 11, 5.2, 5.2, h)
    if cheek: oval(px, 21.5, 12.5, 3.4, 2.5, rgb(cheek), False)
    if face: oval(px, 23.5, 11.5, 2.8, 3.4, rgb(face), False)
    if bib: oval(px, 22, 15.5, 2.6, 2, rgb(bib), False); line(px, 21, 17, 20, 22, rgb(bib)) if bib == "#1e1c20" and breast != "#c8b898" else None
    oval(px, 12, 17, 5.5, 3.4, rgb(wing) if wing else shade(b, 0.7), False)
    if bar: line(px, 9, 16, 16, 18, rgb(bar), 2)
    if stripe: line(px, 18, 10, 25, 10, rgb(stripe))
    if spots:
        for (x, y) in ((17, 18), (20, 19), (18, 21), (15, 22), (21, 22)): px[x, y] = rgb(spots)
    if crest: line(px, 17, 6, 21, 6, rgb(crest), 2)
    line(px, 26, 11, 28, 12, rgb(beak), 2)
    px[22, 9] = px[23, 9] = px[22, 10] = BLACK; px[23, 10] = WHITE
    for x in (14, 18): line(px, x, 24, x, 28, rgb(legs)); line(px, x, 28, x + 2, 28, rgb(legs))
    return outline(img)


def swift():
    img = new(); px = img.load(); c = rgb("#3a342e")
    for s in (-1, 1):
        for k in range(14): line(px, 16 + s * k, 13 - math.sin(k / 14 * 2) * 5 + k * k * 0.03, 16 + s * k, 17 - math.sin(k / 14 * 2) * 5 + k * k * 0.05, shade(c, 1.1 if k % 2 else 0.95))
        line(px, 16, 22, 16 + s * 4, 29, c, 2)
    oval(px, 16, 16, 3.4, 8.5, c); disc(px, 16, 9.5, 1.6, rgb("#d8d0c0"), light=False); px[14, 8] = px[18, 8] = BLACK
    return outline(img)


def falcon():
    img = new(); px = img.load(); b = rgb("#b0683c")
    rect(px, 13, 22, 17, 30, rgb("#8a94a0")); rect(px, 13, 28, 17, 29, BLACK); oval(px, 15.5, 17, 6.5, 8.5, rgb("#e8d0a4")); oval(px, 11.5, 17, 3.6, 8, b); oval(px, 20, 17, 2.8, 7.5, b); oval(px, 16, 7.5, 5.5, 5, rgb("#8a94a0"))
    for (x, y) in ((11, 14), (12, 18), (10, 20), (20, 15), (20, 20), (15, 15), (17, 18), (15, 21)): px[x, y] = px[x, y + 1] = rgb("#4a2c1c")
    disc(px, 14, 7, 1.2, BLACK, light=False); disc(px, 18.6, 7, 1.2, BLACK, light=False); rect(px, 16, 8, 17, 10, rgb("#e8b830")); line(px, 12, 9, 12, 12, rgb("#4a4c54"))
    for x in (14, 18): rect(px, x, 24, x + 1, 26, rgb("#e8b830"))
    return outline(img)


def butterfly(fore, hind=None, tip=None, spot=None, band=None, eye=None, tails=False, lines=None, rim=None):
    img = new(); px = img.load(); f, h = rgb(fore), rgb(hind or fore)
    for s in (-1, 1):
        oval(px, 16 + s * 6.4, 22, 5.2, 5.4, h); oval(px, 16 + s * 7.5, 11, 7, 6.8, f)
        if tip: oval(px, 16 + s * 11.5, 7.5, 3.4, 3.6, rgb(tip), False)
        if band: line(px, 16 + s * 6, 5, 16 + s * 11, 16, rgb(band), 2); line(px, 16 + s * 3, 26, 16 + s * 11, 23, rgb(band), 2)
        if rim: [px.__setitem__((int(16 + s * (7.5 + math.cos(a / 5) * 6.2)), int(11 + math.sin(a / 5) * 6)), rgb(rim)) for a in range(-8, 9)]; line(px, 16 + s * 5, 27, 16 + s * 11, 23, rgb(rim))
        if spot: [disc(px, 16 + s * x, y, 1.1, rgb(spot), light=False) for (x, y) in ((11, 7), (8.5, 10), (5, 9), (10, 14), (6, 20), (8.5, 23))]
        if lines: [line(px, 16 + s * x, y, 16 + s * (x + 2), y + 3, rgb(lines), 2) for (x, y) in ((3, 8), (7, 6), (11, 9), (6, 12), (10, 13), (4, 19), (8, 19), (6, 24))]
        if eye: disc(px, 16 + s * 4.6, 25, 1.7, rgb(eye), light=False)
        if tails: line(px, 16 + s * 7, 26, 16 + s * 8, 30, h, 2)
        line(px, 16, 7, 16 + s * 4, 2, rgb("#3a2a20"))
    rect(px, 15, 7, 16, 26, rgb("#3a2a20"))
    return outline(img)


def frog(c, belly, warts=None, stripe=None):
    img = new(); px = img.load(); c = rgb(c)
    for s in (-1, 1): oval(px, 16 + s * 9, 23, 4.6, 4.4, shade(c, 0.85)); rect(px, 16 + s * 11 - 2, 27, 16 + s * 11 + 2, 28, shade(c, 0.7))
    oval(px, 16, 19, 10, 8.5, c); oval(px, 16, 23, 6.5, 4.5, rgb(belly))
    for s in (-1, 1): disc(px, 16 + s * 5.5, 10.5, 3.4, c); disc(px, 16 + s * 5.5, 10.5, 1.9, rgb("#e8b838"), light=False); px[16 + s * 5, 10] = px[16 + s * 5 + 1, 10] = BLACK
    line(px, 11, 17, 21, 17, shade(c, 0.5))
    if warts: [disc(px, x, y, 1, rgb(warts), light=False) for (x, y) in ((9, 18), (12, 14), (20, 14), (23, 18), (8, 22), (24, 22), (16, 13))]
    if stripe: line(px, 8, 15, 8, 23, rgb(stripe)); line(px, 24, 15, 24, 23, rgb(stripe))
    return outline(img)


def newt():
    """From above: the tail in a bow, four splayed legs, an orange flank."""
    img = new(); px = img.load(); c, o = rgb("#4a5f88"), rgb("#f0802a")
    for k in range(13): disc(px, 4 + k * 0.75, 28 - math.sin(k / 12 * 1.5) * 9, 0.9 + k * 0.13, c)
    for (x, y, dx, dy) in ((12, 17, -6, -2), (15, 20, 1, 7), (19, 10, -5, -4), (22, 13, 6, 4)): line(px, x, y, x + dx, y + dy, c, 2); px[x + dx, max(0, y + dy - 1)] = shade(c, 1.3)
    for k in range(12): disc(px, 12.5 + k * 0.8, 19 - k * 0.8, 3.1, c); px[int(15 + k * 0.8), int(21.4 - k * 0.8)] = o
    oval(px, 24, 7.5, 4, 3.8, c); px[22, 5] = px[26, 9] = BLACK
    for (x, y) in ((13, 18), (16, 16), (18, 13), (21, 11), (16, 19)): px[x, y] = shade(c, 0.6)
    return outline(img)


def turtle():
    img = new(); px = img.load(); c = rgb("#3a4634")
    for (x, y) in ((8, 24), (22, 24)): oval(px, x, y, 3.4, 3, rgb("#2e3a2c"))
    oval(px, 27, 17, 3.8, 3.2, rgb("#3e4a34")); line(px, 22, 20, 26, 18, rgb("#3e4a34"), 3); oval(px, 14.5, 18, 11, 7.5, c); rect(px, 4, 21, 25, 22, rgb("#8a8a50"))
    for (x, y) in ((8, 16), (11, 13), (15, 12), (19, 14), (13, 17), (17, 18), (22, 18), (9, 19), (27, 16), (25, 18)): px[x, y] = px[x + 1, y] = rgb("#e8d850")
    px[28, 16] = BLACK
    return outline(img)


def snake():
    img = new(); px = img.load(); c = rgb("#6a7468")
    for k in range(60): a = k / 60 * 7.5; x, y = 4 + k * 0.38, 22 + math.sin(a) * 5 - k * 0.07; disc(px, x, y, 1.2 + min(1.4, k / 20), shade(c, 0.9 + (k % 4) * 0.06), light=False)
    oval(px, 27, 13, 4, 3, c); disc(px, 23.8, 14, 1.8, rgb("#f0d838"), light=False); line(px, 22, 16, 22, 12, BLACK); px[28, 12] = BLACK; line(px, 30, 14, 31, 15, rgb("#c83a2a"))
    return outline(img)


def beaver():
    img = new(); px = img.load(); c = rgb("#7a5234")
    oval(px, 6, 25, 5.5, 3, rgb("#4a3c34")); oval(px, 15.5, 20, 8, 8.5, c); oval(px, 21, 11, 6, 5.4, c); oval(px, 25, 13, 3.4, 2.6, rgb("#9a7450")); disc(px, 17.5, 6.5, 1.7, shade(c, 0.7))
    rect(px, 25, 15, 26, 18, rgb("#f0a040")); px[22, 9] = px[23, 9] = BLACK; px[28, 11] = px[28, 12] = BLACK; line(px, 20, 20, 27, 21, rgb("#b08a58"), 2); oval(px, 18, 28, 4, 1.6, rgb("#4a3c34"))
    return outline(img)


def otter():
    img = new(); px = img.load(); c = rgb("#6e5038")
    line(px, 2, 27, 9, 23, c, 3); oval(px, 14, 21, 9, 5.5, c); line(px, 19, 19, 23, 12, c, 6); oval(px, 24, 10, 5, 4.2, c); oval(px, 26.5, 12, 3, 2.3, rgb("#d8c4a4")); oval(px, 21, 18, 2.6, 4, rgb("#c8b08c"), False)
    for x in (10, 19): rect(px, x, 25, x + 2, 28, shade(c, 0.8))
    px[25, 9] = BLACK; px[29, 11] = px[29, 10] = BLACK; disc(px, 21, 6.5, 1.2, shade(c, 0.7)); line(px, 27, 13, 31, 14, WHITE)
    return outline(img)


def shrew():
    img = new(); px = img.load(); line(px, 1, 21, 8, 23, rgb("#6a625c"), 1); oval(px, 14, 20, 9, 6.5, rgb("#2e2c34")); oval(px, 15, 23.5, 7.5, 3.2, rgb("#e0dcd4"), False); oval(px, 22, 19, 5, 4, rgb("#2e2c34")); line(px, 25, 20, 30, 22, rgb("#4a464c"), 2)
    px[24, 18] = WHITE; px[30, 22] = rgb("#e89a98"); disc(px, 19.5, 16, 1.6, rgb("#5a545c")); line(px, 27, 23, 30, 25, rgb("#c8c4bc"))
    for x in (10, 18): rect(px, x, 26, x + 2, 27, rgb("#c8b0a4"))
    return outline(img)


def crayfish():
    img = new(); px = img.load(); c = rgb("#7a4a34")
    for s in (-1, 1):
        line(px, 16 + s * 3, 13, 16 + s * 9, 9, c, 2); oval(px, 16 + s * 10, 5.5, 3, 4.2, c); line(px, 16 + s * 10, 1, 16 + s * 10, 5, (0, 0, 0, 0)); line(px, 16 + s, 9, 16 + s * 5, 2, rgb("#a8745a"))
        for y in (15, 18, 21): line(px, 16 + s * 3, y, 16 + s * 9, y + 3, shade(c, 0.9))
    oval(px, 16, 14, 4.4, 6, c)
    for k in range(4): oval(px, 16, 20 + k * 2, 3.8 - k * 0.3, 1.8, shade(c, 1.1 if k % 2 else 0.9))
    for x in (11, 16, 21): oval(px, x, 29, 2.8, 1.8, c)
    px[14, 9] = px[18, 9] = BLACK
    return outline(img)


def mussel():
    img = new(); px = img.load(); c = rgb("#7a7440")
    oval(px, 16, 18, 13, 8.5, c)
    for k in range(5): [px.__setitem__((int(12 + math.cos(a / 9) * (4 + k * 2.4)), int(15 + math.sin(a / 9) * (2.5 + k * 1.9))), shade(c, 0.68)) for a in range(0, 30) if px[int(12 + math.cos(a / 9) * (4 + k * 2.4)), int(15 + math.sin(a / 9) * (2.5 + k * 1.9))][3]]
    line(px, 5, 21, 27, 21, rgb("#e8e4d8")); disc(px, 11, 12, 2, rgb("#c8c090"))
    return outline(img)


def twig(c, berries=None, leaves=True, two=None):
    img = new(); px = img.load(); c = rgb(c)
    for (x0, y0, x1, y1) in ((13, 30, 17, 4), (15, 18, 24, 8), (14, 23, 6, 13)): line(px, x0, y0, x1, y1, c, 2)
    if leaves: leafy(px, 17, 9, 1); leafy(px, 14, 14, -1, rgb("#2f6a34")); leafy(px, 20, 14, 1, rgb("#2f6a34"))
    if berries:
        for (x, y) in ((18, 5), (25, 9), (6, 14), (22, 16), (11, 18), (9, 24)):
            disc(px, x, y, 2.5, rgb(berries))
            if two: disc(px, x, y + 2.6, 1.5, rgb(two), light=False)
    return outline(img)


def wreath():
    img = new(); px = img.load()
    for i in range(40): a = i / 40 * math.tau; disc(px, 16 + math.cos(a) * 10, 16 + math.sin(a) * 10, 2.6, rgb(("#4f8a44", "#7a3a2a", "#3a6a36", "#b0442c")[i % 4]), light=False)
    for i in range(9): a = i / 9 * math.tau + 0.2; disc(px, 16 + math.cos(a) * 10, 16 + math.sin(a) * 10, 2, rgb("#e0407a" if i % 3 == 0 else "#d82a20")); disc(px, 16 + math.cos(a) * 11.5, 17 + math.sin(a) * 11, 1, rgb("#f09a30"), light=False) if i % 3 == 0 else None
    line(px, 13, 27, 9, 31, rgb("#e8dcb8"), 2); line(px, 19, 27, 23, 31, rgb("#e8dcb8"), 2)
    return outline(img)


K = "#1e1c20"
things = {
    "kohlmeise": bird("#7a8a4a", "#f0d23c", "#3a3a40", head=K, cheek="#f6f4ec", wing="#5a7090", bar="#e8eef0", bib=K, tail="#4a5a78"), "blaumeise": bird("#7a9a58", "#f4dc58", "#4a4a50", head="#4a88d8", cheek="#f8f6ee", wing="#4a80c8", bar="#f0f4f4", stripe="#2a3a68", tail="#4a80c8"),
    "buchfink": bird("#8a5a40", "#d88a6a", "#7a8498", head="#7088a8", cheek="#d08060", wing="#2e2a2c", bar="#f4f0e8", tail="#3a3436"), "haussperling": bird("#8a5c38", "#c8b898", "#2e2a2a", head="#8a8680", cheek="#d8d4c8", wing="#6a4428", bar="#f0e8d8", bib=K, stripe="#7a4428"),
    "feldsperling": bird("#9a6a42", "#dccfb4", "#2e2a2a", head="#8a4a2a", cheek="#f6f2e6", wing="#6a4428", bar="#f0e8d8", bib="#2a2422"), "zaunkoenig": bird("#8a5a36", "#c8a07a", "#6a4a34", wing="#6a4428", stripe="#e0cca4", up=True), "star": bird("#2a2834", "#34304a", "#e8c030", wing="#3a3a34", spots="#e8e0c0", head="#2e2a44", legs="#b8603a"),
    "moenchsgrasmuecke": bird("#8a887e", "#c8c6ba", "#3a3a3e", head="#a8a69c", crest=K, wing="#6e6c62"), "stieglitz": bird("#b08a58", "#f0e6d4", "#e8d0b0", head="#f6f0e4", face="#c8242a", crest=K, wing=K, bar="#f4cc28", tail=K), "elster": bird(K, "#f8f6f2", "#2a2a2e", head=K, wing="#f4f2ee", bar="#2a58a0", tail="#1e4a5a", legs=K),
    "eichelhaeher": bird("#b88a72", "#d0a48e", "#2e2a2a", wing=K, bar="#4a9ae0", tail=K, bib=K), "rabenkraehe": bird("#22222a", "#2c2c36", "#1a1a20", legs=K), "dohle": bird("#2a2a32", "#4a4a54", "#1e1e22", head="#8a8c98", face=K, legs=K), "ringeltaube": bird("#8a98ac", "#c8a0ac", "#f0a040", wing="#7a8698", bar="#f6f6f4", cheek="#f6f6f4", legs="#d86a5a"),
    "tuerkentaube": bird("#c8b8a8", "#dccabc", "#4a4448", wing="#b0a090", cheek="#dccabc", legs="#c85a54", stripe=None, bib="#2a2628"), "mauersegler": swift(), "rauchschwalbe": bird("#24386a", "#f4ead8", "#22222a", bib="#a83a22", face="#a83a22", fork=True, legs="#4a3a34"), "mehlschwalbe": bird("#24386a", "#fafaf6", "#22222a", fork=True, bar="#fafaf6", legs="#f0ece4"),
    "hausrotschwanz": bird("#3e3e46", "#2a2a30", "#1e1e22", wing="#4a4a50", bar="#e0e0dc", tail="#d8582a", legs=K), "turmfalke": falcon(), "buntspecht": bird(K, "#f0e8dc", "#4a4a50", cheek="#faf6ee", wing=K, bar="#faf6ee", crest="#c8242a", tail="#c8242a", legs="#6a6a6a"),
    "admiral": butterfly("#2a2026", tip=None, spot="#f6f2ea", band="#d8442a"), "kleiner-fuchs": butterfly("#e0702a", spot="#2a201c", rim="#4a78c8", tip="#f0c048"), "distelfalter": butterfly("#e8985a", tip="#2a2022", spot="#3a2a22"), "schwalbenschwanz": butterfly("#f4e070", lines="#26221e", eye="#c8382a", tails=True, rim="#26221e"),
    "kaisermantel": butterfly("#e8882e", lines="#5a3418"), "schachbrett": butterfly("#f4f2ea", lines="#26222a", tip="#26222a"), "trauermantel": butterfly("#5a2430", rim="#f4e6a8", spot="#4a78d0"),
    "laubfrosch": frog("#6ac83a", "#f0ecd0", stripe="#3a4a24"), "erdkroete": frog("#8a6a44", "#d8c8a4", warts="#5a4228"), "bergmolch": newt(), "sumpfschildkroete": turtle(), "ringelnatter": snake(), "biber": beaver(), "fischotter": otter(), "wasserspitzmaus": shrew(), "edelkrebs": crayfish(), "teichmuschel": mussel(),
    "roter-holundersteckling": cutting(True), "roter-holunderzweig": twig("#7a5a40", "#e0301e"), "hundsrosensteckling": cutting(False), "hagebutte": cluster("#e04a20", 3.4, 5), "pfaffenhuetchensteckling": cutting(False), "pfaffenhuetchenzweig": twig("#5a7a44", "#e04a8a", two="#f09a30"), "hartriegelsteckling": cutting(True), "hartriegelzweig": twig("#b02a24", leaves=False),
    "hagebuttentee": cup(), "hagebuttenmus": jar("#d84a20", "#8a5a34"), "herbstkranz": wreath(),
}
for key, img in things.items(): img.save(f"{sys.argv[1]}/{key}.png")
if len(sys.argv) > 2:
    from PIL import Image
    n = 13; sheet = Image.new("RGBA", (n * 74, (len(things) + n - 1) // n * 74), (58, 72, 52, 255))
    for i, img in enumerate(things.values()): sheet.alpha_composite(img.resize((64, 64), Image.NEAREST), (i % n * 74 + 5, i // n * 74 + 5))
    sheet.save(sys.argv[2])
