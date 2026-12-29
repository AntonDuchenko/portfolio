"""Renders the sheets the plants and the ground are dressed with. Every bough, leaf and frond is
modelled needle by needle and photographed from above under an even white sky, so the hollows
between the needles are dark by themselves; flora.py cuts the plants' cards out of the sheet.

    blender --background --factory-startup --python scripts/assets/flora_sheet.py [-- sheet floor track bark]

Into assets-src/flora/ (committed): sheet.png (colour + alpha) and sheet_n.png (its relief),
floor/track .png and _n.png (the ground's tiles and their normals, seamless), bark.png. No Blender is needed to build the assets.
"""
import math
import os
import sys

import bpy
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
OUT = os.path.join(ROOT, 'assets-src/flora')
SHEET = 2048
# name: (left, top, width, height) in px on the sheet, the width in metres.
# All grow from the left edge's middle to the right; the flowers are seen from above.
CELLS = {
    'bough_a': (0, 0, 1024, 704, 2.6), 'bough_b': (1024, 0, 1024, 704, 2.6),
    'spray_a': (0, 704, 512, 288, .9), 'spray_b': (512, 704, 512, 288, .9),
    'spray_c': (0, 992, 512, 288, .9), 'spray_d': (512, 992, 512, 288, .9), 'dead': (1024, 704, 1024, 576, 2.4),
    'crown_a': (0, 1280, 512, 512, .95), 'crown_b': (512, 1280, 512, 512, .95),
    'bush_a': (1024, 1280, 512, 384, .28), 'bush_b': (1536, 1280, 512, 384, .28), 'leaf_a': (1024, 1664, 256, 128, .06), 'leaf_b': (1280, 1664, 256, 128, .06), 'pinna': (1536, 1664, 512, 128, .13),
    'frond': (0, 1792, 1024, 256, 1.1), 'bloom_a': (1024, 1792, 256, 256, .04), 'bloom_b': (1280, 1792, 256, 256, .04), 'ivy': (1536, 1792, 512, 256, .6)
}
FLOOR_M, FLOOR_PX = 2.4, 1024          # the ground's tiles: their side in metres, in px


def V(*a):
    return np.array(a, float)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


