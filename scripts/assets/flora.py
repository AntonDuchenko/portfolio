"""Builds the wood: spruces, broadleaf trees, snags, bushes, ferns, grass, mushrooms. A plant is
its stems (tubes) and cards cut from the sheet flora_sheet.py photographed: bent, folded and hung
the way the boughs hang, lit as one crown and dark towards its inside. Shrubs and ferns are
modelled leaf by leaf.

    blender --background --factory-startup --python scripts/assets/flora.py

Writes assets-src/flora/flora.glb (committed): one mesh per plant and material, named
`<plant>|<material>`; flora.mjs dresses and packs it. `<plant>_low`: a lighter one, the low tier's.
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from flesh import write_glb                                   # noqa: E402
from flora_sheet import CELLS, OUT, SHEET, V, unit            # noqa: E402

UP = V(0, 1, 0)
PAD = 3 / SHEET                                               # the cell's edge: its neighbour must not bleed in


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Plant:
    def __init__(self, name, seed):
        self.name, self.rng, self.parts = name, np.random.default_rng(seed), {}

    def add(self, material, p, n, uv, c, f):
        lists = self.parts.setdefault(material, [[], [], [], [], [], 0])
        p = np.asarray(p, float).reshape(-1, 3); assert np.size(n) == p.size, f'{self.name}|{material}: a normal for every corner'
        c = np.asarray(c, float); c = np.repeat(c.reshape(-1, 1), 3, 1) if c.size == len(p) else np.broadcast_to(c, p.shape)
        for k, a in enumerate((p, unit(np.asarray(n, float).reshape(-1, 3)), np.asarray(uv, float).reshape(-1, 2), c, np.asarray(f, int).reshape(-1, 3) + lists[5])):
            lists[k].append(a)
        lists[5] += len(p)

    def tube(self, material, path, r, sides, shade=1., tile=.5, roots=None):
        """a round stem; `r`: radii along the path; the bark's tile is `tile` m wide; `roots`: how far
        out they run along the path, × the radius"""
        path = np.asarray(path, float); k = len(path); r = np.broadcast_to(np.asarray(r, float), k)
        t = unit(np.gradient(path, axis=0)); a = unit(np.cross(t, V(.31, .17, .93))); b = np.cross(t, a)
        ang = np.arange(sides + 1) / sides * 2 * np.pi
        out = a[:, None] * np.cos(ang)[None, :, None] + b[:, None] * np.sin(ang)[None, :, None]
        swell = np.ones((k, sides + 1))
        if roots is not None:                             # five ridges, no two alike, running out at the foot
            own = np.random.default_rng(len(self.name)); on = own.uniform(0, 2 * np.pi) + np.arange(5) * 2 * np.pi / 5 + own.normal(size=5) * .25; far = own.uniform(.4, 1.1, 5)
            ridge = sum(f * np.exp(-((np.angle(np.exp(1j * (ang - o)))) / .42) ** 2) for o, f in zip(on, far)); ridge[-1] = ridge[0]
            swell = 1 + np.asarray(roots)[:, None] * ridge
        p = path[:, None] + out * (r[:, None] * swell)[..., None]
        if roots is not None:
            around = np.roll(p[:, :-1], -1, 1) - np.roll(p[:, :-1], 1, 1); around = np.concatenate([around, around[:, :1]], 1)
            out = unit(np.cross(np.gradient(p, axis=0), around)); out *= np.sign((out * (p - path[:, None])).sum(-1, keepdims=True))
        along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]) / tile
        round_ = max(1, round(2 * math.pi * r.max() / tile))
        uv = np.stack(np.broadcast_arrays(ang[None] / (2 * np.pi) * round_, along[:, None]), -1)
        i, j = np.meshgrid(np.arange(k - 1), np.arange(sides), indexing='ij'); q = i * (sides + 1) + j; w = sides + 1
        f = np.concatenate([np.stack([q, q + 1, q + w + 1], -1).reshape(-1, 3), np.stack([q, q + w + 1, q + w], -1).reshape(-1, 3)])
        self.add(material, p, out, uv, np.repeat(np.broadcast_to(shade, k), sides + 1), f)

    def card(self, material, cell, grid, normal, shade, flip=False):
        """a strip of the sheet laid over `grid` [along][across]; the cell's left edge at grid[0].
        `cell`: its name, or a part of one: left, top, width, height in px"""
        x, y, w, h = CELLS[cell][:4] if isinstance(cell, str) else cell; m, n = grid.shape[:2]
        u = np.linspace(x / SHEET + PAD, (x + w) / SHEET - PAD, m); v = np.linspace(y / SHEET + PAD, (y + h) / SHEET - PAD, n)
        if flip:
            v = v[::-1]
        uv = np.stack(np.meshgrid(u, v, indexing='ij'), -1)
        i, j = np.meshgrid(np.arange(m - 1), np.arange(n - 1), indexing='ij'); q = i * n + j
        f = np.concatenate([np.stack([q, q + n, q + n + 1], -1).reshape(-1, 3), np.stack([q, q + n + 1, q + 1], -1).reshape(-1, 3)])
        # the front of the card is the side its light comes from
        face = np.cross(grid.reshape(-1, 3)[f[0, 1]] - grid.reshape(-1, 3)[f[0, 0]], grid.reshape(-1, 3)[f[0, 2]] - grid.reshape(-1, 3)[f[0, 0]])
        if np.dot(face, np.asarray(normal).reshape(-1, 3).mean(0)) < 0:
            f = f[:, ::-1]
        shade = np.asarray(shade, float); tinted = shade.ndim == 2 and shade.shape[1] == 3      # a colour, or how light it is
        self.add(material, grid, np.broadcast_to(normal, grid.shape), uv, shade[0] if tinted else np.broadcast_to(shade, grid.shape[:2]).ravel(), f)

    def meshes(self):
        return [{'name': f'{self.name}|{m}', 'position': np.concatenate(p), 'normal': np.concatenate(n), 'uv': np.concatenate(uv), 'color': np.concatenate(c), 'index': np.concatenate(f)}
                for m, (p, n, uv, c, f, _) in self.parts.items()]


def tris(plant):
    return sum(len(m['index']) for m in plant.meshes())


# ── the crown's own light and shade ──────────────────────────────────
def settle(tree, material, cell=.12, tone=1., cover=.45, own=.45):
    """What a crown of cards lacks to look full: every corner is as dark as the green round it hides
    the sky from it, and turned to where the green thins out, so a bough is lit as one round mass,
    not as the sheets it is made of. The green is weighed on a grid and looked through from each
    corner. `cell`: m, about a fortieth of the crown; `tone`: each
    corner's own; `cover`: how much of a card is leaf; `own`: how much the leaf's own normal counts"""
    lists = tree.parts[material]; p, n, f = np.concatenate(lists[0]), np.concatenate(lists[1]), np.concatenate(lists[4])
    a, b, c = p[f[:, 0]], p[f[:, 1]], p[f[:, 2]]; area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    low = p.min(0) - 1; size = np.ceil((p.max(0) + 1 - low) / cell).astype(int); weight = np.zeros(size)
    for u, v in ((1 / 6, 1 / 6), (2 / 3, 1 / 6), (1 / 6, 2 / 3), (1 / 3, 1 / 3)):
        np.add.at(weight, tuple(((a + (b - a) * u + (c - a) * v - low) / cell).astype(int).T), area * cover / 4)
    wave = np.fft.rfftn(weight / cell ** 3); k2 = sum(np.meshgrid(*[np.fft.fftfreq(m, cell) ** 2 for m in size[:2]], np.fft.rfftfreq(size[2], cell) ** 2, indexing='ij'))
    blurred = lambda sigma: np.maximum(np.fft.irfftn(wave * np.exp(-2 * np.pi ** 2 * sigma ** 2 * k2), size, (0, 1, 2)), 0)
    dense, broad = blurred(.75 * cell), blurred(1.7 * cell)
    look_up = lambda grid, at: grid[tuple(np.clip(((at - low) / cell).astype(int), 0, size - 1).T)]
    i = np.arange(90) + .5; y = 1 - 2 * i / 90; r = np.sqrt(1 - y * y); rays = np.column_stack([r * np.cos(i * 2.39996), y, r * np.sin(i * 2.39996)])
    open_, total = np.zeros(len(p)), 0.
    for d in rays:
        w = max(.12, .45 + .55 * d[1]); depth = sum(look_up(dense, p + d * s) for s in np.arange(1.2, 21, 1.33) * cell) * 1.33 * cell
        open_ += w * np.exp(-.55 * depth); total += w
    open_ /= total; open_ = np.clip(open_ / np.percentile(open_, 96), 0, 1.1)
    out = -np.stack([look_up(g, p) for g in np.gradient(broad)], 1); steep = np.linalg.norm(out, axis=1, keepdims=True)
    lists[1][:] = [unit(unit(out) * steep / (steep + np.median(steep)) * 1.5 + n * own + UP * .1)]
    shade = .22 + .78 * open_ ** 1.1
    lists[3][:] = [shade[:, None] * np.ones(3) * tone]


# ── the spruce ────────────────────────────────────────────────────────
FLAT = ('spray_a', 'spray_b', 'spray_c', 'spray_d')


def lay(tree, cells, foot, d, length, roll, sag, steps=2, wide=1., material='Leaves_Pine', face=UP):
    """a spray growing from `foot` along `d`, bending down by `sag` of its length, its upper side to `face`"""
    rng = tree.rng; cell = cells[rng.integers(len(cells))]; _, _, w, h, _ = CELLS[cell]
    side = np.cross(d, face) if abs(d @ face) < .95 else V(math.cos(roll * 7), 0, math.sin(roll * 7)); side = unit(side)
    side = side * math.cos(roll) + np.cross(side, d) * math.sin(roll); t = np.linspace(0, 1, steps + 1)[:, None]
    mid = foot + d * length * t - UP * sag * length * t ** 2; half = side * length * h / w / 2 * wide
    front = np.cross(side, d); front = front if front @ face >= 0 else -front
    tree.card(material, cell, np.stack([mid - half, mid + half], 1), front, 1, rng.random() < .5)


def bough(tree, foot, turn, length, rise, tip, fine, low):
    """A bough as it is seen from the path, 10–30 m away and from below: a paw that slopes outwards
    and falls off to both sides like a roof, so it shows its face from everywhere. (Level plates, each
    neat from close by, were torn strips on a bare pole from there — review.) One wide picture carries
    it, sprays break its outline (`fine`: their own chance; `low`: two and one at the end)"""
    rng = tree.rng; t = np.linspace(0, 1, 9); a = rise + (tip - rise) * t ** 1.8; yaw = turn + rng.normal() * .16 * t ** 2
    step = length / 8 * np.stack([np.cos(a) * np.cos(yaw), np.sin(a), np.cos(a) * np.sin(yaw)], 1); spine = foot + np.concatenate([[V(0, 0, 0)], np.cumsum(step[:-1], 0)])
    at = lambda s: np.array([np.interp(s, t, spine[:, i]) for i in range(3)]); way = lambda s: unit(at(min(1, s + .06)) - at(s - .06))
    cell = ('bough_a', 'bough_b')[rng.integers(2)]; x, y, w, h, _ = CELLS[cell]; k = [0, 4, 8] if low else [0, 2, 5, 8]
    across = unit(np.cross(way(.5), UP)); half = length * h / w / 2 * 1.12; roll = rng.normal() * .16; fall = rng.uniform(.5, .8)
    left, right = (across * j * math.cos(roll) + UP * (j * math.sin(roll) - fall) for j in (-1, 1)); flip = rng.random() < .5
    grid = np.stack([spine[k] + left * half, spine[k], spine[k] + right * half], 1); n = unit(np.cross(across, way(.5))); n = n if n[1] > 0 else -n
    tree.card('Leaves_Pine', cell, grid, np.broadcast_to(np.stack([unit(n - across * .5), n, unit(n + across * .5)]), grid.shape), 1, flip)
    if length > .8 and not low:
        tree.tube('Bark_NormalTree', spine[[0, 3, 6]] - UP * .015, [.012 * length + .004, .007 * length + .003, .003], 3, .35, .55)
    count = 2 if low else int(np.clip(3 + 3 * length, 3, 9)); side = fine.choice([-1, 1])
    for i in range(count):
        s = .12 + .8 * (i + fine.random() * .7) / count; d = way(s); over = unit(np.cross(d, UP)); side = -side; angle = math.radians(60 - 30 * s + fine.normal() * 8)
        size = min(1.05, (.42 * length + .1) * min(1, (s + .12) / .4) ** .7 * (1 - s) ** .4 * fine.uniform(.85, 1.2) + .08)
        e = unit(d * math.cos(angle) + over * side * math.sin(angle) - UP * fine.uniform(.15, .5))
        lay(tree, FLAT, at(s) + UP * fine.uniform(-.05, .03), e, size * (1.25 if low else 1), fine.normal() * .35, fine.uniform(.02, .14), 1 if low else 2, 1.1)
    for roll in (fine.normal() * .3, 1.2 + fine.normal() * .3)[:1 if low else 2]:                              # the end, two sprays across one another
        lay(tree, FLAT, at(.74), way(.88), length * .3 + .1, roll, .04, 1 if low else 2)


FOOT = [-.2, .12, .25, .38, .6]                                  # rings of a trunk where it meets the ground (.25), deep enough for a slope
roots = lambda y: .75 * np.exp(-np.maximum(y, 0) / .32)


def spruce(name, seed, height, reach, bare, weep, low=False, boughs=5):
    """`bare`: how much of the trunk's foot carries no green; `weep`: how far the lower boughs sink"""
    tree = Plant(name, seed); rng = tree.rng
    y = np.concatenate([FOOT, np.linspace(1, height * .985, 9)]); bend = np.random.default_rng(seed + 9).uniform(-1, 1, 4) * .012 * height
    wander = np.stack([bend[j] * np.sin(y / height * 3 + bend[j + 2] * 9) for j in (0, 1)], 1)
    path = np.column_stack([wander[:, 0] - wander[0, 0], y - .25, wander[:, 1] - wander[0, 1]]); r0 = height * .0165
    r = r0 * (1 - np.maximum(y, 0) / height) ** .85 + .006 + r0 * .6 * np.exp(-np.maximum(y, 0) / (height * .045))
    tree.tube('Bark_NormalTree', path, r, 9 if low else 18, .34 + .66 * np.exp(-(y / (bare * 1.3 + .3)) ** 2), .55, roots(y))
    stem = lambda h: V(np.interp(h, y, path[:, 0]), h, np.interp(h, y, path[:, 2]))
    h, k = bare, 0; fine = np.random.default_rng(seed + 50)
    while h < height * .955:
        u = (h - bare) / (height - bare); span = reach * (1 - u) ** .82 * (.72 + .28 * smooth(u, 0, .12)) + .1
        count = boughs if .06 < u < .75 else 4
        for i in range(count):
            turn = k * .9 + i * 2 * math.pi / count + rng.normal() * .22; length = span * (rng.uniform(.74, 1.1) if rng.random() > .12 else .5)
            rise = -weep + (weep + .55) * u ** 1.3 + rng.normal() * .09
            bough(tree, stem(h + rng.normal() * .1), turn, length, rise, rise * .5 + .12 + .3 * u, fine, low)
        for i in range(3):                                    # short ones between the whorls close the crown round the trunk
            turn = k * 1.7 + i * 2.1 + rng.normal() * .3; d = unit(V(math.cos(turn), -.55 + .5 * u, math.sin(turn))); between = h + (.1 + .1 * i) * height / 9
            lay(tree, FLAT, stem(between), d, span * .42 + .18, (.5 if i % 2 else -.5) + rng.normal() * .2, .1, 1, 1.5)
        k += 1; h += (.52 - .3 * u) * height / 9
    for i in range(3):                                        # the leader
        lay(tree, FLAT, stem(height * (.9 + .03 * i)), unit(UP + V(rng.normal(), 0, rng.normal()) * .05), height * .08, i * 1.05, 0, 1, .6)
    settle(tree, 'Leaves_Pine')
    if not low:                                               # dead branches under the crown, forked and bare (cards of them caught the moon as pale rags)
        for _ in range(9):
            h = rng.uniform(.35, 1.2) * bare; turn = rng.random() * 6.28; out = V(math.cos(turn), rng.uniform(-.25, .1), math.sin(turn)); l = reach * rng.uniform(.22, .45)
            way = limb(tree, 'Bark_NormalTree', stem(h), stem(h) + out * l, .009, .003, 3, 3, .1, .5)
            for j in range(5):
                at = way[1 + j % 3]; e = unit(out + unit(np.cross(out, UP)) * (-1) ** j * rng.uniform(.6, 1.2) + UP * rng.normal() * .3)
                limb(tree, 'Bark_NormalTree', at, at + e * l * rng.uniform(.2, .42), .004, .0015, 3, 1, .1, .55)
    return tree


