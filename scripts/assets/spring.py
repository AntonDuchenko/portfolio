"""Spring's own models: wild cherries in bloom, daffodils, and what Easter puts in the scene — painted eggs, the
hare's nest, a little tree hung with eggs, a basket, the table's bread. Built as the other plants are
(flora.py), with a sheet of their own: photographed twigs of blossom above, the eggs' patterns below.

    blender --background --factory-startup --python scripts/assets/spring.py [-- models]

Into assets-src/flora/ (committed): spring.png, spring_n.png, spring.glb; spring.mjs packs them. `models`:
without rendering the sheet again.
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import flora                                                  # noqa: E402
import flora_sheet as sheet                                   # noqa: E402
from flesh import write_glb                                   # noqa: E402
from flora import UP, Plant, V, broadleaf, lay, limb, settle, tris, unit  # noqa: E402

PX = 1024                                                     # the sheet's side
TWIG_M = .8                                                   # a twig's picture, m across
# flora.py cuts its cards out of a sheet SHEET px wide: this one's cells in the same units
K = sheet.SHEET // PX
CELLS = {'blossom_a': (0, 0, 512, 512, TWIG_M), 'blossom_b': (512, 0, 512, 512, TWIG_M)}
flora.CELLS.update({name: (x * K, y * K, w * K, h * K, m) for name, (x, y, w, h, m) in CELLS.items()})
BARK, BLOSSOM, SHELL, STRAW, PETALS = 'Bark_NormalTree', 'Leaves_Blossom', 'Shell', 'Straw', 'Petals'


# ── the sheet: blossom ────────────────────────────────────────────────
def flower(s, at, face, r, tint):
    """five notched petals round a greenish cup, a ring of stamens"""
    rng = s.rng; face = unit(V(*face)); a = unit(np.cross(face, V(.3, .8, .2))); b = np.cross(face, a); spin = rng.random() * 6.28
    notched = lambda u: np.clip(np.sin(np.pi * np.clip(u, 0, 1) ** 1.45), 0, 1) ** .55
    for i in range(5):
        w = spin + i * 2 * math.pi / 5; d = a * math.cos(w) + b * math.sin(w) + face * .22
        s.leaf(at, d, face, r, r * .86, V(*tint) * rng.uniform(.92, 1.06), notched, .1, .96, 7)
    s.leaf(at + face * r * .03, a, face, r * .3, r * .3, (.34, .3, .1), sheet.ovate, 0, 1, 3)
    for i in range(7):
        w = i * .9 + spin; d = unit(a * math.cos(w) + b * math.sin(w) + face * .9)
        s.tube([at, at + d * r * .52], r * .018, r * .018, (.62, .58, .42), 3); s.tube([at + d * r * .5, at + d * r * .6], r * .05, r * .05, (.6, .4, .08), 3)


def blossom_twig(seed, size):
    """wild cherry: flowers in bunches on short spurs all along the wood, the first leaves among them, still bronze"""
    s = sheet.Soup(seed); rng = s.rng; wood = (.13, .075, .06); half = size * .46
    axis = sheet.bend(V(0, 0, 0), V(1, 0, 0), size * .84, rng.uniform(-.05, .05), .04, 12); s.tube(axis, .006 * size, .002 * size, wood, 5); stems = [(axis, .1)]; side = 1
    for u in np.arange(.16, .95, .085):
        p = np.array([np.interp(u, np.linspace(0, 1, 12), axis[:, k]) for k in range(3)]); side = -side
        l = half * min(1, (u + .2) / .45) * (1 - u) ** .45 * rng.uniform(.65, 1.1)
        path = sheet.bend(p, sheet.turned(V(1, 0, 0), side * math.radians(rng.uniform(40, 64))), l, -side * .2, rng.uniform(-.1, .2), 7); s.tube(path, .0035 * size, .0012 * size, wood, 4); stems.append((path, .12))
    inside = lambda q, r: abs(q[1]) + r < size * .485 and r < q[0] + r < size * .985
    for path, start in stems:
        t = np.linspace(0, 1, len(path)); long = np.linalg.norm(path[-1] - path[0])
        for u in np.arange(start, 1.001, .042 / long):
            foot = np.array([np.interp(u, t, path[:, k]) for k in range(3)])
            for _ in range(rng.integers(3, 6)):
                d = unit(V(rng.normal(), rng.normal(), abs(rng.normal()) * .9 + .15)); l = rng.uniform(.018, .034); at = foot + d * l; r = rng.uniform(.0125, .017)
                if not inside(at, r):
                    continue
                s.tube([foot, at], .0007, .0007, (.24, .2, .08), 3)
                if rng.random() < .16:                        # still a bud, pink
                    s.tube([at - d * .004, at, at + d * .007], .0035, .002, (.62, .32, .33), 6)
                else:
                    flower(s, at, unit(d + V(0, 0, .55)), r, ((.84, .79, .75), (.86, .8, .78), (.84, .73, .72))[rng.integers(3)])
            if rng.random() < .42:
                e = sheet.turned(unit(path[-1] - path[0]), rng.uniform(-1.3, 1.3)); e[2] = .25; k = rng.uniform(.03, .05)
                if inside(foot + e * k, .004):
                    s.leaf(foot, e, unit(V(rng.normal() * .5, rng.normal() * .5, 1)), k, k * .42, ((.3, .2, .08), (.22, .27, .07), (.27, .3, .09))[rng.integers(3)], sheet.serrated, .15)
    return s


# ── the sheet: painted eggs ───────────────────────────────────────────
# what a village had: madder, onion skins, walnut and oak gall, weld, woad; the white is wax, drawn on
# with a pin before each dye. Linear colours: [ground, line, second]
WAX = (.8, .7, .47)
DYES = [((.27, .014, .012), WAX, (.68, .33, .035)), ((.19, .05, .012), WAX, (.035, .014, .008)), ((.018, .012, .012), (.72, .4, .03), (.42, .025, .015)), ((.6, .3, .025), (.24, .012, .01), WAX),
        ((.035, .11, .035), WAX, (.66, .36, .03)), ((.03, .07, .2), WAX, (.48, .04, .02)), ((.74, .64, .45), (.33, .016, .012), (.04, .02, .012)), ((.36, .05, .014), WAX, (.02, .012, .012))]


def pattern(design, n):
    """an egg's painting, unrolled: u round it (seamless), v from its foot up"""
    ground, line, second = (V(*c) for c in DYES[design]); rng = np.random.default_rng(design + 40)
    u, v = np.meshgrid((np.arange(n) + .5) / n, 1 - (np.arange(n) + .5) / n); soft = 1.6 / n
    u = u + .0035 * np.sin(v * 37 + design); v = v + .004 * np.sin(u * 2 * np.pi * 3 + design * 2)           # a hand's, not a ruler's
    img = np.broadcast_to(ground, (n, n, 3)).copy()
    blotch = sheet.cloud(design + 3, 1, 9, .8)(u, v)[..., None]; img *= 1 + .16 * blotch                       # the dye takes unevenly

    def lay_on(d, colour):                                                                                      # d: px-like distance inside the shape (> 0: in it)
        k = np.clip(d / soft + .5, 0, 1)[..., None]; img[:] = img * (1 - k) + np.asarray(colour) * k

    tri = lambda x, k: np.abs((x * k) % 1 - .5) * 2
    band = lambda at, w, c: lay_on(w / 2 - np.abs(v - at), c)
    zig = lambda at, h, k, w, c: lay_on(w / 2 - np.abs(v - at - h * (tri(u, k) - .5)) * .8, c)
    dots = lambda at, r, k, c: lay_on(r - np.hypot(((u * k + .5) % 1 - .5) / k, v - at), c)

    def star(at, r, k, c, rays=8):
        x, y = ((u * k + .5) % 1 - .5) / k, v - at; a = np.arctan2(y, x); rr = np.hypot(x, y); w = tri(a / (2 * np.pi), rays)
        lay_on(r * (.34 + .66 * w ** 1.5) - rr, c)

    def comb(lo, hi, k, c):                                                                                     # triangles standing on a line, hatched
        h = (v - lo) / (hi - lo); inside = tri(u, k) - h; lay_on(np.where((h > 0) & (h < 1), np.minimum(inside, .5 - np.abs((v * 46) % 1 - .5) * 1.6) * .05, -1), c)

    kind = design % 4
    if kind == 0:
        for at in (.3, .7):
            band(at, .022, line)
        star(.5, .15, 4, line); star(.5, .07, 4, second); dots(.5, .018, 4, ground); zig(.2, .07, 10, .018, second); zig(.8, .07, 10, .018, second); comb(.318, .38, 12, line)
    elif kind == 1:
        zig(.5, .2, 7, .03, line); zig(.5, .2, 7, .01, second); dots(.57, .02, 7, line); u += .5 / 7; dots(.43, .02, 7, line)
        for at in (.33, .67, .24, .76):
            band(at, .014, line)
        dots(.285, .013, 16, second); dots(.715, .013, 16, second)
    elif kind == 2:
        band(.5, .26, second); zig(.5, .15, 8, .05, line); dots(.5, .018, 16, ground)
        for at in (.35, .65, .32, .68):
            band(at, .012, line)
        comb(.18, .3, 14, line); star(.82, .07, 7, line, 6)
    else:
        for i in range(8):
            x = np.abs((u - (i + .5) / 8 + .5) % 1 - .5); inside = np.minimum(.046 - x, .19 - np.abs(v - .5)); lay_on(inside, line if i % 2 else second); lay_on(np.minimum(.012 - x, .15 - np.abs(v - .5)), ground)
        for at in (.28, .72):
            band(at, .024, line)
        star(.17, .06, 6, line, 6); star(.83, .06, 6, line, 6)
    img *= 1 - .5 * np.clip(sheet.cloud(design + 11, 40, 300, .1)(u, v) - .9, 0, 1)[..., None]                  # worn here and there
    img[rng.random((n, n)) > .9985] *= .6
    return np.where(img < .0031, img * 12.92, 1.055 * np.clip(img, 0, 1) ** (1 / 2.4) - .055)