class Soup:
    """triangles with a colour at each corner"""

    def __init__(self, seed):
        self.v, self.f, self.c, self.r, self.n, self.rng = [], [], [], [], 0, np.random.default_rng(seed)

    def add(self, v, f, c, relief=None):
        """`relief`: the normals the sheet's relief is painted with; the triangles' own by default"""
        v = np.asarray(v, float).reshape(-1, 3); q = np.asarray(f, int).reshape(-1, 3)
        if relief is None:
            face = np.cross(v[q[:, 1]] - v[q[:, 0]], v[q[:, 2]] - v[q[:, 0]]); face = face * np.where(face[:, 2:] < 0, -1, 1)
            relief = np.zeros(v.shape); np.add.at(relief, q.ravel(), face.repeat(3, 0)); relief = unit(relief)
        self.r.append(np.asarray(relief, float).reshape(-1, 3)); self.v.append(v); self.f.append(np.asarray(f, int).reshape(-1, 3) + self.n)
        self.c.append(np.broadcast_to(np.asarray(c, float), v.shape).copy()); self.n += len(v)

    def tube(self, path, r0, r1, colour, sides=6):
        """a stem along a polyline, tapering"""
        path = np.asarray(path, float); k = len(path)
        t = unit(np.gradient(path, axis=0)); a = unit(np.cross(t, V(.13, .21, .97))); b = np.cross(t, a)
        ang = np.arange(sides) / sides * 2 * np.pi
        r = np.linspace(r0, r1, k)[:, None, None]
        ring = path[:, None] + r * (a[:, None] * np.cos(ang)[None, :, None] + b[:, None] * np.sin(ang)[None, :, None])
        i, j = np.meshgrid(np.arange(k - 1), np.arange(sides), indexing='ij')
        q = [i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j]
        f = np.concatenate([np.stack([q[0], q[1], q[2]], -1).reshape(-1, 3), np.stack([q[0], q[2], q[3]], -1).reshape(-1, 3)])
        shade = 1 + .25 * (self.rng.random((k, sides, 1)) - .5)
        self.add(ring, f, (np.asarray(colour) * shade).reshape(-1, 3))

    def needles(self, path, length, colour, per_m, width=.003, flat=.6, tip=None):
        """needles all round a twig, leaning towards its tip; `tip`: the young needles' colour. Few and
        long enough to be told apart at the twig's edge: a dense short coat made it a round-lobed leaf"""
        path = np.asarray(path, float); seg = np.linalg.norm(np.diff(path, axis=0), axis=1); total = seg.sum()
        n = max(6, int(total * per_m)); rng = self.rng
        s = np.sort(rng.random(n)); at = np.concatenate([[0], np.cumsum(seg)]) / total
        p = np.stack([np.interp(s, at, path[:, k]) for k in range(3)], 1)
        t = unit(np.stack([np.interp(s, at, np.gradient(path[:, k])) for k in range(3)], 1))
        a = unit(np.cross(t, V(0, 0, 1.)) + 1e-6); b = np.cross(a, t)
        phi = rng.random(n) * 2 * np.pi; lean = np.radians(rng.uniform(38, 64, n)) * (1 - .6 * s ** 4)
        out = a * np.cos(phi)[:, None] + b * (np.sin(phi) * flat)[:, None]
        d = unit(t * np.cos(lean)[:, None] + out * np.sin(lean)[:, None])
        l = (length * rng.uniform(.75, 1.15, n) * (1 - .35 * s ** 3))[:, None]
        w = unit(np.cross(d, unit(rng.normal(size=(n, 3)) * .5 + V(0, 0, 1.)))) * width
        up = unit(np.cross(w, d)) * width * .5
        v = np.stack([p, p + d * l * .45 + w + up, p + d * l, p + d * l * .45 - w + up], 1)
        i = np.arange(n)[:, None] * 4
        f = np.concatenate([i + [0, 1, 2], i + [0, 2, 3]])
        c = np.asarray(colour) * rng.uniform(.72, 1.25, (n, 1))
        if tip is not None:
            c = c + (np.asarray(tip) - np.asarray(colour)) * np.clip((s - .55) / .45, 0, 1)[:, None]
        # all the needles of a twig are lit as one round brush: by their own faces they were noise
        brush = unit(out + d * .25 + V(0, 0, .3)); brush[:, 2] = np.maximum(brush[:, 2], .08)
        self.add(v, f, np.repeat(c[:, None], 4, 1).reshape(-1, 3), np.repeat(unit(brush)[:, None], 4, 1))

    def leaf(self, at, along, up, length, width, colour, outline, curl=.2, rib=1.25, steps=12):
        """a blade folded along its midrib; `outline(u)`: half width at u, 0…1"""
        d = unit(V(*along)); s = unit(np.cross(V(*up), d)); n = np.cross(d, s)
        u = np.linspace(0, 1, steps + 1); h = outline(u) * width / 2
        mid = V(*at) + d * (u * length)[:, None] - n * (curl * length * u ** 2)[:, None]
        fold = n * (h * .35)[:, None]
        v = np.stack([mid + s * h[:, None] + fold, mid, mid - s * h[:, None] + fold], 1)
        i = np.arange(steps)[:, None] * 3
        f = np.concatenate([i + [0, 1, 4], i + [0, 4, 3], i + [1, 2, 5], i + [1, 5, 4]])
        edge = np.asarray(colour) * self.rng.uniform(.82, 1.12)
        c = np.stack([edge * (.9 + .2 * self.rng.random()) * np.ones((steps + 1, 3)), edge * rib * np.ones((steps + 1, 3)), edge * np.ones((steps + 1, 3))], 1)
        self.add(v, f, c.reshape(-1, 3))

    def mesh(self):
        return np.concatenate(self.v), np.concatenate(self.f), np.concatenate(self.c)


def bend(p, d, length, turn, droop, n=6):
    """a twig from p along d, turning in the sheet's plane and drooping away from the camera"""
    s = np.linspace(0, 1, n)[:, None]; side = np.cross(V(0, 0, 1.), d)
    return p + d * length * s + side * turn * length * s ** 2 - V(0, 0, 1.) * droop * length * s ** 2


def turned(d, a):
    c, s = math.cos(a), math.sin(a)
    return V(d[0] * c - d[1] * s, d[0] * s + d[1] * c, d[2])


# ── evergreen ─────────────────────────────────────────────────────────
WOOD, OLD, YOUNG = (.16, .10, .065), (.066, .125, .062), (.17, .27, .10)


def bough(seed, length, half, gap, thin):
    """a spruce bough seen from above: side twigs that carry twigs of their own"""
    s = Soup(seed); rng = s.rng
    axis = bend(V(0, 0, 0), V(1, 0, 0), length * .985, rng.uniform(-.03, .03), .02, 14)
    s.tube(axis, .005 * length, .002, WOOD); s.needles(axis[7 if length > 1 else 1:], .032, OLD, 420, tip=YOUNG)
    x, side = .05 * length, 1
    while x < length * .965:
        u = x / length; p = V(x, np.interp(x, axis[:, 0], axis[:, 1]), np.interp(x, axis[:, 0], axis[:, 2]))
        lean = math.radians(62 - 26 * u + rng.uniform(-7, 7)); d = turned(V(1, 0, 0), side * lean)
        reach = half * min(1, (u + .08) / .3) ** .8 * (1 - u) ** .62 * rng.uniform(.78 if length > 1 else .55, 1.08) / math.sin(lean)
        reach = min(reach, (length - x) / max(.2, math.cos(lean)) * .97)
        if rng.random() > thin and reach > .03:
            twig = bend(p, d, reach, -side * .16, .1 + .12 * rng.random(), 8)
            s.tube(twig, .005, .0012, WOOD, 4); s.needles(twig, .031, OLD, 430, tip=YOUNG)
            y, half_side = .1 * reach, 1
            while y < reach * .93:
                w = y / reach; q = np.array([np.interp(w, np.linspace(0, 1, 8), twig[:, k]) for k in range(3)])
                l = min(.34 * reach, .15) * (1 - w) ** .6 * rng.uniform(.6, 1.15) + .03
                e = turned(d, half_side * math.radians(rng.uniform(34, 48)) - side * .2 * w)
                small = bend(q, e, l, -half_side * .1, .1 + .2 * rng.random(), 5)
                s.tube(small, .0022, .0008, WOOD, 3); s.needles(small, .029, OLD, 480, tip=YOUNG)
                y += rng.uniform(.03, .05); half_side = -half_side
        x += gap * rng.uniform(.75, 1.25) * (1 - .45 * u); side = -side
    return s