# ── broadleaf trees, snags ────────────────────────────────────────────
def limb(tree, material, a, b, r0, r1, sides, steps, sag, shade):
    """a branch from a to b, leaving a upwards and bending over"""
    t = np.linspace(0, 1, steps + 1)[:, None]; l = np.linalg.norm(b - a)
    path = a + (b - a) * t + UP * sag * l * (t * (1 - t)) * 2 + tree.rng.normal(size=(steps + 1, 3)) * l * .025 * (t * (1 - t) * 4)
    tree.tube(material, path, np.linspace(r0, r1, steps + 1), sides, shade)
    return path


def groups(points, k, rng):
    """k-means, a few rounds"""
    c = points[rng.permutation(len(points))[:k]]
    for _ in range(8):
        own = np.argmin(np.linalg.norm(points[:, None] - c[None], axis=2), 1)
        c = np.array([points[own == i].mean(0) if (own == i).any() else c[i] for i in range(k)])
    return own, c


def broadleaf(name, seed, height, reach, clusters, low=False, crown=('crown_a', 'crown_b'), leaves='Leaves_NormalTree'):
    tree = Plant(name, seed); rng = tree.rng; bark = 'Bark_NormalTree'
    centre, size = V(0, height * .64, 0), V(reach, height * .36, reach)
    d = unit(rng.normal(size=(clusters * 3, 3)) + V(0, .25, 0)); lumps = 1 + .16 * np.sin(d @ V(5.1, 3.3, 2.2) + seed) + .1 * np.sin(d @ V(-3.7, 6.1, 7.3))
    pts = centre + d * size * (rng.uniform(.5, 1, (len(d), 1)) ** .5 * lumps[:, None]); pts = pts[pts[:, 1] > height * .3][:clusters]
    fork = V(rng.normal() * .15, height * .3, rng.normal() * .15); r0 = height * .024
    y = np.concatenate([np.array(FOOT) / (fork[1] + .24), np.linspace(.36, 1, 5)]); trunk = np.column_stack([fork[0] * y ** 2, -.24 + (fork[1] + .24) * y, fork[2] * y ** 2])
    tree.tube(bark, trunk, r0 * (1 - .3 * y) + r0 * .9 * np.exp(-np.maximum(y, 0) * 9), 9 if low else 18, np.linspace(1, .8, len(y)), .7, roots(y * (fork[1] + .24)))
    own, mids = groups(pts, 8, rng)
    for i, m in enumerate(mids):
        mine = pts[own == i]
        if not len(mine):
            continue
        a, b = trunk[-1 - i % 2], fork + (m - fork) * .62
        big = limb(tree, bark, a, b, r0 * .5, r0 * .2, 4 if low else 7, 3 if low else 5, .22, .7)
        sub, twigs = groups(mine, min(len(mine), 4), rng)
        for j, q in enumerate(twigs):
            small = limb(tree, bark, big[-1 - j % 2], big[-1] + (q - big[-1]) * .7, r0 * .19, r0 * .07, 3 if low else 5, 2 if low else 3, .15, .6)
            for p in () if low else mine[sub == j]:
                limb(tree, bark, small[-1], p, r0 * .07, r0 * .02, 3, 1, .1, .6)
    for p in pts:
        light = unit((p - centre) / size + V(0, .35, 0))
        for _ in range(3 if low else 4):
            d = unit(light + rng.normal(size=3) * .75 - UP * .1); l = rng.uniform(.8, 1.25) * (1.35 if low else 1)
            lay(tree, crown, p - d * l * .4, d, l, rng.random() * 3.14, rng.uniform(.05, .35), 1 if low else 2, 1., leaves)
    settle(tree, leaves)
    return tree


