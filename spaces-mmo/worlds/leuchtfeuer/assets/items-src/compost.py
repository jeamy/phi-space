"""Icons of the compost (compost.ts): green waste, ripe compost, strong feed. python3 compost.py <out dir>; needs Pillow."""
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


def poly(img, pts, col):
    ImageDraw.Draw(img).polygon(pts, fill=col)


def line(img, pts, col, w=1):
    ImageDraw.Draw(img).line(pts, fill=col, width=w)


def outline(img):
    px = img.load()
    drawn = {(x, y) for x in range(W) for y in range(W) if px[x, y][3] and px[x, y] != OUT}
    for x in range(W):
        for y in range(W):
            if (x, y) in drawn: continue
            if any((x + dx, y + dy) in drawn for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))): px[x, y] = OUT
    return img


def green_waste():
    img = new()
    ellipse(img, (4, 17, 28, 29), rgb("#6d8a3c"))
    for (x, y, c) in ((6, 14, "#7f9a4a"), (13, 10, "#93b058"), (19, 13, "#7f9a4a"), (10, 19, "#a8b860"), (20, 20, "#8a9a48")):
        ellipse(img, (x, y, x + 8, y + 7), rgb(c))
    for (x, y) in ((9, 5), (15, 3), (22, 7)):
        rect(img, (x, y, x + 1, y + 11), rgb("#a8c468"))               # blades of grass
    return outline(img)


def ripe_compost():
    img = new()
    ellipse(img, (3, 16, 29, 29), rgb("#3a281c"))
    ellipse(img, (8, 10, 24, 24), rgb("#4a3424"))
    for (x, y) in ((9, 20), (14, 14), (19, 19), (22, 23), (13, 24)):
        ellipse(img, (x, y, x + 3, y + 2), rgb("#6b4f38"))
    rect(img, (16, 4, 17, 12), rgb("#6fae4a"))                         # a sprout out of it
    ellipse(img, (10, 3, 16, 7), rgb("#7cc054"))
    ellipse(img, (17, 5, 23, 9), rgb("#7cc054"))
    return outline(img)


def strong_feed():
    img = new()
    rect(img, (7, 10, 25, 29), rgb("#b8925c"))                         # a sack
    rect(img, (7, 10, 10, 29), rgb("#cca870"))
    ellipse(img, (6, 5, 26, 14), rgb("#8a6a40"))
    ellipse(img, (8, 6, 24, 13), rgb("#d8b468"))                       # the ground grain in it
    for (x, y) in ((11, 8), (16, 7), (20, 9), (14, 10)):
        ellipse(img, (x, y, x + 2, y + 1), rgb("#c05a4a"))             # pieces of beet
    return outline(img)


out = sys.argv[1]
for key, img in {"gruenabfall": green_waste(), "superduenger": ripe_compost(), "kraftfutter": strong_feed()}.items():
    img.save(f"{out}/{key}.png")