def dead(seed, length, half):
    """a bare branch, forking to fine twigs, with grey lichen in its forks"""
    s = Soup(seed); rng = s.rng; grey = (.21, .185, .16)

    def grow(p, d, l, r, depth):
        path = bend(p, d, l, rng.uniform(-.12, .12), rng.uniform(-.1, .1), 7)
        path[1:-1] += rng.normal(size=(5, 3)) * l * .012
        s.tube(path, r, r * .4, grey, 5)
        if depth == 0:
            return
        for w in np.linspace(.1, .96, {3: 17, 2: 9, 1: 5}[depth]) + rng.uniform(-.03, .03, {3: 17, 2: 9, 1: 5}[depth]):
            q = np.array([np.interp(w, np.linspace(0, 1, 7), path[:, k]) for k in range(3)])
            grow(q, turned(d, rng.choice([-1, 1]) * math.radians(rng.uniform(28, 58))),
                 l * rng.uniform(.3, .46) * (1.15 - .7 * w), max(.0021, r * .45), depth - 1)
        if depth < 3 and rng.random() < .8:
            q = path[rng.integers(1, 5)]
            for _ in range(5):
                s.needles(bend(q, turned(d, rng.uniform(-3, 3)), rng.uniform(.02, .05), .3, 0, 4), .012, (.2, .24, .19), 900, .0016)
    grow(V(0, 0, 0), V(1, 0, 0), length * .97, .015, 3)
    v = s.v
    for a in v:                                       # nothing leaves the cell
        a[:, 1] = half * np.tanh(a[:, 1] / half); a[:, 0] = np.minimum(a[:, 0], length)
    return s


# ── broad leaves ──────────────────────────────────────────────────────
def ovate(u):
    return np.sin(np.pi * np.clip(u, 0, 1) ** .72) ** .9


def serrated(u):
    return ovate(u) * (1 + .12 * np.sin(u * 38)) + .01


def lobed(u):
    """an oak's"""
    return np.clip(np.sin(np.pi * u ** 1.2), 0, 1) ** .65 * (.84 + .16 * np.cos(u * 22.)) + .015


def twig(seed, size, leaf, outline, colours, ratio, every=.062):
    """a leafy twig, growing to the right: side twigs in turn (`every`: of its length), leaves on both sides"""
    s = Soup(seed); rng = s.rng; wood = (.17, .12, .08); half = size * .47
    axis = bend(V(0, 0, 0), V(1, 0, 0), size * .86, rng.uniform(-.06, .06), .05, 12); s.tube(axis, .005 * size, .0016 * size, wood, 5); stems = [(axis, 1.)]
    side = 1
    for u in np.arange(.14, .97, every):
        p = np.array([np.interp(u, np.linspace(0, 1, 12), axis[:, k]) for k in range(3)]); side = -side
        l = half * min(1, (u + .15) / .42) * (1 - u) ** .5 * rng.uniform(.6, 1.1)
        if l > .05 * size:
            path = bend(p, turned(V(1, 0, 0), side * math.radians(rng.uniform(38, 62))), l, -side * .2, rng.uniform(-.1, .25), 7); s.tube(path, .0028 * size, .001 * size, wood, 4); stems.append((path, l / size))
    for path, l in stems:
        t = np.linspace(0, 1, len(path)); spread = np.arange(.12, 1.02, leaf * .3 / (np.linalg.norm(path[-1] - path[0]) + 1e-6))
        for i, u in enumerate(spread):
            q = np.array([np.interp(min(u, 1), t, path[:, k]) for k in range(3)]); d = unit(path[-1] - path[0]); last = i == len(spread) - 1
            e = turned(d, (0 if last else (-1) ** i * math.radians(rng.uniform(35, 75)))); e[2] = rng.uniform(-.35, .2); k = leaf * rng.uniform(.65, 1.1) * (1 - .3 * u)
            end = q + e * k
            if abs(end[1]) < size * .36 and end[0] < size * .99:
                s.leaf(q + V(0, 0, rng.uniform(-.02, .05) * size), e, unit(V(rng.normal() * .4, rng.normal() * .4, 1)), k, k * ratio, colours[rng.integers(len(colours))], outline, rng.uniform(.05, .35))
    return s