def snag(name, seed, height):
    """a dead spruce: the top broken off, bare branches, twigs left on some"""
    tree = Plant(name, seed); rng = tree.rng; bark = 'Bark_DeadTree'
    y = np.concatenate([FOOT, np.linspace(1.1, height, 9)]); wander = np.cumsum(rng.normal(size=(len(y), 2)) * np.gradient(y)[:, None], 0) * .012; r0 = height * .017
    path = np.column_stack([wander[:, 0] - wander[0, 0], y - .3, wander[:, 1] - wander[0, 1]])
    r = r0 * (1 - .82 * y / height) + r0 * .9 * np.exp(-np.maximum(y, 0) / (height * .02)); r[-1] = .012
    tree.tube(bark, path, r, 16, 1, .55, roots(y))
    for k in range(46):
        u = .16 + .8 * (k + rng.random()) / 46; a = V(*[np.interp(u * height, y, path[:, i]) for i in range(3)])
        turn = k * 2.399; l = height * .24 * (1 - u) ** .7 * rng.uniform(.35, 1.1) + .15; out = V(math.cos(turn), rng.uniform(-.35, .05), math.sin(turn))
        limb(tree, bark, a, a + unit(out) * l, r0 * (.3 - .2 * u), .006, 4, 3, .12, .85)
        if k % 3:
            a = a + unit(out) * l * .25; w = l * 1.05; half = w * 576 / 1024 / 2; side = unit(np.cross(out, UP) + UP * rng.normal() * .5) * half
            tree.card('Leaves_Pine', 'dead', np.stack([np.stack([a - side, a + side]), np.stack([a + out * w - side - UP * w * .12, a + out * w + side - UP * w * .12])]), UP * .7 + out * .5, .5)
    return tree


