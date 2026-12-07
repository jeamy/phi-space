# What the galley of the large ship sells (docs/schiff-plan-2026-12-07.en.md step 3), in the style of cabbage.py (32x32,
# dark outline, a light edge on top, shade below): ship's biscuit and a bowl of fish soup.
# Usage: python3 galley.py <items dir>
import sys
from PIL import Image, ImageDraw

OUT = (0x17, 0x11, 0x1a, 255)
W = 32


def rgb(h, a=255):
    return (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16), a)


def new():
    return Image.new("RGBA", (W, W), (0, 0, 0, 0))


def ellipse(img, box, col):
    ImageDraw.Draw(img).ellipse(box, fill=col)


def rect(img, box, col):
    ImageDraw.Draw(img).rectangle(box, fill=col)


def outline(img):
    px = img.load()
    drawn = {(x, y) for x in range(W) for y in range(W) if px[x, y][3] and px[x, y] != OUT}
    for x in range(W):
        for y in range(W):
            if (x, y) in drawn: continue
            if any((x + dx, y + dy) in drawn for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))): px[x, y] = OUT
    return img


def biscuit():
    img = new()
    for (x, y) in ((4, 16), (15, 10)):
        rect(img, (x, y, x + 12, y + 10), rgb("#c89a5a"))   # a square biscuit, baked twice
        rect(img, (x, y, x + 12, y + 1), rgb("#e0bc80"))    # its light top edge
        rect(img, (x, y + 9, x + 12, y + 10), rgb("#9a7040"))  # its shade
        for (dx, dy) in ((3, 3), (8, 3), (3, 7), (8, 7)):
            rect(img, (x + dx, y + dy, x + dx, y + dy), rgb("#8a6034"))  # the docking holes
    return outline(img)


def fish_soup():
    img = new()
    ellipse(img, (3, 12, 29, 28), rgb("#5a6a7a"))        # the bowl, tin
    ellipse(img, (3, 10, 29, 20), rgb("#7a8a9a"))
    ellipse(img, (6, 12, 26, 18), rgb("#e0d0a0"))        # the broth
    for (x, y, c) in ((9, 14, "#f0f0e8"), (15, 13, "#f0f0e8"), (20, 15, "#e88a5a"), (12, 16, "#7fae6a")):
        rect(img, (x, y, x + 2, y + 1), rgb(c))          # fish, a carrot, a herb
    return outline(img)


out = sys.argv[1]
for key, img in {"zwieback": biscuit(), "fischsuppe": fish_soup()}.items():
    img.save(f"{out}/{key}.png")