NEUTRAL = [(.42, .41, .37), (.52, .5, .44), (.35, .345, .31), (.6, .57, .49)]     # recoloured by the season


def frond(seed, length, half):
    """a fern's: leaflets both sides of the rib, each cut into lobes of its own"""
    s = Soup(seed); rng = s.rng
    axis = bend(V(0, 0, 0), V(1, 0, 0), length * .985, .02, .03, 12); s.tube(axis, .0045, .001, (.17, .2, .08), 5)
    for x in np.arange(.13, .985, .03):
        u = (x - .13) / .855; p = np.array([np.interp(x * length, axis[:, 0], axis[:, k]) for k in range(3)])
        l = half * .97 * min(1, (u + .16) / .36) * (1 - u) ** .72 + .004
        for side in (-1, 1):
            d = turned(V(1, 0, 0), side * math.radians(74 - 22 * u + rng.uniform(-4, 4)))
            path = bend(p, d, l, -side * .1, .12 + rng.uniform(-.05, .1), 6)
            green = np.array((.12, .215, .062)) * rng.uniform(.8, 1.25)
            s.tube(path, .0012, .0004, green * 1.2, 3)
            for w in np.arange(.05, .98, .0105 / max(l, .02)):
                q = np.array([np.interp(w, np.linspace(0, 1, 6), path[:, k]) for k in range(3)])
                for k in (-1, 1):
                    s.leaf(q, turned(d, k * math.radians(62)), (0, 0, 1), .0165 * (1 - w) ** .5 * min(1, l / .09) + .003, .0125 * (1 - .4 * w), green, ovate, .25, 1.1, 5)
    return s


def pinna(seed, size, half):
    """one leaflet of a fern's frond, cut into lobes, filling its cell"""
    s = Soup(seed); rng = s.rng; green = V(.12, .215, .062); s.tube([(0, 0, .001), (size * .97, 0, .001)], .0007, .0002, green * 1.35, 3)
    s.leaf((0, 0, 0), (1, 0, 0), (0, 0, 1), size * .98, half * .8, green, lambda u: (1 - u) ** .7, 0, 1.1, 8)
    for w in np.arange(.015, .96, .052):
        for k in (-1, 1):
            s.leaf((w * size, 0, k * 1e-4), turned(V(1, 0, 0), k * math.radians(58)), (0, 0, 1), half * 1.12 * (1 - w) ** .62 + .002, size * .068, green * rng.uniform(.85, 1.15), ovate, .15, 1.15, 6)
    return s


def one_leaf(seed, size, outline, ratio):
    """a single leaf with its veins, filling its cell"""
    s = Soup(seed); length, tint = size * .94, V(.5, .485, .43); half = lambda u: outline(np.array([u]))[0] * length * ratio / 2
    s.leaf((size * .03, 0, 0), (1, 0, 0), (0, 0, 1), length, length * ratio, tint, outline, 0, 1.3, 24)
    for u in np.arange(.12, .82, .15):
        for side in (-1, 1):
            t = np.linspace(0, 1, 5); v = np.minimum(u + .17 * t ** 1.3, .98); h = np.array([half(x) for x in v]) * t * .93
            s.tube(np.column_stack([size * .03 + v * length, side * h, h * .35 + .0002]), .0004, .0001, tint * 1.14, 3)
    return s


def floret(seed, size, tint):
    """one five-petalled flower, seen from above"""
    s = Soup(seed); rng = s.rng; r = size * .48; tint = V(*tint); broad = lambda u: np.clip(np.sin(np.pi * u ** 1.7), 0, 1) ** .5
    for i in range(5):
        w = i * 2 * math.pi / 5 + rng.normal() * .06; d = V(math.cos(w), math.sin(w), .12); up = V(rng.normal() * .1, rng.normal() * .1, 1)
        s.leaf(d * r * .05, d, up, r * rng.uniform(.88, .95), r * .92, tint * rng.uniform(.85, 1.15), broad, .12, .82, 10)
        s.leaf(d * r * .05 + V(0, 0, .0006), d, up, r * .48, r * .26, tint * .5, ovate, .1, 1, 6)
        s.leaf(V(0, 0, .002), turned(V(1, 0, .2), w + .6), (0, 0, 1), r * .2, r * .13, (.8, .62, .16), ovate, 0, 1, 4)
    return s