# ── the undergrowth ───────────────────────────────────────────────────
def leafed(tree, material, shoots, rng):
    """real leaves along every shoot, in turn on both sides, on a stalk, each folded along its rib (four
    triangles, `leaf_a`/`leaf_b` of the sheet across them). Returns each corner's own tone"""
    tones = []
    for foot, d, length, _, sag, face in shoots:
        side, n = unit(np.cross(d, face)), 8; p, nrm, uv, f = [], [], [], []
        for i in range(n):
            t = .12 + .88 * i / (n - 1); q = foot + d * length * .82 * t - UP * sag * length * t * t; last = i == n - 1
            e = unit(d * (1 if last else .55) + side * (0 if last else (-1) ** i * .9) + rng.normal(size=3) * .22 - UP * .08)
            up = unit(face + rng.normal(size=3) * .38); up = unit(up - e * (up @ e)); w = np.cross(up, e); k = rng.uniform(.042, .066) * (1.08 - .3 * t)
            x, y, cw, ch = CELLS[('leaf_a', 'leaf_b')[rng.integers(2)]][:4]
            shape = ((0, 0), (.24, .23), (.24, -.23), (.62, .2), (.62, -.2), (1, 0))          # along, across: inside the picture's outline
            p += [q + e * k * u + w * k * v + up * k * (abs(v) * .32 - .12 * u * u) for u, v in shape]
            nrm += [unit(up - w * np.sign(v) * .4 + e * .25 * u) for u, v in shape]
            uv += [((x + cw * (.04 + .92 * u)) / SHEET, (y + ch * (.5 + 1.84 * v)) / SHEET) for u, v in shape]
            f += [[6 * i + j for j in t] for t in ((0, 3, 1), (0, 5, 3), (0, 2, 4), (0, 4, 5))]; tones += [rng.uniform(.68, 1.2)] * 6
        x, y, cw, ch = CELLS['leaf_a'][:4]; stalk = side * .0022                                  # the twig they grow on: a sliver, dark
        p += [foot - stalk, foot + stalk, foot + d * length * .84 - UP * sag * length]; nrm += [face] * 3; uv += [((x + cw * .3) / SHEET, (y + ch * .5) / SHEET)] * 3
        f += [[6 * n, 6 * n + 2, 6 * n + 1]]; tones += [.3] * 3
        tree.add(material, p, nrm, uv, np.ones(6 * n + 3), f)
    return np.array(tones)[:, None]


