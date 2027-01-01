"""The Moon and the planets of the nature book: their drawings (nature/<key>.svg) on the round plate of the constellations (stars.py) and their icons
(items/<key>.png, the same drawing small). python3 planets.py; needs rsvg-convert."""
import math
import os
import random
import subprocess

ASSETS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLATE = ('<radialGradient id="n" cx=".42" cy=".36" r=".75"><stop offset="0" stop-color="#2f4180"/><stop offset=".65" stop-color="#1a2554"/><stop offset="1" stop-color="#0e1638"/></radialGradient>')


def ball(light, mid, dark, r, inside="", before="", after="", extra=""):
    rnd = random.Random(len(inside) + r); dust = "".join(f'<circle cx="{128 + math.cos(a) * q:.1f}" cy="{128 + math.sin(a) * q:.1f}" r="{0.5 + rnd.random() * 0.8:.1f}" fill="#dfe8ff" opacity="{0.35 + rnd.random() * 0.5:.2f}"/>' for a, q in ((rnd.random() * 6.283, math.sqrt(rnd.random()) * 108) for _ in range(54)) if q > r + 5)
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><defs>' + PLATE + f'<radialGradient id="b" cx=".34" cy=".3" r=".85"><stop offset="0" stop-color="{light}"/><stop offset=".5" stop-color="{mid}"/><stop offset="1" stop-color="{dark}"/></radialGradient>'
            f'<radialGradient id="s" cx=".32" cy=".28" r=".95"><stop offset=".45" stop-color="#05070f" stop-opacity="0"/><stop offset="1" stop-color="#05070f" stop-opacity=".78"/></radialGradient><clipPath id="c"><circle cx="128" cy="128" r="{r}"/></clipPath>{extra}</defs>'
            '<circle cx="128" cy="128" r="118" fill="url(#n)" stroke="#8a7340" stroke-width="2.4"/><circle cx="128" cy="128" r="113" fill="none" stroke="#c9ae6a" stroke-width=".8" opacity=".8"/>'
            f'{dust}{before}<circle cx="128" cy="128" r="{r}" fill="url(#b)"/><g clip-path="url(#c)">{inside}</g><circle cx="128" cy="128" r="{r}" fill="url(#s)"/>{after}</svg>\n')


def band(y, h, colour, o=0.6, sag=7): return f'<path d="M30 {y}q98 {sag} 196 0v{h}q-98 {sag} -196 0z" fill="{colour}" opacity="{o}"/>'
def crater(x, y, r, o=0.5): return f'<circle cx="{x}" cy="{y}" r="{r}" fill="#00000030" opacity="{o}"/><path d="M{x - r} {y}a{r} {r} 0 0 1 {r} {-r}" fill="none" stroke="#fff" stroke-width="1" opacity=".3"/><circle cx="{x + r * 0.15:.1f}" cy="{y + r * 0.15:.1f}" r="{r * 0.72:.1f}" fill="#000" opacity=".1"/>'


def spots(seed, n, r):
    q = random.Random(seed); return "".join(crater(round(128 + math.cos(a) * d, 1), round(128 + math.sin(a) * d, 1), round(2 + q.random() ** 3 * 9, 1)) for a, d in ((q.random() * 6.283, math.sqrt(q.random()) * (r - 6)) for _ in range(n)))


seas = "".join(f'<ellipse cx="{x}" cy="{y}" rx="{a}" ry="{b}" transform="rotate({t} {x} {y})" fill="#6f7486" opacity=".5"/>' for x, y, a, b, t in ((100, 88, 24, 19, -12), (134, 92, 15, 14, 0), (152, 112, 17, 13, 20), (166, 94, 9, 8, 0), (84, 130, 20, 32, 8), (112, 156, 17, 12, 0), (170, 128, 10, 14, -10)))
ray = '<g stroke="#fff" stroke-width="1.1" opacity=".38">' + "".join(f'<path d="M{122 + math.cos(a) * 7:.1f} {186 + math.sin(a) * 7:.1f}l{math.cos(a) * l:.1f} {math.sin(a) * l:.1f}"/>' for a, l in ((i * 0.57, 16 + (i * 7) % 19) for i in range(11))) + '</g><circle cx="122" cy="186" r="5" fill="#f4f2ea" opacity=".85"/>'
JUP = band(60, 14, "#a8764a") + band(86, 9, "#c89a66", .5) + band(103, 17, "#9a6238", .75) + band(128, 8, "#e8cfa0", .6) + band(142, 15, "#a86e42", .7) + band(168, 9, "#b88a5c", .5) + band(186, 12, "#94683f", .55) + '<ellipse cx="158" cy="158" rx="17" ry="10.500" fill="#c2553a" stroke="#f0d8b0" stroke-width="1.6"/><path d="M60 110q20 5 36 0t40 2 44-1M66 148q26-5 46 1t52 0" fill="none" stroke="#f4e4c4" stroke-width="1.3" opacity=".55"/>'
SAT = band(74, 10, "#cfae6c", .5) + band(96, 9, "#b8945a", .5) + band(116, 12, "#e8d49c", .5) + band(140, 9, "#b8945a", .45) + band(160, 12, "#a98448", .45)