def ivy(seed, w, h):
    s = Soup(seed); rng = s.rng
    s.tube(bend(V(0, 0, -.02), V(1, 0, 0), w * .97, 0, 0, 12) + np.stack([np.zeros(12), np.sin(np.arange(12) * .9) * .012, np.zeros(12)], 1), .0035, .0015, (.2, .15, .1), 5)
    for _ in range(95):
        p = V(rng.uniform(.03, w * .9), rng.normal() * h * .24, rng.uniform(-.02, .03)); l = rng.uniform(.035, .06)
        p[1] = np.clip(p[1], -h / 2 + .062, h / 2 - .062)
        if p[0] + l > w:
            continue
        a = rng.uniform(-1.2, 1.2) if p[1] < 0 else rng.uniform(-1.2, 1.2)
        s.leaf(p, turned(V(1, 0, -.1), a), unit(V(rng.normal() * .3, rng.normal() * .3, 1)), l, l * .95, np.array((.085, .16, .06)) * rng.uniform(.7, 1.4),
               lambda u: np.interp(u, [0, .12, .3, .45, .6, 1], [.1, .75, 1, .55, .5, 0]), .12, 1.7, 12)
    return s


# ── the ground ────────────────────────────────────────────────────────
def cloud(seed, low, high, slope=1.):
    """seamless noise in a unit square, about -1…1: `low`…`high` waves across, the finer the fainter"""
    n = 1024; k = np.fft.fftfreq(n) * n; f = np.hypot(*np.meshgrid(k, k)); rng = np.random.default_rng(seed)
    band = np.where((f >= low) & (f <= high), np.maximum(f, 1) ** -(slope + 1), 0)
    g = np.fft.ifft2(np.fft.fft2(rng.normal(size=(n, n))) * band).real; g /= g.std() * 2

    def at(x, y):
        u, v = np.mod(x, 1) * n, np.mod(y, 1) * n; i, j = u.astype(int) % n, v.astype(int) % n; a, b = u - np.floor(u), v - np.floor(v)
        i1, j1 = (i + 1) % n, (j + 1) % n
        return (g[j, i] * (1 - a) + g[j, i1] * a) * (1 - b) + (g[j1, i] * (1 - a) + g[j1, i1] * a) * b
    return at


def wrapped(s, edge):
    """whatever crosses the tile's border comes in again on the other side"""
    v, f, c = s.mesh(); parts, half = [(v, f, c)], FLOOR_M / 2
    centre = v[f].mean(1)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            if (dx, dy) == (0, 0):
                continue
            q = centre + V(dx, dy, 0) * FLOOR_M; near = (np.abs(q[:, :2]) < half + edge).all(1)
            if near.any():
                parts.append((v + V(dx, dy, 0) * FLOOR_M, f[near], c))
    n, vs, fs, cs = 0, [], [], []
    for v, f, c in parts:
        vs.append(v); fs.append(f + n); cs.append(c); n += len(v)
    return np.concatenate(vs), np.concatenate(fs), np.concatenate(cs)


def soil(s, height, colour, n=420):
    """the earth under it all: a lumpy sheet a little wider than the tile"""
    half = FLOOR_M / 2 * 1.06; g = np.linspace(-half, half, n); x, y = np.meshgrid(g, g)
    z, tone = height(x, y)
    i, j = np.meshgrid(np.arange(n - 1), np.arange(n - 1), indexing='ij'); a = i * n + j
    f = np.concatenate([np.stack([a, a + 1, a + n + 1], -1).reshape(-1, 3), np.stack([a, a + n + 1, a + n], -1).reshape(-1, 3)])
    return np.stack([x, y, z], -1).reshape(-1, 3), f, (np.asarray(colour) * tone[..., None]).reshape(-1, 3)


def scatter(rng, n):
    return rng.uniform(-FLOOR_M / 2, FLOOR_M / 2, (n, 2))