def shrub(name, seed, radius, height, heads, low=False):
    """Stems from one root, rising and bowing out, forking under their leaves; short shoots all round
    every twig, leaning out and to the light. Each leaf is modelled (`low`: a card per shoot): cards seen edge-on
    smeared theirs into stripes (review). `heads`: of bloom at the shoots' ends, a part of its own
    (`Flowers`): undergrowth.ts leaves it out of the shrubs that do not flower"""
    tree = Plant(name, seed); rng = tree.rng; leaves = 'Leaves_TwistedTree'
    mid, size = V(0, height * .4, 0), V(radius, height * .6, radius); shoots, ends = [], []

    def shoot_round(at, start, n):
        a = unit(np.cross(at(1) - at(0), V(.3, .2, 1))); b = unit(np.cross(at(1) - at(0), a)); spin = rng.random() * 6.28
        for i in range(n):
            s = start + (1 - start) * i / (n - 1); p = at(s); way = unit(at(s) - at(s - .1)); out = unit((p - mid) / size); spin += 2.39996
            tip = i == n - 1; e = unit(way * (1.4 if tip else .6) + (a * math.cos(spin) + b * math.sin(spin)) * (.2 if tip else .85) + out * .4 + UP * .25)
            l = rng.uniform(.15, .23); e[1] = max(e[1], (.04 - p[1]) / l); e = unit(e)
            shoots.append((p, e, l, rng.normal() * .3, rng.uniform(.05, .3), unit(out * .6 + UP * .6 + rng.normal(size=3) * .3)))
            if tip:
                ends.append((p + e * l * .8, unit(out + UP * .5)))

    n = 20
    for k in range(n):
        tilt = math.radians(8 + 92 * ((k + .5) / n) ** .8); turn = k * 2.39996 + rng.normal() * .15
        d = V(math.sin(tilt) * math.cos(turn), math.cos(tilt), math.sin(tilt) * math.sin(turn)); lump = 1 + .1 * np.sin(d @ V(4.7, 3.1, 1.3) + seed)
        root = V(d[0], 0, d[2]) * rng.uniform(.03, .1) - UP * .12; end = mid + d * size * lump * rng.uniform(.7, .95); end[1] = max(end[1], .16)
        knee = root + (end - root) * V(.3, .5, .3) + UP * height * .28
        stem = lambda s: root * (1 - s) ** 2 + knee * 2 * s * (1 - s) + end * s ** 2
        tree.tube('Bark_NormalTree', [stem(s) for s in (0, .35, .7, 1)], [.0115, .0085, .005, .002], 3 if low else 4, [.45, .4, .5, .6], .3)
        shoot_round(stem, .45, 9); spin = rng.random() * 6.28
        for s in (.42, .56, .7, .84):
            p = stem(s); way = unit(stem(s) - stem(s - .1)); a = unit(np.cross(way, V(.3, .2, 1))); b = np.cross(way, a); spin += 2.39996
            d = unit(way * .7 + (a * math.cos(spin) + b * math.sin(spin)) * .9 + unit((p - mid) / size) * .5); l = rng.uniform(.24, .4) * (1.25 - .6 * s); d[1] = max(d[1], (.06 - p[1]) / l)
            twig = lambda t: p + d * l * t + UP * .15 * l * t * t
            if not low:
                tree.tube('Bark_NormalTree', [twig(0), twig(1)], [.005, .002], 3, [.35, .4], .3)
            shoot_round(twig, .3, 6)
    if not low:
        settle(tree, leaves, .055, leafed(tree, leaves, shoots, np.random.default_rng(seed)), 1, .9)
    else:
        for foot, d, l, roll, sag, face in shoots:
            lay(tree, ('bush_a', 'bush_b'), foot, d, l, roll, sag, 1, 1.1, leaves, face)
        settle(tree, leaves, .055)
    rng = np.random.default_rng(seed); ends.sort(key=lambda e: -(e[0] @ V(.3, 1, .3) + np.hypot(e[0][0], e[0][2]) * .8))      # on the outside, where it is light
    for p, face in ends[:heads]:
        a = unit(np.cross(face, rng.normal(size=3))); b = np.cross(face, a); r = rng.uniform(.042, .062); n = 5 if low else 13
        for i in range(n):
            tilt = math.radians(88) * math.sqrt((i + .3) / n); turn = i * 2.39996 + rng.normal() * .2; q = unit(face * math.cos(tilt) + (a * math.cos(turn) + b * math.sin(turn)) * math.sin(tilt) + rng.normal(size=3) * .12)
            x = unit(np.cross(q, rng.normal(size=3))); y = np.cross(q, x); w = r * (.62 if low else .36) * rng.uniform(.85, 1.15); at = p + face * r * .1 + q * r * rng.uniform(.75, 1)
            tree.card('Flowers', ('bloom_a', 'bloom_b')[rng.integers(2)], np.stack([np.stack([at + x * w * u + y * w * v for v in (-1, 1)]) for u in (-1, 1)]), q, (.62 + .38 * math.cos(tilt)) * rng.uniform(.8, 1.15))
    return tree