def render_sheet():
    sc = sheet.stage(PX / 512, PX)
    for seed, (name, (x, y, w, h, metres)) in enumerate(CELLS.items()):
        soup = blossom_twig(71 + seed, metres); sheet.to_object(name, soup.mesh(), w / 512 / metres, (x / 512 - 1, 1 - y / 512 - h / 1024, 0), np.concatenate(soup.r))
    raw, relief = (os.path.join(sheet.OUT, f'spring{s}.png') for s in ('', '_n'))
    sheet.shoot(sc, raw); a = sheet.load(raw); n = PX // 4                                                     # blender's rows run from the bottom up
    for i in range(8):
        x, y = i % 4 * n, PX - PX // 2 - (i // 4 + 1) * n; a[y:y + n, x:x + n] = np.concatenate([pattern(i, n)[::-1], np.ones((n, n, 1))], 2)
    sheet.save(raw, sheet.bleed(a))
    sheet.bpy.context.view_layer.material_override = sheet.relief_as_colour(); sheet.shoot(sc, relief, raw=True)
    a = sheet.load(relief); a[:PX // 2] = (.5, .5, 1, 1); a = sheet.bleed(a); a[..., 3] = 1; sheet.save(relief, a)


# ── eggs ──────────────────────────────────────────────────────────────
def egg(tree, design, foot, h, tilt=0., turn=0., sides=16, rings=10, shade=1.):
    """an egg `h` tall on `foot`, tipped over by `tilt`, the way `turn`; its lowest point stays on the ground"""
    a = np.arange(sides + 1) / sides * 2 * np.pi; b = np.linspace(-np.pi / 2, np.pi / 2, rings + 1); a, b = np.meshgrid(a, b)
    y = np.sin(b); r = np.cos(b) * .73 * (1 - .19 * y); p = np.stack([np.cos(a) * r, y, np.sin(a) * r], -1)
    g = np.gradient(p, axis=0), np.gradient(p, axis=1); g[1][:, 0] = g[1][:, -1] = (p[:, 1] - p[:, -2]) / 2; n = unit(np.cross(g[0], g[1])); n *= np.sign((n * p).sum(-1, keepdims=True)); n[0], n[-1] = -UP, UP
    c, s = math.cos(tilt), math.sin(tilt); tip = np.array([[1, 0, 0], [0, c, -s], [0, s, c]]); c, s = math.cos(turn), math.sin(turn); spin = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]); m = spin @ tip
    p, n = p @ m.T, n @ m.T; p = (p - V(0, p[..., 1].min(), 0)) * h / 2 + foot
    inset = .012; u = (design % 4 + inset + (1 - 2 * inset) * a / 2 / np.pi) / 4; v = .5 + (design // 4 + 1 - inset - (1 - 2 * inset) * (b / np.pi + .5)) / 4
    i, j = np.meshgrid(np.arange(rings), np.arange(sides), indexing='ij'); q = i * (sides + 1) + j; w = sides + 1
    f = np.concatenate([np.stack([q, q + w, q + w + 1], -1).reshape(-1, 3), np.stack([q, q + w + 1, q + 1], -1).reshape(-1, 3)]); flat = p.reshape(-1, 3); f = f[np.linalg.norm(np.cross(flat[f[:, 1]] - flat[f[:, 0]], flat[f[:, 2]] - flat[f[:, 0]]), axis=1) > 1e-9]
    tree.add(SHELL, p, n, np.stack([u, v], -1), (shade * (.45 + .55 * np.clip((p[..., 1] - foot[1]) / h * 1.6, 0, 1))).ravel(), f)


def one_egg(design, h=.13):
    """lying in the grass, its blunt end a little up, 2 mm in the ground. Not the eighth pattern: striped
    along, lying down it was a hot dog in its bun"""
    tree = Plant(f'egg_{design}', design); egg(tree, design, V(0, -.002, 0), h, 1.25 + .2 * math.sin(design * 2.1), design * 1.7); return tree


def held(i):
    """standing up: for a fist, in the hall"""
    tree = Plant(f'held_{i}', i); egg(tree, (6, 0)[i], V(0, 0, 0), .1); return tree


def clutch(tree, n, y, radius, h, seed, shade=1.):
    """`n` eggs lying side by side in a hollow, one on top"""
    rng = np.random.default_rng(seed); ring = n - 2
    for i in range(n):
        a = i * 2 * math.pi / ring + .4; r = radius if i < ring else .012 * h / .1; up = y if i < ring else y + (i - ring) * h * .52
        egg(tree, (i * 3 + seed) % 8, V(math.cos(a) * r, up, math.sin(a) * r), h * rng.uniform(.92, 1.05), 1.35 + rng.normal() * .12, rng.random() * 6.28, 14, 8, shade)


STRAWS = [(.33, .24, .095), (.42, .32, .14), (.25, .175, .07), (.37, .29, .15)]


def straws(tree, n, ring, thick, lift, length, seed):
    """straw laid round and round: a nest's wall; each a bent blade of three sides"""
    rng = np.random.default_rng(seed)
    for i in range(n):
        a = rng.random() * 2 * math.pi; r = ring + rng.normal() * thick * .5; h = lift * max(0, 1 - ((r - ring) / thick) ** 2) * rng.random() ** .6; l = length * rng.uniform(.6, 1.3); out = rng.normal() * .22
        way = np.linspace(-.5, .5, 4)[:, None] * l / r; turn = a + way[:, 0]; far = r * (1 + out * way[:, 0]) + rng.normal(size=4) * .003
        path = np.column_stack([np.cos(turn) * far, .004 + h + rng.normal(size=4) * .006 + np.abs(way[:, 0]) * rng.normal() * .03, np.sin(turn) * far]); path[:, 1] = np.maximum(path[:, 1], .002)
        tree.tube(STRAW, path, [.0022, .0026, .0024, .0012], 3, 1); c = tree.parts[STRAW][3][-1]; c[:] = V(*STRAWS[rng.integers(4)]) * rng.uniform(.75, 1.25) * (.5 + .5 * min(1, h / lift + .25))


def nest():
    """the hare's: a hollow in the grass lined with straw, 7 eggs"""
    tree = Plant('nest', 1); straws(tree, 150, .2, .055, .075, .3, 5); straws(tree, 60, .09, .07, .012, .16, 6); clutch(tree, 7, .012, .088, .11, 2); return tree


def plateful():
    """for the table's plate"""
    tree = Plant('plateful', 2); clutch(tree, 6, 0, .068, .085, 4); return tree


def basket():
    """withies woven round stakes, a hoop for a handle, eggs in straw"""
    tree = Plant('basket', 3); rng = tree.rng; H, n = .2, 18; wide = lambda y: .15 + .07 * (y / H) ** .8
    withy = [(.085, .045, .022), (.11, .06, .028), (.07, .036, .018)]   # dark: it stands in the door's light
    dye = lambda c: tree.parts[STRAW][3][-1].__setitem__(slice(None), V(*c) * rng.uniform(.85, 1.15))
    for i in range(n):
        a = i * 2 * math.pi / n; y = np.array([0, H * .5, H]); tree.tube(STRAW, np.column_stack([np.cos(a) * wide(y), y, np.sin(a) * wide(y)]), .0055, 4, 1); dye(withy[2])
    for k in range(11):
        y = .01 + k * (H - .015) / 10; a = np.linspace(0, 2 * np.pi, 2 * n + 1); weave = .0075 * np.cos(a * n + k * np.pi)[:, None]
        tree.tube(STRAW, np.column_stack([np.cos(a), a * 0, np.sin(a)]) * (wide(y) + weave) + UP * y, .0088, 4, .6 + .04 * k); dye(withy[k % 2])
    a = np.linspace(0, 2 * np.pi, 25)
    for j in range(2):                                        # the rim, two withies twisted
        w = a * 12 + j * np.pi; tree.tube(STRAW, np.column_stack([np.cos(a) * (wide(H) + .006 * np.cos(w)), H + .008 * np.sin(w), np.sin(a) * (wide(H) + .006 * np.cos(w))]), .009, 4, 1); dye(withy[1])
    a = np.linspace(0, np.pi, 13)
    for j in range(2):
        w = a * 9 + j * np.pi; tree.tube(STRAW, np.column_stack([np.cos(a) * .215, H + .24 * np.sin(a) + .004 * np.sin(w), .009 * np.cos(w)]), .0075, 5, 1); dye(withy[0])
    woven = len(tree.parts[STRAW][0]); straws(tree, 46, .1, .09, .02, .22, 8)
    for p in tree.parts[STRAW][0][woven:]: p += UP * (H - .05)   # the bed, up under the rim
    clutch(tree, 9, H - .045, .115, .1, 7, .62); return tree


def bread():
    """the tall Easter loaf: a brown crust, white icing run down its side, coloured crumbs"""
    tree = Plant('paska', 5); rng = tree.rng; sides = 28; a = np.arange(sides + 1) / sides * 2 * np.pi; R, H = .1, .17
    CRUST, ICING = V(.3, .115, .032), V(.82, .77, .68); run = .03 + .022 * np.sin(a * 5 + 1) + .014 * np.sin(a * 9 + 2); run[-1] = run[0]
    def lathe(rows, colours):
        p = np.stack(rows); n = unit(np.cross(np.gradient(p, axis=0), np.roll(p[:, :-1], -1, 1)[:, np.r_[0:sides, 0]] - np.roll(p[:, :-1], 1, 1)[:, np.r_[0:sides, 0]])); n *= np.sign((n * (p - V(0, H * .7, 0))).sum(-1, keepdims=True))
        k = len(rows); i, j = np.meshgrid(np.arange(k - 1), np.arange(sides), indexing='ij'); q = i * (sides + 1) + j; w = sides + 1
        tree.add(STRAW, p, n, np.zeros((k * w, 2)), np.repeat(np.stack(colours), w, 0), np.concatenate([np.stack([q, q + w, q + w + 1], -1).reshape(-1, 3), np.stack([q, q + w + 1, q + 1], -1).reshape(-1, 3)]))
    circle = lambda r, y: np.column_stack([np.cos(a) * r, np.broadcast_to(y, a.shape), np.sin(a) * r])
    lathe([circle(R * .9, 0), circle(R * .95, .01), circle(R, H * .5), circle(R * 1.04, H), circle(R * 1.1, H + .012)], [CRUST * .5, CRUST * .8, CRUST, CRUST * 1.1, CRUST * .8])
    dome = [circle(R * (1.045 + .03 * t) + .004 * (t > 0), H - run * (1 - t)) for t in (0, .35, .7)] + [circle(R * 1.19 * math.cos(t), H + .012 + .062 * math.sin(t)) for t in (.1, .45, .8, 1.15, 1.45)]
    lathe(dome, [ICING * .72, ICING * .92, ICING, ICING, ICING, ICING, ICING, ICING])
    for i in range(46):
        t = rng.uniform(.25, 1.4); w = rng.random() * 6.28; at = V(math.cos(w) * R * 1.19 * math.cos(t), H + .0125 + .062 * math.sin(t), math.sin(w) * R * 1.19 * math.cos(t)); d = unit(rng.normal(size=3)) * .006
        tree.tube(STRAW, [at - d, at + d], .0028, 4, 1); tree.parts[STRAW][3][-1][:] = V(*((.5, .03, .03), (.7, .38, .04), (.05, .2, .06), (.06, .1, .3))[rng.integers(4)])
    return tree


# ── trees ─────────────────────────────────────────────────────────────
def egg_tree():
    """a young cherry by the door, 3 m, its first blossom out, hung with eggs on red threads"""
    tree = Plant('egg_tree', 9); rng = tree.rng; tips = []
    y = np.concatenate([np.array(flora.FOOT) * .5, np.linspace(.45, 1.05, 4)]); trunk = np.column_stack([.05 * y ** 2, y - .1, .03 * np.sin(y * 3)]); tree.tube(BARK, trunk, .055 - .017 * np.maximum(y, 0) + .03 * np.exp(-np.maximum(y, 0) * 7), 10, .9, .4, flora.roots(y * 2) * .6)

    def grow(a, d, l, r, level):
        path = limb(tree, BARK, a, a + d * l, r, r * .55, 6 - level, 4, .1, .85 - .08 * level); d = unit(path[-1] - path[-2])
        if level == 3:
            tips.append((path[-1], path[-2])); return
        for i in range(4 if level == 0 else 3):
            turn = i * 2 * math.pi / (4 if level == 0 else 3) + rng.normal() * .35; side = unit(np.cross(d, V(math.sin(turn), .2, math.cos(turn)))); grow(path[-1 if i else -2], unit(d + side * rng.uniform(.65, .95) + UP * .12), l * rng.uniform(.62, .78), r * .58, level + 1)

    for i in range(5):
        turn = i * 1.257 + .3; grow(trunk[-1 - i % 2], unit(V(math.cos(turn) * .62, 1, math.sin(turn) * .62)), .62 * rng.uniform(.85, 1.1), .03, 0 if i % 2 else 1)
    for end, before in tips:
        d = unit(end - before)
        if rng.random() < .9:
            l = rng.uniform(.32, .5); lay(tree, ('blossom_a', 'blossom_b'), end - d * l * .4, unit(d + rng.normal(size=3) * .25), l, rng.random() * 3.14, .05, 1, 1., BLOSSOM, unit(d + UP))
    settle(tree, BLOSSOM, .07)
    hung, h = [], .15
    for end, _ in sorted(tips, key=lambda t: -np.hypot(t[0][0], t[0][2])):                # the outer ends first: an egg hangs clear of the crown
        drop = rng.uniform(.1, .24); foot = end - UP * (drop + h)
        if len(hung) < 34 and foot[1] > .75 and all(np.linalg.norm(foot - q) > .27 for q in hung):
            hung.append(foot); egg(tree, (len(hung) * 5) % 8, foot, h, .05 * rng.normal(), rng.random() * 6.28, 14, 9); tree.tube(STRAW, [end, foot + UP * h * .985], .0028, 3, 1); tree.parts[STRAW][3][-1][:] = V(.34, .02, .02)
    return tree


def strap(tree, foot, along, face, length, width, colour, steps, curl, blunt=.35):
    """a leaf or a petal: a strip that bends away from `face` by `curl` of its length"""
    d = unit(along); side = unit(np.cross(d, face)); n = np.cross(side, d); t = np.linspace(0, 1, steps + 1)[:, None]
    mid = foot + d * length * t - n * curl * length * t ** 2; half = side * width / 2 * (np.sin(np.pi * np.clip(t * .8 + .12, 0, 1)) ** blunt * np.clip((1 - t) * 4, .08, 1))
    i = np.arange(steps)[:, None] * 2; c = np.repeat(np.linspace(.6, 1.1, steps + 1), 2)[:, None] * V(*colour)
    tree.add(PETALS, np.stack([mid - half, mid + half], 1), np.broadcast_to(unit(n + UP * .6), ((steps + 1) * 2, 3)), np.zeros(((steps + 1) * 2, 2)), c, np.concatenate([i + [0, 1, 3], i + [0, 3, 2]]))


def daffodils():
    """a clump of wild daffodils, the Lent lily: blue-green straps, nodding flowers with a deep trumpet"""
    tree = Plant('daffodils', 8); rng = tree.rng; PALE, DEEP, LEAF = V(.74, .62, .16), V(.78, .38, .02), V(.085, .15, .075)
    for _ in range(17):
        turn = rng.random() * 6.28; out = V(math.cos(turn), 0, math.sin(turn)); foot = out * .07 * math.sqrt(rng.random()) - UP * .02
        strap(tree, foot, UP + out * rng.uniform(.05, .35), out * -1. + UP * .2, rng.uniform(.17, .29), .013, LEAF * rng.uniform(.8, 1.2), 4, rng.uniform(.05, .35), .2)
    for k in range(6):
        turn = k * 1.05 + rng.normal() * .3; out = V(math.cos(turn), 0, math.sin(turn)); foot = out * .05 * math.sqrt(rng.random()) - UP * .02; h = rng.uniform(.22, .32); neck = foot + UP * h + out * .035
        face = unit(out + UP * rng.uniform(-.25, .15)); heart = neck + face * .022
        tree.tube(PETALS, [foot, foot + UP * h * .6 + out * .01, neck, heart], .0026, 3, 1); tree.parts[PETALS][3][-1][:] = LEAF * 1.2
        a = unit(np.cross(face, UP)); b = np.cross(a, face)
        for i in range(6):
            w = i * math.pi / 3; strap(tree, heart, a * math.cos(w) + b * math.sin(w) + face * (.25 if i % 2 else .4), face, .038, .024, PALE, 3, .12)
        w = np.arange(9) / 8 * 2 * np.pi; ring = a * np.cos(w)[:, None] + b * np.sin(w)[:, None]; rows = [heart + ring * r + face * l for r, l in ((.0075, .002), (.0095, .018), (.0145, .03))]
        q = (np.arange(2)[:, None] * 9 + np.arange(8)).ravel(); tree.add(PETALS, np.stack(rows), np.stack([ring + face * .3] * 3), np.zeros((27, 2)), np.repeat(np.stack([DEEP * .6, DEEP, DEEP * 1.15]), 9, 0), np.concatenate([np.stack([q, q + 9, q + 10], -1), np.stack([q, q + 10, q + 1], -1)]))
    return tree


MODELS = [
    lambda: broadleaf('cherry_a', 21, 7.4, 2.3, 150, crown=('blossom_a', 'blossom_b'), leaves=BLOSSOM), lambda: broadleaf('cherry_a_low', 21, 7.4, 2.3, 55, True, ('blossom_a', 'blossom_b'), BLOSSOM),
    lambda: broadleaf('cherry_b', 24, 5.6, 2.1, 120, crown=('blossom_a', 'blossom_b'), leaves=BLOSSOM), lambda: broadleaf('cherry_b_low', 24, 5.6, 2.1, 46, True, ('blossom_a', 'blossom_b'), BLOSSOM),
    daffodils, egg_tree, nest, plateful, basket, bread, *[lambda i=i: one_egg(i) for i in range(7)], lambda: held(0), lambda: held(1)
]

if __name__ == '__main__':
    if 'models' not in sys.argv:
        render_sheet()
    plants = [make() for make in MODELS]
    for p in plants:
        v = np.concatenate([m['position'] for m in p.meshes()])
        print(f'{p.name:12s} {tris(p):6d} tris  {v.min(0).round(3)} … {v.max(0).round(3)}')
    write_glb(os.path.join(sheet.OUT, 'spring.glb'), [m for p in plants for m in p.meshes()])
