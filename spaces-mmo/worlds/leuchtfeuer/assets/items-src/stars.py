"""The constellations of the observatory: from the places of their stars (right ascension in hours, declination in degrees, magnitude; J2000) to
../../stars.ts (the figures as the sky shows them, east on the left), their icons (items/<key>.png) and their drawings in the book
(nature/<key>.svg). python3 stars.py; needs Pillow."""
import json
import math
import os

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__)); ASSETS = os.path.dirname(HERE)
S = {
    "grosser-wagen": ([(11.062, 61.75, 1.8), (11.031, 56.38, 2.4), (11.897, 53.69, 2.4), (12.257, 57.03, 3.3), (12.900, 55.96, 1.8), (13.399, 54.93, 2.2), (13.792, 49.31, 1.9)], [(0, 1), (1, 2), (2, 3), (3, 0), (3, 4), (4, 5), (5, 6)]),
    "kleiner-wagen": ([(2.530, 89.26, 2.0), (17.537, 86.59, 4.3), (16.766, 82.04, 4.2), (15.734, 77.79, 4.3), (16.292, 75.76, 4.9), (15.345, 71.83, 3.0), (14.845, 74.16, 2.1)], [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 6), (6, 3)]),
    "kassiopeia": ([(0.153, 59.15, 2.3), (0.675, 56.54, 2.2), (0.945, 60.72, 2.5), (1.430, 60.24, 2.7), (1.907, 63.67, 3.4)], [(0, 1), (1, 2), (2, 3), (3, 4)]),
    "orion": ([(5.919, 7.41, 0.5), (5.419, 6.35, 1.6), (5.533, -0.30, 2.2), (5.604, -1.20, 1.7), (5.679, -1.94, 1.8), (5.796, -9.67, 2.1), (5.242, -8.20, 0.1), (5.585, 9.93, 3.4)], [(0, 7), (7, 1), (0, 4), (1, 2), (2, 3), (3, 4), (4, 5), (2, 6), (5, 6)]),
    "stier": ([(4.599, 16.51, 0.9), (4.478, 15.87, 3.4), (4.330, 15.63, 3.7), (4.382, 17.54, 3.8), (4.477, 19.18, 3.5), (5.438, 28.61, 1.7), (5.627, 21.14, 3.0), (4.011, 12.49, 3.5)], [(0, 1), (1, 2), (2, 3), (3, 4), (0, 6), (4, 5), (2, 7)]),
    "zwillinge": ([(7.577, 31.89, 1.6), (7.755, 28.03, 1.1), (7.335, 21.98, 3.5), (7.068, 20.57, 4.0), (6.629, 16.40, 1.9), (6.732, 25.13, 3.1), (6.383, 22.51, 2.9), (6.248, 22.51, 3.3), (6.755, 12.90, 3.4), (7.186, 30.25, 4.4)], [(0, 9), (9, 5), (5, 6), (6, 7), (1, 2), (2, 3), (3, 4), (2, 8), (0, 1)]),
    "loewe": ([(10.139, 11.97, 1.4), (10.122, 16.76, 3.5), (10.333, 19.84, 2.0), (10.278, 23.42, 3.4), (9.879, 26.01, 3.9), (9.764, 23.77, 3.0), (11.235, 20.52, 2.6), (11.818, 14.57, 2.1), (11.237, 15.43, 3.3)], [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (2, 6), (6, 7), (7, 8), (8, 0), (6, 8)]),
    "jungfrau": ([(13.420, -11.16, 1.0), (12.694, -1.45, 2.7), (12.927, 3.40, 3.4), (13.036, 10.96, 2.8), (12.332, -0.67, 3.9), (11.845, 1.76, 3.6), (13.578, -0.60, 3.4)], [(0, 1), (1, 4), (4, 5), (1, 2), (2, 3), (2, 6), (6, 0)]),
    "baerenhueter": ([(14.261, 19.18, 0.0), (14.750, 27.07, 2.4), (15.258, 33.31, 3.5), (15.032, 40.39, 3.5), (14.535, 38.31, 3.0), (14.530, 30.37, 3.6), (13.911, 18.40, 2.7), (14.686, 13.73, 3.8)], [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 0), (0, 6), (0, 7)]),
    "leier": ([(18.616, 38.78, 0.0), (18.746, 37.61, 4.3), (18.835, 33.36, 3.5), (18.982, 32.69, 3.3), (18.908, 36.90, 4.3), (18.739, 39.67, 4.6)], [(0, 1), (1, 2), (2, 3), (3, 4), (4, 1), (0, 5), (5, 1)]),
    "schwan": ([(20.690, 45.28, 1.3), (20.371, 40.26, 2.2), (20.770, 33.97, 2.5), (19.750, 45.13, 2.9), (19.512, 27.96, 3.1), (19.938, 35.08, 3.9), (21.216, 30.23, 3.2)], [(0, 1), (1, 5), (5, 4), (3, 1), (1, 2), (2, 6)]),
    "adler": ([(19.846, 8.87, 0.8), (19.771, 10.61, 2.7), (19.922, 6.41, 3.7), (19.090, 13.86, 3.0), (19.425, 3.11, 3.4), (19.104, -4.88, 3.4), (20.188, -0.82, 3.2)], [(1, 0), (0, 2), (1, 3), (2, 6), (0, 4), (3, 4), (4, 5)]),
    "pegasus": ([(23.079, 15.21, 2.5), (23.063, 28.08, 2.4), (0.220, 15.18, 2.8), (0.140, 29.09, 2.1), (22.691, 10.83, 3.4), (22.170, 6.20, 3.5), (21.736, 9.88, 2.4), (22.717, 30.22, 2.9)], [(0, 1), (1, 3), (3, 2), (2, 0), (0, 4), (4, 5), (5, 6), (1, 7)]),
    "andromeda": ([(0.140, 29.09, 2.1), (0.655, 30.86, 3.3), (1.162, 35.62, 2.1), (2.065, 42.33, 2.1), (0.946, 38.50, 3.9), (0.830, 41.08, 4.5)], [(0, 1), (1, 2), (2, 3), (2, 4), (4, 5)]),
}