def fern(name, seed, reach, low=False):
    """a shuttlecock of fronds arching out; every leaflet hangs from the rib by itself (`low`: a card per frond)"""
    tree = Plant(name, seed); rng = tree.rng; n = 13
    for k in range(n):
        turn = k * 2.39996 + rng.normal() * .15; out = V(math.cos(turn), 0, math.sin(turn)); across = V(-out[2], 0, out[0]); young = k >= 10
        l = reach * (1.32 if not young else .85) * rng.uniform(.85, 1.1); m = 7; t = np.linspace(0, 1, m)
        rise, fall = (1.25, 1.75) if young else (1.0 + rng.normal() * .1, 1.55 + rng.normal() * .15)
        a = rise - fall * t ** 1.15; step = l / (m - 1)                         # its slope along the way
        x, y = np.concatenate([[0], np.cumsum(np.cos(a[:-1]) * step)]), np.concatenate([[0], np.cumsum(np.sin(a[:-1]) * step)])
        spine = out * (.03 + x)[:, None] + UP * (y - .04)[:, None]; half = l * .125 * 1.25; twist = rng.normal() * .22
        side = across * math.cos(twist) + UP * math.sin(twist); up = np.stack([-np.sin(a)[:, None] * out + np.cos(a)[:, None] * UP], 0)[0]
        grid = np.stack([spine - side * half + up * half * .28, spine, spine + side * half + up * half * .28], 1)
        nrm = np.stack([unit(up + UP * .5 + across * .3), unit(up + UP * .5), unit(up + UP * .5 - across * .3)], 1)
        light = lambda t: (.32 + .68 * smooth(t, .05, .7)) * (1.15 if young else 1)
        if low:
            tree.card('Leaves', 'frond', grid, nrm, light(t)[:, None]); continue
        tree.tube('Leaves', spine, np.linspace(.0055, .0015, m), 3, light(t) * .8, 1e3)      # 1e3: one spot of the sheet
        for u in np.linspace(.13, .985, 25):
            at = V(*[np.interp(u, t, spine[:, j]) for j in range(3)]); way = unit(V(*[np.interp(min(u + .05, 1), t, spine[:, j]) - np.interp(u - .05, t, spine[:, j]) for j in range(3)]))
            w = (u - .13) / .855; long = l * .13 * min(1, (w + .16) / .36) * (1 - w) ** .72 + .006; top = unit(np.cross(way, side)); top = top if top[1] > 0 or abs(top[1]) < .2 and top @ up[3] > 0 else -top
            for k in (-1, 1):
                d = unit(side * k + way * (.3 + .35 * w + rng.normal() * .06) + top * rng.uniform(.1, .4)); b = unit(np.cross(top, d)) * long * .15; sag = rng.uniform(.15, .4) * long
                mid, end = at + d * long * .5 - UP * sag * .25, at + d * long - UP * sag
                x, y0, cw, ch = CELLS['pinna'][:4]; uv = [((x + cw * (.01 + .97 * a)) / SHEET, (y0 + ch * (.5 + .46 * e)) / SHEET) for a, e in ((0, -1), (0, 1), (.5, -1), (.5, 1), (1, -.4), (1, .4))]
                tree.add('Leaves', [at - b, at + b, mid - b, mid + b, end - b * .4, end + b * .4], np.tile(unit(top + UP * .4 + d * .2), (6, 1)), uv, light(u) * rng.uniform(.8, 1.15) * np.ones(6), [[0, 2, 3], [0, 3, 1], [2, 4, 5], [2, 5, 3]])
    return tree