def floor(seed=5):
    """a spruce wood's: old needles, moss in cushions, twigs, a few dead leaves"""
    s = Soup(seed); rng = s.rng
    lump, cushions = cloud(seed + 1, 2, 60, .9), cloud(seed + 2, 2, 90, .35)
    hill = lambda x, y: lump(x / FLOOR_M, y / FLOOR_M) * .012
    mossy = lambda x, y: cushions(x / FLOOR_M, y / FLOOR_M)
    p = scatter(rng, 75000); z = hill(p[:, 0], p[:, 1])
    a = rng.random(len(p)) * 2 * np.pi; l = rng.uniform(.012, .022, len(p))[:, None]
    d = np.stack([np.cos(a), np.sin(a), rng.normal(size=len(p)) * .18], 1); w = np.stack([-np.sin(a), np.cos(a), np.zeros(len(p))], 1) * .0011
    q = np.column_stack([p, z + rng.uniform(.001, .008, len(p))]); i = np.arange(len(p))[:, None] * 4
    tone = np.array([(.24, .14, .07), (.31, .2, .105), (.16, .095, .055)])[rng.integers(3, size=len(p))] * rng.uniform(.7, 1.3, (len(p), 1))
    s.add(np.stack([q - w, q + w, q + d * l + w * .4, q + d * l - w * .4], 1), np.concatenate([i + [0, 1, 2], i + [0, 2, 3]]), np.repeat(tone[:, None], 4, 1).reshape(-1, 3))
    m = scatter(rng, 90000); k = mossy(m[:, 0], m[:, 1]); m, k = m[k > .22], k[k > .22]                 # moss: short leafy shoots
    z = hill(m[:, 0], m[:, 1]) + np.clip(k - .22, 0, .6) * .03
    for _ in range(5):
        n = len(m); d = unit(np.column_stack([rng.normal(size=(n, 2)) * .8, np.ones(n)])); h = rng.uniform(.006, .014, (n, 1)); w = unit(np.cross(d, rng.normal(size=(n, 3)))) * .0017
        q = np.column_stack([m + rng.normal(size=(n, 2)) * .004, z]); i = np.arange(n)[:, None] * 3
        tone = np.array((.105, .16, .045)) * rng.uniform(.6, 1.5, (n, 1)) + np.array((.05, .045, 0)) * rng.random((n, 1))
        s.add(np.stack([q - w, q + w, q + d * h], 1), i + [0, 1, 2], np.repeat(tone[:, None], 3, 1).reshape(-1, 3))
    for x, y in scatter(rng, 190):                                                                  # twigs
        a = rng.random() * 6.28; path = bend(V(x, y, 0), V(math.cos(a), math.sin(a), 0), rng.uniform(.04, .24), rng.uniform(-.3, .3), 0, 6)
        path[:, 2] = hill(path[:, 0], path[:, 1]) + .006; s.tube(path, rng.uniform(.0015, .004), .001, np.array((.2, .15, .11)) * rng.uniform(.6, 1.3), 5)
    for x, y in scatter(rng, 85):
        a = rng.random() * 6.28; z = float(hill(np.array([x]), np.array([y]))[0]) + .012
        s.leaf(V(x, y, z), (math.cos(a), math.sin(a), 0), unit(V(rng.normal() * .3, rng.normal() * .3, 1)), rng.uniform(.03, .06), .03, np.array((.26, .16, .085)) * rng.uniform(.6, 1.3), serrated, -.12, 1.2)
    return wrapped(s, .12), soil(s, lambda x, y: (hill(x, y), 1 + .3 * cloud(3, 9, 200, .4)(x / FLOOR_M, y / FLOOR_M)), (.06, .042, .028))


def track(seed=8):
    """trodden earth: grit and small stones pressed into it, a few needles"""
    s = Soup(seed); rng = s.rng
    lump = cloud(21, 3, 260, .75); hill = lambda x, y: lump(x / FLOOR_M, y / FLOOR_M) * .008
    ico = np.array([(math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b)) for b in (-.6, 0, .6) for a in np.arange(9) / 9 * 2 * math.pi] + [(0, 0, 1)])
    faces = [f for r in range(2) for j in range(9) for f in ((r * 9 + j, r * 9 + (j + 1) % 9, (r + 1) * 9 + (j + 1) % 9), (r * 9 + j, (r + 1) * 9 + (j + 1) % 9, (r + 1) * 9 + j))] + [(18 + j, 18 + (j + 1) % 9, 27) for j in range(9)]
    p = scatter(rng, 5200); z = hill(p[:, 0], p[:, 1])
    for (x, y), h in zip(p, z):
        r = .0022 * (1 / max(.02, rng.random())) ** .62; r = min(r, .024); a = rng.random() * 6.28; k = rng.uniform(.6, 1.1)
        v = ico * V(r, r * k, r * rng.uniform(.4, .75)) * (1 + .16 * rng.normal(size=(28, 1)))
        v = np.column_stack([v[:, 0] * math.cos(a) - v[:, 1] * math.sin(a), v[:, 0] * math.sin(a) + v[:, 1] * math.cos(a), v[:, 2]])
        s.add(v + V(x, y, h - r * .12), faces, np.array([(.21, .19, .17), (.27, .235, .19), (.16, .15, .145)])[rng.integers(3)] * rng.uniform(.7, 1.25))
    q = scatter(rng, 3200); a = rng.random(len(q)) * 6.28; o = np.column_stack([q, hill(q[:, 0], q[:, 1]) + .002])
    d = np.stack([np.cos(a), np.sin(a), a * 0], 1) * .016; w = np.stack([-np.sin(a), np.cos(a), a * 0], 1) * .0009; i = np.arange(len(q))[:, None] * 4
    s.add(np.stack([o - w, o + w, o + d + w, o + d - w], 1), np.concatenate([i + [0, 1, 2], i + [0, 2, 3]]), (.17, .11, .06))
    return wrapped(s, .05), soil(s, lambda x, y: (hill(x, y), 1 + .22 * cloud(6, 6, 300, .3)(x / FLOOR_M, y / FLOOR_M)), (.125, .098, .072), 700)