def ring(half):
    clip = "M0 128h256v128h-256z" if half else "M0 0h256v128h-256z"
    i = "u" if half else "o"
    return f'<clipPath id="{i}"><path d="{clip}"/></clipPath>', f'<g transform="rotate(-16 128 128)"><g clip-path="url(#{i})" fill="none"><ellipse cx="128" cy="128" rx="96" ry="25" stroke="#d8bc82" stroke-width="9"/><ellipse cx="128" cy="128" rx="81" ry="20.500" stroke="#f0dcae" stroke-width="13"/><ellipse cx="128" cy="128" rx="89.500" ry="23" stroke="#3a3048" stroke-width="1.8"/><ellipse cx="128" cy="128" rx="70" ry="17" stroke="#9a8256" stroke-width="5" opacity=".7"/></g></g>'


(d0, back), (d1, front) = ring(False), ring(True)
moons = "".join(f'<circle cx="{x}" cy="{128 + (x - 128) * -0.06:.1f}" r="{r}" fill="#fff6dc"/>' for x, r in ((30, 2.6), (44, 3), (214, 2.4), (227, 3.2)))
OUT = {
    "mond": ball("#fbf8ee", "#d6d4cc", "#8f909a", 88, seas + spots(3, 46, 88) + ray),
    "merkur": ball("#e6d6c0", "#ae9c88", "#62564c", 62, spots(8, 44, 62)),
    "venus": ball("#fffbe6", "#f0dca6", "#b98d4e", 74, '<g fill="none" stroke="#fff" stroke-width="7" opacity=".3"><path d="M50 92q40-20 84-6t76-10M46 124q46 18 88 2t80 4M56 158q38-16 72-2t74-8M76 186q34 10 96-4"/></g><g fill="none" stroke="#c8994e" stroke-width="3" opacity=".3"><path d="M50 108q50 10 90-4t72 4M52 142q50-8 80 6t76-6M68 172q40-10 110 2"/></g>'),
    "mars": ball("#f6b07a", "#cf6a3c", "#7c321e", 72, '<g fill="#7a3a26" opacity=".5"><path d="M66 126q22-16 48-8t44-6 40 12q-18 16-44 12t-46 8-42-18z"/><path d="M92 160q24-8 52 2t40-4q-10 20-44 20t-48-18z"/></g><path d="M84 138q30 8 70-2" stroke="#5c2418" stroke-width="2.4" fill="none" opacity=".7"/><ellipse cx="128" cy="59" rx="26" ry="8" fill="#fff" opacity=".92"/><ellipse cx="128" cy="198" rx="15" ry="4.500" fill="#fff" opacity=".7"/>' + crater(98, 104, 5) + crater(160, 148, 4) + crater(150, 92, 7)),
    "jupiter": ball("#fdf0d2", "#e6c898", "#8c6238", 78, JUP, after=moons),
    "saturn": ball("#fff2cc", "#e4c88a", "#94703a", 48, SAT, before=back, after=front, extra=d0 + d1),
    "uranus": ball("#effffe", "#a6e0e2", "#4a8c9c", 58, '<path d="M84 76q70 20 92 92" stroke="#fff" stroke-width="12" fill="none" opacity=".22"/>', before='<g transform="rotate(74 128 128)" fill="none" stroke="#b8d8e0" opacity=".55"><ellipse cx="128" cy="128" rx="86" ry="17" stroke-width="1.4"/></g>'),
    "neptun": ball("#cfe2ff", "#4f7fe0", "#1e3480", 58, band(96, 7, "#8fb4ff", .4) + band(140, 9, "#2c50b0", .5) + '<ellipse cx="112" cy="134" rx="14" ry="8" fill="#223c90" opacity=".75"/><path d="M98 122q16-6 30 0M138 108q12-4 24 1M134 158q14-5 26 0" stroke="#fff" stroke-width="2.6" fill="none" opacity=".75" stroke-linecap="round"/>'),
}
for key, svg in OUT.items():
    path = f"{ASSETS}/nature/{key}.svg"; open(path, "w").write(svg)
    subprocess.run(["rsvg-convert", "-w", "32", "-h", "32", path, "-o", f"{ASSETS}/items/{key}.png"], check=True)