def creeper(name, seed, width, height):
    """ivy on a wall (z = 0, facing +z), hung from y = 0: strands running down, close at the top and
    ragged below"""
    tree = Plant(name, seed); rng = tree.rng; n = 11
    for k in range(n):
        at = V((k + .5) / n * width - width / 2 + rng.normal() * .05, rng.uniform(-.12, .06), 0); turn = rng.normal() * .25
        left = height * rng.uniform(.35, 1) * (1 - .45 * abs(2 * at[0] / width) ** 2)
        while left > .1:
            l = rng.uniform(.5, .7); d = V(math.sin(turn), -math.cos(turn), 0); across = V(math.cos(turn), math.sin(turn), 0) * l * rng.uniform(.26, .36); lift = rng.uniform(.05, .13)
            t = np.linspace(0, 1, 3)[:, None]; mid = at + d * l * t + V(0, 0, 1) * (lift + .03 * np.sin(t * math.pi)); back = V(0, 0, .045)
            tree.card('Leaves', 'ivy', np.stack([mid - across - back, mid, mid + across - back], 1), np.stack([[unit(V(-.5, .45, 1)), unit(V(0, .5, 1)), unit(V(.5, .45, 1))]] * 3), rng.uniform(.65, 1.1), rng.random() < .5)
            at = at + d * l * .8; left -= l * .8; turn = turn * .5 + rng.normal() * .3
    return tree


def sprig(name):
    """the end of a bough, 1 m long, up +y: two crossed cards (the garlands, wreaths and window boxes)"""
    tree = Plant(name, 0); x, y, w, h = CELLS['bough_a'][:4]; l = w * .34; root, half = V(x + w - PAD * SHEET, y + h / 2), (45, 150)      # px: narrow where it is stuck in
    for side, n in ((V(1, 0, 0), V(0, 0, 1)), (V(0, 0, 1), V(1, 0, 0))):
        p = [UP * v + side * k * half[v] / l for v in (0, 1) for k in (-1, 1)]; uv = [(root + (-l * (1 - v), k * half[v])) / SHEET for v in (0, 1) for k in (-1, 1)]
        tree.add('Leaves_Pine', p, np.broadcast_to(n, (4, 3)), uv, np.ones(4), [[0, 1, 3], [0, 3, 2]])
    return tree


DARK, GREEN, STRAW = V(.018, .03, .012), V(.09, .15, .05), V(.28, .26, .12)


def blades(name, seed, n, radius, height, width, stretch, steps, heads=0):
    """a tussock: thin blades rising from one root and bowing over, a few of them dry; `stretch`:
    the scale it is laid with (undergrowth.ts, ground.ts), taken back out of the model"""
    tree = Plant(name, seed); rng = tree.rng; inv = 1 / V(stretch[0], stretch[1], stretch[0])

    def blade(root, out, h, lean, w, dry, tip=1.):
        t = np.linspace(0, 1, steps + 1); across = V(-out[2], 0, out[0]); turn = rng.normal() * .6; side = across * math.cos(turn) + out * math.sin(turn)
        p = root + out * (lean * h * t ** 2.1)[:, None] + UP * (h * (t - .3 * lean * t ** 3))[:, None]; half = (w / 2 * (1 - t ** 2.2))[:, None]
        v = np.concatenate([np.stack([p[:-1] - side * half[:-1], p[:-1] + side * half[:-1]], 1).reshape(-1, 3), p[-1:]])
        i = np.arange(steps - 1)[:, None] * 2; f = np.concatenate([i + [0, 1, 3], i + [0, 3, 2], [[2 * steps - 2, 2 * steps - 1, 2 * steps]]])
        tone = rng.uniform(.75, 1.25); base = GREEN * (1 - dry) + STRAW * dry
        c = DARK + (base * tone - DARK) * np.minimum(1, t * 1.7)[:, None] + (STRAW - GREEN) * .25 * (t ** 3)[:, None] * tip
        tree.add('Grass', v * inv, np.broadcast_to(unit(UP + out * .35), v.shape), np.zeros((len(v), 2)), np.concatenate([np.repeat(c[:-1], 2, 0), c[-1:]]), f)
        return p

    for k in range(n):
        turn = rng.random() * 6.28; out = V(math.cos(turn), 0, math.sin(turn)); r = radius * .32 * math.sqrt(rng.random())
        root = V(math.cos(turn + rng.normal()) * r, -.03, math.sin(turn + rng.normal()) * r); h = height * rng.uniform(.45, 1) ** .8
        blade(root, out, h, rng.uniform(.12, .95) ** 1.2, width * rng.uniform(.7, 1.2), float(rng.random() < .22) * rng.uniform(.5, 1))
    for _ in range(heads):                                    # stalks with a loose ear
        turn = rng.random() * 6.28; out = V(math.cos(turn), 0, math.sin(turn)); p = blade(V(0, -.03, 0) + out * .03, out, height * rng.uniform(1.05, 1.25), rng.uniform(.15, .4), width * .55, .85)
        d = unit(p[-1] - p[-2]); a = unit(np.cross(d, V(.3, .2, 1))); b = np.cross(d, a)
        for j in range(18):                                   # spikelets close to the stalk, longest in the middle
            q = p[-1] - d * j * .008; e = unit(d + (a * math.cos(j * 2.4) + b * math.sin(j * 2.4)) * .38); s = unit(np.cross(e, rng.normal(size=3))) * .0028
            v = np.stack([q - s, q + s, q + e * (.014 + .016 * math.sin(math.pi * (j + 1) / 19))]); tree.add('Grass', v * inv, np.broadcast_to(UP, v.shape), np.zeros((3, 2)), STRAW * rng.uniform(.8, 1.2), [[0, 1, 2]])
    return tree