# ── the camera ────────────────────────────────────────────────────────
def to_object(name, mesh, scale=1., at=(0, 0, 0), relief=None):
    v, f, c = mesh; me = bpy.data.meshes.new(name)
    me.vertices.add(len(v)); me.vertices.foreach_set('co', (v * scale + V(*at)).astype(np.float32).ravel())
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.astype(np.int32).ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, 3, dtype=np.int32))
    me.update(calc_edges=True)
    col = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
    col.data.foreach_set('color', np.column_stack([np.clip(c, 0, 1), np.ones(len(c))]).astype(np.float32).ravel())
    if relief is not None:
        col = me.color_attributes.new('relief', 'FLOAT_COLOR', 'POINT')
        col.data.foreach_set('color', np.column_stack([relief * .5 + .5, np.ones(len(relief))]).astype(np.float32).ravel())
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); me.materials.append(coat())
    return ob


def coat():
    """dull, and some of the light goes through"""
    m = bpy.data.materials.get('coat')
    if m:
        return m
    m = bpy.data.materials.new('coat'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    col = n.new('ShaderNodeVertexColor'); col.layer_name = 'col'
    a, b, mix, out = n.new('ShaderNodeBsdfDiffuse'), n.new('ShaderNodeBsdfTranslucent'), n.new('ShaderNodeMixShader'), n.new('ShaderNodeOutputMaterial')
    mix.inputs[0].default_value = .22
    l.new(col.outputs[0], a.inputs[0]); l.new(col.outputs[0], b.inputs[0]); l.new(a.outputs[0], mix.inputs[1]); l.new(b.outputs[0], mix.inputs[2]); l.new(mix.outputs[0], out.inputs[0])
    return m


def relief_as_colour():
    m = bpy.data.materials.new('relief'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    col, e, out = n.new('ShaderNodeVertexColor'), n.new('ShaderNodeEmission'), n.new('ShaderNodeOutputMaterial'); col.layer_name = 'relief'
    l.new(col.outputs[0], e.inputs[0]); l.new(e.outputs[0], out.inputs[0])
    return m


def normals_as_colour():
    m = bpy.data.materials.new('normals'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    g, k, e, out = n.new('ShaderNodeNewGeometry'), n.new('ShaderNodeVectorMath'), n.new('ShaderNodeEmission'), n.new('ShaderNodeOutputMaterial')
    k.operation = 'MULTIPLY_ADD'; k.inputs[1].default_value = (.5, .5, .5); k.inputs[2].default_value = (.5, .5, .5)
    l.new(g.outputs['Normal'], k.inputs[0]); l.new(k.outputs[0], e.inputs[0]); l.new(e.outputs[0], out.inputs[0])
    return m


def stage(side, px, depth=6.):
    """an empty scene under an even white sky, seen from straight above; `side`: metres across"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA', 'HIP', 'METAL'):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == kind
            sc.cycles.device = 'GPU'
            break
    sc.cycles.samples = 160; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 4
    sc.render.resolution_x = sc.render.resolution_y = px; sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    sc.world = bpy.data.worlds.new('sky'); sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = side; cam.clip_end = depth * 2
    ob = bpy.data.objects.new('cam', cam); ob.location = (0, 0, depth); sc.collection.objects.link(ob); sc.camera = ob
    return sc


def shoot(sc, path, raw=False):
    sc.view_settings.view_transform = 'Raw' if raw else 'Standard'
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)


def load(path):
    im = bpy.data.images.load(path); a = np.empty(im.size[0] * im.size[1] * 4, np.float32)
    im.pixels.foreach_get(a); return a.reshape(im.size[1], im.size[0], 4)


def save(path, a):
    im = bpy.data.images.new('out', a.shape[1], a.shape[0], alpha=True); im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set(np.clip(a, 0, 1).astype(np.float32).ravel()); im.filepath_raw = path; im.file_format = 'PNG'; im.save()


def bleed(a):
    """the colour under the transparent pixels: the nearest leaf's, or mipmaps fringe the edges"""
    colour, weight = a[..., :3] * a[..., 3:], a[..., 3:].copy(); out, have = colour.copy(), weight.copy()
    levels = [(colour, weight)]
    while levels[-1][0].shape[0] > 1:
        c, w = levels[-1]; h = c.shape[0] // 2
        levels.append((c.reshape(h, 2, h, 2, 3).sum((1, 3)), w.reshape(h, 2, h, 2, 1).sum((1, 3))))
    fill = levels[-1][0] / np.maximum(levels[-1][1], 1e-6)
    for c, w in reversed(levels[:-1]):
        fill = fill.repeat(2, 0).repeat(2, 1); k = np.clip(w * 4, 0, 1)
        fill = fill * (1 - k) + c / np.maximum(w, 1e-6) * k
    return np.concatenate([fill, a[..., 3:]], 2)


def render_sheet():
    make = {
        'bough_a': lambda: bough(1, 2.6, .86, .054, .04), 'bough_b': lambda: bough(2, 2.6, .8, .066, .14),
        'spray_a': lambda: bough(21, .9, .235, .056, .04), 'spray_b': lambda: bough(22, .9, .215, .066, .1),
        'spray_c': lambda: bough(23, .9, .22, .07, .04), 'spray_d': lambda: bough(24, .9, .19, .06, .12), 'dead': lambda: dead(4, 2.4, .66),
        'crown_a': lambda: twig(5, .95, .125, lobed, NEUTRAL, .62), 'crown_b': lambda: twig(6, .95, .11, serrated, NEUTRAL, .66),
        'bush_a': lambda: twig(7, .28, .068, ovate, NEUTRAL, .55, .15), 'bush_b': lambda: twig(8, .28, .06, serrated, NEUTRAL, .62, .14),
        'leaf_a': lambda: one_leaf(17, .06, ovate, .5), 'leaf_b': lambda: one_leaf(18, .06, serrated, .5),
        'pinna': lambda: pinna(19, .13, .0155), 'frond': lambda: frond(9, 1.1, .135), 'bloom_a': lambda: floret(10, .04, (.4, .36, .62)), 'bloom_b': lambda: floret(12, .04, (.47, .37, .6)), 'ivy': lambda: ivy(11, .6, .3)
    }
    sc = stage(4., SHEET)
    for name, (x, y, w, h, metres) in CELLS.items():
        k = w / 512 / metres                          # the sheet is 4 units wide: 512 px each
        middle = name.startswith('bloom')
        at = (x / 512 - 2 + (w / 1024 if middle else 0), 2 - y / 512 - h / 1024, 0)
        soup = make[name](); to_object(name, soup.mesh(), k, at, np.concatenate(soup.r))
    raw = os.path.join(OUT, 'sheet.png'); shoot(sc, raw); save(raw, bleed(load(raw)))
    bpy.context.view_layer.material_override = relief_as_colour()
    raw = os.path.join(OUT, 'sheet_n.png'); shoot(sc, raw, raw=True); a = bleed(load(raw)); a[..., 3] = 1; save(raw, a)


def render_ground(name, make):
    scattered, earth = make(); sc = stage(FLOOR_M, FLOOR_PX)
    to_object('scattered', scattered); to_object('earth', earth)
    file = os.path.join(OUT, name); shoot(sc, f'{file}.png')
    bpy.context.view_layer.material_override = normals_as_colour(); shoot(sc, f'{file}_n.png', raw=True)


def render_bark(px=512):
    """a spruce's: thin scales in upright plates, dark in the cracks. Seamless; no camera needed."""
    g = np.arange(px) / px; x, y = np.meshgrid(g, g)
    u, v = x + cloud(1, 2, 40, .6)(x, y) * .022, y + cloud(2, 2, 40, .6)(x, y) * .022
    first, second, pick = np.full((px, px), 9.), np.full((px, px), 9.), np.zeros((px, px))
    cols, rows = 16, 9
    for i in range(cols):
        for j in range(rows):
            c = np.random.default_rng(i * 97 + j); cx, cy = (i + .5 + c.uniform(-.42, .42)) / cols, (j + .5 * (i % 2) + c.uniform(-.48, .48)) / rows
            dx, dy = np.abs(u - cx) % 1, np.abs(v - cy) % 1
            d = np.hypot(np.minimum(dx, 1 - dx) * cols, np.minimum(dy, 1 - dy) * rows * .8) + c.uniform(-.12, .12); closer = d < first
            second = np.where(closer, first, np.minimum(second, d)); pick = np.where(closer, c.random(), pick); first = np.minimum(first, d)
    # a plate lifts at its rim and flakes; between the plates it is dark, but not everywhere
    crack = np.clip((second - first) / .42, 0, 1) ** .7; crack = 1 - (1 - crack) * (.55 + .45 * np.clip(cloud(7, 3, 20, .5)(x, y) + .5, 0, 1))
    h = crack * (.62 + .22 * pick) + .2 * cloud(4, 24, 250, .1)(x, y) + .16 * cloud(5, 5, 60, .3)(x, y)
    tone = np.array((.27, .205, .16)) * (.3 + .95 * np.clip(h, 0, 1.3))[..., None] * (.84 + .32 * pick)[..., None]
    lichen = np.clip(cloud(6, 4, 120, .3)(x, y) - .5, 0, .45)[..., None] * crack[..., None]
    tone = tone * (1 - lichen) + np.array((.27, .3, .235)) * lichen
    srgb = np.where(tone < .0031, tone * 12.92, 1.055 * np.clip(tone, 0, 1) ** (1 / 2.4) - .055)
    save(os.path.join(OUT, 'bark.png'), np.concatenate([srgb, np.ones((px, px, 1))], 2))


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    wanted = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['sheet', 'floor', 'track', 'bark']
    for job in wanted:
        {'sheet': render_sheet, 'floor': lambda: render_ground('floor', floor), 'track': lambda: render_ground('track', track), 'bark': render_bark}[job]()