def vec(ra, dec): a, d = math.radians(ra * 15), math.radians(dec); return (math.cos(d) * math.cos(a), math.cos(d) * math.sin(a), math.sin(d))


def flat(stars):
    """Seen from the middle of the figure (gnomonic), north up, east left; fitted into 8..92."""
    vs = [vec(r, d) for r, d, _ in stars]; m = [sum(v[i] for v in vs) for i in range(3)]; n = math.sqrt(sum(x * x for x in m)); c = [x / n for x in m]
    e = [-c[1], c[0], 0]; k = math.hypot(e[0], e[1]); e = [x / k for x in e]; u = [c[1] * e[2] - c[2] * e[1], c[2] * e[0] - c[0] * e[2], c[0] * e[1] - c[1] * e[0]]
    dot = lambda a, b: sum(x * y for x, y in zip(a, b))
    p = [(-dot(v, e) / dot(v, c), -dot(v, u) / dot(v, c)) for v in vs]; xs, ys = [q[0] for q in p], [q[1] for q in p]; size = max(max(xs) - min(xs), max(ys) - min(ys)); cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    return [(round(50 + (x - cx) / size * 84, 1), round(50 + (y - cy) / size * 84, 1)) for x, y in p]


out = {}
for key, (stars, lines) in S.items():
    p = flat(stars); out[key] = {"stars": [[x, y, m] for (x, y), (_, _, m) in zip(p, stars)], "lines": [list(l) for l in lines]}
    big = Image.new("RGBA", (256, 256), (0, 0, 0, 0)); d = ImageDraw.Draw(big); d.rounded_rectangle((8, 8, 247, 247), 48, fill=(20, 28, 66, 255), outline=(23, 17, 26, 255), width=8)
    at = lambda i: (38 + p[i][0] * 1.8, 38 + p[i][1] * 1.8)
    for a, b in lines: d.line((*at(a), *at(b)), fill=(108, 136, 210, 255), width=7)
    for i, s in enumerate(stars): r = 13 if s[2] < 1.5 else 11 if s[2] < 2.6 else 8; x, y = at(i); d.ellipse((x - r, y - r, x + r, y + r), fill=(255, 244, 190, 255) if s[2] < 2.6 else (230, 236, 255, 255))
    big.resize((32, 32), Image.LANCZOS).save(f"{ASSETS}/items/{key}.png")
    q = lambda i: (round(40 + p[i][0] * 1.76, 1), round(40 + p[i][1] * 1.76, 1)); rnd = lambda n: (math.sin(n * 127.1 + len(key) * 311.7) * 43758.5) % 1
    svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><defs><radialGradient id="n" cx=".42" cy=".36" r=".75"><stop offset="0" stop-color="#2f4180"/><stop offset=".65" stop-color="#1a2554"/><stop offset="1" stop-color="#101735"/></radialGradient><radialGradient id="g"><stop offset="0" stop-color="#fff6cf" stop-opacity=".95"/><stop offset=".35" stop-color="#cfe0ff" stop-opacity=".4"/><stop offset="1" stop-color="#cfe0ff" stop-opacity="0"/></radialGradient></defs>',
           '<circle cx="128" cy="128" r="118" fill="url(#n)" stroke="#8a7340" stroke-width="2.4"/><circle cx="128" cy="128" r="113" fill="none" stroke="#c9ae6a" stroke-width=".8" opacity=".8"/>']
    for i in range(60):
        a, r = rnd(i) * 6.283, math.sqrt(rnd(i + 99)) * 108; svg.append(f'<circle cx="{128 + math.cos(a) * r:.1f}" cy="{128 + math.sin(a) * r:.1f}" r="{0.4 + rnd(i + 31) * 0.7:.1f}" fill="#dfe8ff" opacity="{0.35 + rnd(i + 7) * 0.5:.1f}"/>')
    k = 0.86
    f = lambda i: (round(128 + (q(i)[0] - 128) * k, 1), round(128 + (q(i)[1] - 128) * k, 1))
    svg += [f'<line x1="{f(a)[0]}" y1="{f(a)[1]}" x2="{f(b)[0]}" y2="{f(b)[1]}" stroke="#c9ae6a" stroke-width="1.3" opacity=".75"/>' for a, b in lines]
    for i, s in enumerate(stars): r = max(1.7, 4.8 - s[2] * 0.75); x, y = f(i); svg.append(f'<circle cx="{x}" cy="{y}" r="{r * 2.7:.1f}" fill="url(#g)"/><circle cx="{x}" cy="{y}" r="{r:.1f}" fill="#fffbe8"/>')
    open(f"{ASSETS}/nature/{key}.svg", "w").write("".join(svg) + "</svg>\n")
with open(os.path.join(ASSETS, "..", "stars.ts"), "w") as h:
    h.write("// Written by assets/items-src/stars.py from the places of the stars: each figure as one sees it, north up and east on the left, in a field of\n// 100 × 100; a star is [x, y, magnitude] (the smaller, the brighter), a line joins two of them.\nexport const STARS: Record<string, { stars: Array<[number, number, number]>; lines: Array<[number, number]> }> = {\n")
    for k, v in out.items(): h.write(f"\t{json.dumps(k)}: {json.dumps(v)},\n")
    h.write("};\n")