def mushroom(name, seed):
    """a few boletes of one family: caps turned on a lathe, on stout pale stems"""
    tree = Plant(name, seed); rng = tree.rng; sides = 14
    CAP, RIM, STEM = V(.17, .07, .03), V(.26, .14, .06), V(.36, .31, .23)
    for x, z, s in ((0, 0, 1), (.2, .1, .68), (-.13, .19, .5), (.07, -.2, .38)):
        lean = V(rng.normal() * .1, 1, rng.normal() * .1); foot = V(x, -.02, z); h, R = .3 * s, .17 * s
        profile = [(.045, 0, STEM * .5), (.038, .5, STEM), (.034, .86, STEM * .7), (R / s * .8, .84, RIM * .45), (R / s, .93, RIM), (R / s * .93, 1.12, CAP * 1.15), (R / s * .66, 1.29, CAP), (R / s * .3, 1.37, CAP * 1.1), (.004, 1.39, CAP * 1.15)]
        ang = np.arange(sides + 1) / sides * 2 * np.pi; k = len(profile)
        wob = 1 + .05 * np.sin(ang * 3 + rng.random() * 6)
        p = np.stack([foot + lean * (h * u) + np.column_stack([np.cos(ang) * r * s * wob, ang * 0, np.sin(ang) * r * s * wob]) for r, u, _ in profile])
        d = np.gradient(np.array([(r * s, h * u) for r, u, _ in profile]), axis=0); nr = np.stack([d[:, 1], -d[:, 0]], 1)
        nr[3] = (.2, -1); nr = unit(nr)
        n = np.stack([np.column_stack([np.cos(ang) * a, ang * 0 + b, np.sin(ang) * a]) for a, b in nr])
        i, j = np.meshgrid(np.arange(k - 1), np.arange(sides), indexing='ij'); q = i * (sides + 1) + j; w = sides + 1
        f = np.concatenate([np.stack([q, q + w, q + w + 1], -1).reshape(-1, 3), np.stack([q, q + w + 1, q + 1], -1).reshape(-1, 3)])
        tree.add('Mushrooms', p, n, np.zeros((k * w, 2)), np.repeat(np.stack([c for _, _, c in profile]), w, 0), f)
    return tree


PLANTS = [
    lambda: spruce('pine_a', 1, 9, 2.5, .8, .42), lambda: spruce('pine_a_low', 1, 9, 2.5, .8, .42, True),
    lambda: spruce('pine_b', 7, 9, 2.1, 1.5, .55), lambda: spruce('pine_b_low', 7, 9, 2.1, 1.5, .55, True),
    lambda: spruce('pine_yard', 2, 4.5, 1.25, .3, .3, boughs=6),                                    # young and full: the holiday's (xmas.ts)
    lambda: broadleaf('oak_a', 3, 9, 2.7, 165), lambda: broadleaf('oak_a_low', 3, 9, 2.7, 60, True),
    lambda: broadleaf('oak_b', 5, 7, 2.3, 130), lambda: broadleaf('oak_b_low', 5, 7, 2.3, 50, True),
    lambda: snag('snag', 4, 10),
    lambda: shrub('bush', 6, .95, 1.3, 42), lambda: shrub('bush_low', 6, .95, 1.3, 42, True), lambda: fern('fern', 9, .95), lambda: fern('fern_low', 9, .95, True),
    lambda: blades('grass', 10, 50, .3, .42, .007, (.475, .325), 2), lambda: blades('tallgrass', 11, 56, .55, .85, .009, (.6, .525), 4, 5),
    lambda: mushroom('mushroom', 12), lambda: creeper('ivy', 13, 1.5, 2.5), lambda: sprig('sprig')
]

if __name__ == '__main__':
    plants = [make() for make in PLANTS]
    for p in plants:
        v = np.concatenate([m['position'] for m in p.meshes()])
        print(f'{p.name:12s} {tris(p):6d} tris  {v.min(0).round(2)} … {v.max(0).round(2)}')
    write_glb(os.path.join(OUT, 'flora.glb'), [m for p in plants for m in p.meshes()])
