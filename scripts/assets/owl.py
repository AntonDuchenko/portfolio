"""The owl on the bridge (src/scene/owl.ts): an eagle owl, 60 cm from the rail to the crown.

    blender --background --factory-startup --python scripts/assets/owl.py

A body of soft masses (flesh.py) wearing its plumage feather by feather: each is a small curved
card that follows the skin the way feathers lie, overlapping the next like tiles, painted from
one sheet (feathers.py). Four parts leave for assets-src/animals/owl.glb:
  owl_body   what does not move (upright, its feet on the rail at 0)
  owl_head   from the neck's joint (HEAD_AT) up: she turns it; morph target `upright` raises the tufts, as males wear them
  owl_eyes   the same origin; morph target `blink` brings the lids down
  owl_wings  both wings and the tail, folded; targets `half` (opening), `level`, `up`, `down` are the flight
"""
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import feathers
from flesh import Bone, Mass, V, ball, distance, limb, normals, skin, turn, unit, write_glb

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
OUT = os.path.join(ROOT, 'assets-src/animals')
HEAD_AT = V(0, .425, .028)                  # as in owl.ts
EYE_AT, EYE, SQUINT = V(.0405, .516, .094), .018, .06     # m; the eyes look out to the sides a little (rad)
BILL = V(0, .498, .122)
rng = np.random.default_rng(5)
row = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


# ── the body under the feathers ─────────────────────────────────────
BODY = {'trunk': Bone((0, .09, -.055), (0, .41, .022)), 'head': Bone((0, .41, .022), (0, .59, .03))}
for s, x in (('L', 1), ('R', -1)):
    BODY['leg' + s] = Bone((x * .05, .15, .012), (x * .052, .022, .02))


def trunk_masses():
    m = [Mass('trunk', ball((0, .012, .66), (.128, .112, .125)), .04), Mass('trunk', ball((0, -.012, .3), (.110, .098, .125)), .05),
         Mass('trunk', ball((0, -.03, -.02), (.062, .05, .085)), .05), Mass('trunk', limb(.07, .082, 1.1, .7, 1.12), .05)]
    for s in 'LR':
        m += [Mass('leg' + s, ball((0, 0, .25), (.042, .05, .065)), .035), Mass('leg' + s, limb(.034, .021), .02)]
    return m


def head_masses():
    m = [Mass('head', ball((0, .0, .5), (.098, .087, .08)), .03), Mass('head', ball((0, -.03, .22), (.08, .078, .06)), .04)]
    for x in (1, -1):                       # the face: two shallow dishes with the eyes in them
        m.append(Mass('head', ball((x * .044, .118, .58), (.055, .034, .055), turn((0, 0, 1), -x * .32)), .012, cut=True))
    return m


class Surface:
    """a signed distance with its gradient"""
    def __init__(self, masses):
        self.masses = masses

    def d(self, p):
        return distance(p.reshape(-1, 3), BODY, self.masses).reshape(p.shape[:-1])

    def n(self, p, h=.002):
        g = np.stack([self.d(p + h * e) - self.d(p - h * e) for e in np.eye(3)], -1)
        return row(g)

    def to(self, p, height, steps=2):
        for _ in range(steps):
            p = p + self.n(p) * (height - self.d(p))[..., None]
        return p


# ── feathers ────────────────────────────────────────────────────────
class Plumage:
    """cards gathered into one mesh; `poses` adds the same cards laid otherwise as morph targets"""
    def __init__(self, targets=()):
        self.p, self.n, self.uv, self.c, self.f, self.count = [], [], [], [], [], 0
        self.poses = {k: ([], []) for k in targets}

    def cards(self, kind, pos, nor, tint, poses=None, mirrored=False):
        """pos, nor: (feathers, rows along, columns across, 3); tint: (feathers, 3)"""
        N, R, C, _ = pos.shape
        x0, y0, w, h = feathers.uv_of(kind)
        t, s = np.meshgrid(np.linspace(0, 1, R), np.linspace(.0, 1, C), indexing='ij')
        uv = np.stack([x0 + (.01 + .98 * s) * w, 1 - (y0 + (.004 + .992 * t) * h)], -1)
        # each lies in the shade of the one above, all but its tip
        shade = .42 + .58 * np.clip((t - .25) / .5, 0, 1)
        self.p.append(pos.reshape(-1, 3)); self.n.append(nor.reshape(-1, 3))
        self.uv.append(np.broadcast_to(uv, (N, R, C, 2)).reshape(-1, 2))
        self.c.append((tint[:, None, None, :] * shade[None, :, :, None]).reshape(-1, 3))
        a = (np.arange(R - 1)[:, None] * C + np.arange(C - 1)).ravel()
        quad = np.concatenate([np.stack([a, a + 1, a + C], 1), np.stack([a + 1, a + C + 1, a + C], 1)])
        if mirrored:                        # its face stays on the normal's side
            quad = quad[:, ::-1]
        self.f.append((quad[None] + (np.arange(N) * R * C)[:, None, None] + self.count).reshape(-1, 3))
        self.count += N * R * C
        for k, (ps, ns) in self.poses.items():
            q, m = poses[k] if poses else (pos, nor)
            ps.append(q.reshape(-1, 3)); ns.append(m.reshape(-1, 3))

    def solid(self, v, f, colour, poses=None):
        self.p.append(v); self.n.append(normals(v, f)); self.f.append(np.asarray(f) + self.count)
        self.uv.append(np.tile((feathers.SOLID[0], 1 - feathers.SOLID[1]), (len(v), 1)))
        self.c.append(np.broadcast_to(np.asarray(colour, float), (len(v), 3)))
        self.count += len(v)
        for k, (ps, ns) in self.poses.items():
            q = poses[k] if poses else v
            ps.append(q); ns.append(normals(q, f))

    def mesh(self, name, origin=V(0, 0, 0)):
        cat = np.concatenate
        out = dict(name=name, position=cat(self.p) - origin, normal=row(cat(self.n)), uv=cat(self.uv), color=cat(self.c), index=cat(self.f))
        if self.poses:
            out['targets'] = {k: (cat(p) - origin, row(cat(n))) for k, (p, n) in self.poses.items()}
        return out


def lay(surface, root, way, length, width, lift, rise, rows=4, cols=3, cup=.12, stand=0.):
    """cards marched over the skin from their roots: `way` (n,3) or a function of place gives the
    direction, `lift` the height at the root, `rise` what the tip gains, `stand` how far it stands off
    straight instead of following the skin"""
    N = len(root)
    full = lambda a: np.broadcast_to(np.asarray(a, float), (N,)).astype(float)
    length, width, lift, rise, stand = map(full, (length, width, lift, rise, stand))
    p = surface.to(root, lift)
    n = surface.n(p)
    pos, nor = np.empty((N, rows, cols, 3)), np.empty((N, rows, cols, 3))
    d = None
    for r in range(rows):
        t = r / (rows - 1)
        w = way(p) if callable(way) else way
        flat = row(w - n * np.einsum('ij,ij->i', w, n)[:, None])
        d = row((row(w) if d is None else d) * stand[:, None] + flat * (1 - stand[:, None]))
        side = row(np.cross(d, n))
        for c in range(cols):
            k = c / (cols - 1) * 2 - 1
            q = p + side * (k * width / 2)[:, None]
            if (stand < .5).all():
                q = surface.to(q, lift + rise * t - cup * width * k * k, 1)
            else:
                q = q - n * (cup * width * k * k)[:, None]
            pos[:, r, c] = q
            nor[:, r, c] = row(n + side * (k * .35))
        if r < rows - 1:
            p = p + d * (length / (rows - 1))[:, None]
            m = surface.n(p)
            n = row(n * stand[:, None] + m * (1 - stand[:, None]))
            on = surface.to(p, lift + rise * (r + 1) / (rows - 1), 1)
            p = p * stand[:, None] + on * (1 - stand[:, None])
    return pos, nor


def scatter(v, f, spacing, count=60000):
    """points over a mesh no closer than spacing(point), densest first come"""
    a = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1)
    i = rng.choice(len(f), count, p=a / a.sum())
    u, w = rng.random((2, count, 1)); flip = u + w > 1; u, w = np.where(flip, 1 - u, u), np.where(flip, 1 - w, w)
    p = v[f[i, 0]] * (1 - u - w) + v[f[i, 1]] * u + v[f[i, 2]] * w
    r = spacing(p)
    keep = r > 0
    p, r = p[keep], r[keep]
    free, out = np.ones(len(p), bool), []
    for k in range(len(p)):
        if not free[k]:
            continue
        out.append(p[k])
        free &= ((p - p[k]) ** 2).sum(1) > r[k] ** 2
    return np.array(out)


def tints(n, base=(1., 1., 1.), spread=.16):
    return np.asarray(base) * (1 + spread * (rng.random((n, 1)) * 2 - 1)) * (1 + .05 * (rng.random((n, 3)) * 2 - 1))


ramp = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1)


def body():
    ms = trunk_masses(); surface = Surface(ms)
    v, f = skin(BODY, ms, (-.2, -.02, -.24), (.2, .56, .2), .006, 1600)
    out = Plumage()
    out.solid(v, f, (.05, .031, .017))
    # under the head there is nothing to dress; the legs get their own short down
    leg = lambda p: (p[:, 1] < .105) & (p[:, 2] > -.02)
    p = scatter(v, f, lambda p: np.where((p[:, 1] > .47) | leg(p), 0, .021 + .004 * ramp(-p[:, 2], 0, .06) - .009 * ramp(-p[:, 2], -.03, .03) * ramp(p[:, 1], .33, .4)))
    n = surface.n(p)
    way = lambda q: V(0, -1, 0) + q * V(1.2, 0, .6)
    front = n[:, 2] > .05 + .1 * (rng.random(len(p)) - .5)
    high = p[:, 1] > .27 + .13 * (rng.random(len(p)) - .5)               # the streaks thin out downwards
    plain = rng.random(len(p)) < .5
    groups = (('breast', front & high, .062, .043, (1.05, 1., .95)), ('belly', front & ~high, .068, .046, (1.02, .98, .92)),
              ('back', ~front & plain, .074, .05, (1.05, 1.02, 1.)), ('covert', ~front & ~plain, .074, .05, (1., .97, .94)))
    for kind, mine, length, width, tone in groups:
        k = mine.sum(); size = .8 + .4 * rng.random(k)
        small = 1 - .3 * ramp(p[mine, 1], .36, .46)
        w = p[mine] * 0 + way(p[mine]) + (rng.random((k, 3)) - .5) * .34
        out.cards(kind, *lay(surface, p[mine], w, length * size * small, width * size * small, .002 + .002 * rng.random(k), .008 + .006 * rng.random(k)), tints(k, tone))
    p = scatter(v, f, lambda p: np.where(leg(p) & (p[:, 1] > .008), .011, 0))
    k = len(p)
    out.cards('face', *lay(surface, p, V(0, -1, .1) + (rng.random((k, 3)) - .5) * .4, .026, .015, .001, .006, rows=3), tints(k, (1.0, .84, .62)))
    # feet: three toes over the rail's edge and one behind, feathered to the claws
    for x in (1, -1):
        toes, bones = [], {}
        for i, (a, reach) in enumerate(((-.45, .052), (0, .058), (.45, .052), (math.pi, .036))):
            d = V(math.sin(a), 0, math.cos(a)); c = V(x * .052, .016, .022)
            knuckle, tip = c + d * reach + V(0, .0, 0), c + d * (reach + .013) + V(0, -.017, 0)
            bones[f't{i}'] = Bone(c, knuckle); bones[f'c{i}'] = Bone(knuckle, tip)
            toes.append((Mass(f't{i}', limb(.0125, .0088), .006), Mass(f'c{i}', limb(.0062, .0012), .001)))
        lo, hi = V(x * .052 - .06, -.02, -.035), V(x * .052 + .06, .035, .1)
        tv, tf = skin(bones, [t for t, _ in toes], lo, hi, .003, 420)
        out.solid(tv, tf, (.27, .19, .115))
        cv, cf = skin(bones, [c for _, c in toes], lo, hi, .0022, 260)
        out.solid(cv, cf, (.012, .011, .012))
    # the throat: under the head, until she flies at the visitor with it raised (1 April). Out of turn: no other feather moves
    drawn = rng.bit_generator.state
    p = scatter(v, f, lambda p: np.where((p[:, 1] > .45) & (p[:, 2] > -.02), .0195, 0))
    k = len(p)
    out.cards('breast', *lay(surface, p, V(0, -1, -.35) + (rng.random((k, 3)) - .5) * .34, .052 * (.8 + .4 * rng.random(k)), .035, .0015, .005, rows=3), tints(k, (1.05, 1., .95)))
    rng.bit_generator.state = drawn
    return out.mesh('owl_body')


def head():
    ms = head_masses(); surface = Surface(ms)
    v, f = skin(BODY, ms, (-.13, .36, -.1), (.13, .64, .15), .004, 1500)
    out = Plumage(('upright',))
    tone = np.broadcast_to(np.asarray((.055, .035, .02)), (len(v), 3)).copy()
    eyes = [EYE_AT * V(x, 1, 1) for x in (1, -1)]
    socket = np.minimum(*[np.linalg.norm(v - e, axis=1) for e in eyes])
    tone[(socket < .06) & (v[:, 2] > .04)] = (.26, .21, .15)       # what shows between the thin feathers of the face
    tone[socket < .024] = (.012, .01, .009)
    out.solid(v, f, tone)
    face = lambda p: np.minimum(*[np.linalg.norm((p - e) * V(1, .92, .8), axis=1) for e in eyes])
    p = scatter(v, f, lambda p: np.where((face(p) < .043) & (p[:, 2] > .035), 0, .0105 + .006 * ramp(-p[:, 2], -.02, .05)))
    k = len(p)
    # away from the bill: over the crown and down the nape, down the cheeks
    away = row(p - BILL) + V(0, -.55, -.25) * ramp(-p[:, 2], -.03, .05)[:, None] + V(0, -.5, 0) * ramp(-p[:, 1], -.49, -.44)[:, None]
    low = ramp(-p[:, 1], -.47, -.41)
    front = (p[:, 2] > .03) & (p[:, 1] < .5)
    bill = np.linalg.norm(p - BILL, axis=1) < .046
    throat = front & (np.abs(p[:, 0]) < .042) & (p[:, 1] < .478) & (p[:, 1] > .44)
    brow = (np.abs(p[:, 0]) < .03) & (p[:, 1] > .5) & (p[:, 2] > .06)
    pale = throat | brow | bill
    for kind, mine, tone_ in (('face', pale, (1.3, 1.25, 1.15)), ('breast', front & ~pale, (1.08, 1.02, .95)), ('back', ~front & ~pale, (1.05, 1.02, .98))):
        m = mine.sum(); size = (.85 + .3 * rng.random(m)) * (1 + .7 * low[mine])
        # the lowest hang free over the shoulders instead of curling in under the head
        out.cards(kind, *lay(surface, p[mine], away[mine] + V(0, -1.6, 0) * low[mine, None] + (rng.random((m, 3)) - .5) * .25, .033 * size * (1 + .5 * low[mine]), .021 * size, .001,
                             .005 + .004 * rng.random(m), rows=3, stand=.75 * low[mine]), tints(m, tone_))
    # the face: rings of thin feathers round each eye, a dark rim outside
    for x, e in ((1, eyes[0]), (-1, eyes[1])):
        look = turn((0, 1, 0), x * SQUINT) @ V(0, 0, 1)
        a1 = unit(np.cross((0, 1, 0), look)); a2 = np.cross(look, a1)
        for ring, (r0, length, width, tint, m) in enumerate(((.0415, .0185, .0135, (.2, .15, .11), 40), (.029, .0235, .013, (.92, .84, .73), 36), (.0175, .021, .0105, (1.1, 1.04, .96), 32))):
            ang = (np.arange(m) + .5 * (ring % 2)) / m * 2 * math.pi + (rng.random(m) - .5) * .08
            d = a1 * np.cos(ang)[:, None] + a2 * np.sin(ang)[:, None]
            inner = ramp(-d[:, 0] * x, .35, .8)                     # towards the bill: short, no rim
            keep = ~((ring == 0) & (inner > .35))
            d, ang, inner = d[keep], ang[keep], inner[keep]
            root = e + d * r0 - look * .004
            c = tints(len(d), tint, .1)
            up = ramp(d[:, 1], .55, .95)[:, None]                   # paler brows
            c = c * (1 - up) + np.minimum(c * 1.45 + .12, 1.25) * up if ring else c
            out.cards('face', *lay(surface, root, d, length * (1 - .45 * inner), width, .001 + .002 * ring, .004, rows=3), c)
    # bristles over the bill's root, and the white moustache
    m = 26
    a = np.linspace(-1.25, 1.25, m)
    root = np.stack([.0045 * np.sin(a), .513 - .006 * np.abs(a) + .002 * rng.random(m), np.full(m, .116)], 1)
    d = np.stack([np.sin(a) * .8, -.75 + .45 * np.cos(a * 1.3) * 0 - .1 * rng.random(m), .55 * np.cos(a)], 1)
    out.cards('face', *lay(surface, root, row(d), .031, .0085, .003, .004, rows=3, stand=.92), tints(m, (1.35, 1.28, 1.16), .1))
    # bill: a hooked cone
    hook, tube, faces = 9, [], []
    for i in range(hook):
        t = i / (hook - 1); r = .0098 * (1 - t) ** .75 + .0004
        c = V(0, .508 - .034 * t - .012 * t * t, .112 + .026 * math.sin(t * 2.1) * (1 - .35 * t))
        for j in range(8):
            g = j / 8 * 2 * math.pi
            tube.append(c + V(math.cos(g) * r * .72, math.sin(g) * r * .35, math.sin(g) * r))
    for i in range(hook - 1):
        for j in range(8):
            q = [i * 8 + j, i * 8 + (j + 1) % 8, (i + 1) * 8 + j, (i + 1) * 8 + (j + 1) % 8]
            faces += [(q[0], q[1], q[2]), (q[1], q[3], q[2])]
    tube, faces = np.array(tube), np.array(faces)
    if (normals(tube, faces) * (tube - tube.mean(0))).sum() < 0:
        faces = faces[:, ::-1]
    out.solid(tube, faces, (.02, .019, .022))
    # the ears: tufts of long pointed feathers, back and out
    for x in (1, -1):
        m = 14
        k = np.linspace(0, 1, m)
        root = np.stack([x * (.03 + .042 * k), .582 - .016 * k + .004 * rng.random(m), .058 - .034 * rng.random(m)], 1)
        stray, reach = (rng.random((m, 3)) - .5) * V(.016, .02, .012), .72 + .3 * rng.random(m)
        tuft = lambda tip: lay(surface, root, row(tip - root), np.linalg.norm(tip - root, axis=1) * reach, .015, -.004, .0, rows=4, stand=1.)
        out.cards('tuft', *tuft(V(x * .088, .652, .014) + stray), tints(m, (1.25, 1.15, 1.05), .2), {'upright': tuft(V(x * .05, .684, .02) + stray)})   # they close into one point
        # the brow: a ridge over the eye, low at the bill and high at the ear, that makes her stern
        m = 12
        k = np.linspace(0, 1, m)
        root = np.stack([x * (.012 + .046 * k), .528 + .017 * k + .006 * np.sin(k * 3.1), .116 - .016 * k * k], 1)
        d = np.stack([x * np.ones(m), .42 + .1 * rng.random(m), -.1 - .95 * k], 1)
        out.cards('face', *lay(surface, root, row(d), .029, .0125, .009, .0, rows=3, stand=.6), tints(m, (1.0, .9, .78), .12))
    return out.mesh('owl_head', HEAD_AT)


def eyes():
    """glossy balls: black pupil wide open for the night, orange iris; the lids over them"""
    lon, lat = 20, 12
    P, Q, C, F = [], [], [], []
    for x in (1, -1):
        e = EYE_AT * V(x, 1, 1)
        look = turn((0, 1, 0), x * SQUINT) @ V(0, 0, 1)
        a1 = unit(np.cross((0, 1, 0), look)); a2 = np.cross(look, a1)

        def globe(r, reach, R):
            v = [look * r]
            for i in range(1, lat):
                t = reach * i / (lat - 1)
                for j in range(lon):
                    g = 2 * math.pi * j / lon
                    v.append(r * (look * math.cos(t) + (a1 * math.cos(g) + a2 * math.sin(g)) * math.sin(t)))
            return e + np.array(v) @ R.T
        faces = []
        at = lambda i, j: 1 + (i - 1) * lon + j % lon
        for j in range(lon):
            faces.append((0, at(1, j), at(1, j + 1)))
            for i in range(1, lat - 1):
                faces += [(at(i, j), at(i + 1, j), at(i + 1, j + 1)), (at(i, j), at(i + 1, j + 1), at(i, j + 1))]
        faces = np.array(faces)
        ang = np.degrees(np.concatenate([[0], np.repeat(np.arange(1, lat) * 1.45 / (lat - 1), lon)]))
        iris = np.array([(.95, .30, .018), (.72, .17, .008)])[(np.arange(len(ang)) * 7 % 5 < 2).astype(int)]
        col = np.where((ang < 24)[:, None], (.003, .003, .004), np.where((ang < 55)[:, None], iris * (.6 + .5 * ramp(ang, 24, 46))[:, None], (.01, .008, .007)))
        ball_ = globe(EYE, 1.45, np.eye(3))
        i0 = sum(map(len, P)); P.append(ball_); Q.append(ball_); C.append(col); F.append(faces + i0)
        # the lid waits turned up into the head and comes down over the eye
        open_, shut = globe(EYE * 1.05, 1.15, turn(a1, -2.05)), globe(EYE * 1.05, 1.2, turn(a1, .12))
        i0 += len(ball_); P.append(open_); Q.append(shut); C.append(np.broadcast_to((.3, .235, .165), open_.shape)); F.append(faces + i0)
    p, q, f = np.concatenate(P), np.concatenate(Q), np.concatenate(F)
    return dict(name='owl_eyes', position=p - HEAD_AT, normal=normals(p, f), color=np.concatenate(C), index=f, targets={'blink': (q - HEAD_AT, normals(q, f))})


# ── wings ───────────────────────────────────────────────────────────
FLIGHT = ('half', 'level', 'up', 'down')
# rad: the arm from the level, the hand on top of it, the hand swept back in the wing's own plane
BEAT = {'half': (.45, .1, 1.25), 'level': (.06, 0., 0.), 'up': (.8, -.35, 0.), 'down': (-.62, .22, 0.)}


def wings():
    out = Plumage(FLIGHT)
    ms = trunk_masses(); surface = Surface(ms)
    for x in (1, -1):
        # folded: the wrist at the breast's edge, forearm back along the side, hand down
        W0, E0, H0 = V(x * .118, .372, .05), V(x * .118, .275, -.075), V(x * .124, .245, .01)
        # open, in the plane of the back (x out, y towards the head)
        S, E, W, H = V(x * .085, .385, -.02), V(x * .2, .352, -.024), V(x * .385, .402, -.024), V(x * .52, .392, -.024)

        def flap(p, n, name):
            """the open wing turned about the shoulder, its outer half about the wrist on top of that"""
            arm, hand, sweep = BEAT[name]
            if sweep:
                # the hand closes like a fan about the wrist, and the elbow draws it in
                a = -x * sweep * ramp(p[..., 0] * x, .3, .5); c, s = np.cos(a), np.sin(a); q = p - W
                swept = lambda v: np.stack([v[..., 0] * c - v[..., 1] * s, v[..., 0] * s + v[..., 1] * c, v[..., 2]], -1)
                p, n = W + swept(q), swept(n)
                p = p - V(x * .4, 0, 0) * np.maximum(p[..., 0] * x - .12, 0)[..., None]
            for pivot, angle, share in ((W, hand, ramp(p[..., 0] * x, .3, .55)), (S, arm, np.ones(p.shape[:-1]))):
                a = angle * share
                c, s = np.cos(a), np.sin(a)
                q = p - pivot
                # towards the back is up: −z
                turned = lambda v: np.stack([v[..., 0] * c + v[..., 2] * s * x, v[..., 1], v[..., 2] * c - v[..., 0] * s * x], -1)
                p, n = pivot + turned(q), turned(n)
            return p, n

        def open_cards(root, d, length, width, layer, rows, cols, up):
            N = len(root); pos, nor = np.empty((N, rows, cols, 3)), np.empty((N, rows, cols, 3))
            side = np.cross(d, up)
            for r in range(rows):
                t = r / (rows - 1)
                for c in range(cols):
                    k = c / (cols - 1) * 2 - 1
                    pos[:, r, c] = root + d * (length * t)[:, None] + side * (k * width / 2)[:, None] + up * (layer + .012 * t * t - .1 * width * k * k)[:, None]
                    nor[:, r, c] = row(up + side * k * .3)
            return pos, nor

        def feathers_of(kind, folded_root, folded_way, open_root, open_way, length, width, layer, tint, rows=5, cols=3, open_layer=None, up=V(0, 0, -1.)):
            N = len(folded_root)
            full = lambda a: np.broadcast_to(np.asarray(a, float), (N,)).astype(float)
            length, width, layer = full(length), full(width), full(layer)
            p, n = lay(surface, folded_root, folded_way, length, width * .82, layer, .003, rows, cols, cup=.05)
            q, m = open_cards(open_root, row(open_way), length, width, full(layer if open_layer is None else open_layer) * .7, rows, cols, up)
            if x < 0:                       # mirrored across: the painted outer vane stays outside
                p, n, q, m = (a[:, :, ::-1] for a in (p, n, q, m))
            out.cards(kind, p, n, tint, {k: flap(q, m, k) for k in FLIGHT}, mirrored=x < 0)

        mix = lambda a, b, k: a * (1 - k[:, None]) + b * k[:, None]
        k = np.linspace(0, 1, 10)                                        # primaries, the innermost first
        fan = np.radians(8 + 70 * k ** 1.15)
        feathers_of('primary', mix(W0 + V(0, -.05, -.012), H0, k), np.stack([-x * .16 * np.ones(10), -np.ones(10), -.62 + .16 * k], 1),
                    mix(W, H, k), np.stack([x * np.sin(fan), -np.cos(fan), 0 * k], 1), .27 + .07 * np.sin(k * 2.4), .058, .013 + .0006 * k, tints(10, (.95, .92, .88), .06), rows=6)
        k = np.linspace(0, 1, 12)                                        # secondaries, from the wrist to the elbow and past it
        feathers_of('primary', mix(W0 + V(0, -.02, -.02), E0, k), np.stack([-x * .1 * np.ones(12), -np.ones(12), -.55 + .1 * k], 1),
                    mix(W, S + V(x * .03, -.02, 0), k), np.stack([x * (.12 - .2 * k), -np.ones(12), 0 * k], 1), .235 - .04 * k, .066, .017, tints(12, (1., .96, .9), .06))
        for j, (kind, m, length, width, drop, layer) in enumerate((('covert', 16, .115, .056, .036, .021), ('covert', 17, .082, .05, .022, .0245), ('back', 19, .058, .042, .010, .0275), ('covert', 20, .044, .036, .001, .0295))):
            k = np.linspace(0, 1, m) + (rng.random(m) - .5) * .03
            line = lambda a, b, c: np.where((k < .4)[:, None], mix(a, b, np.clip(k / .4, 0, 1)), mix(b, c, np.clip((k - .4) / .6, 0, 1)))
            folded = line(H0, W0, E0) + V(0, -drop * .9, -drop * .3)
            feathers_of(kind, folded, np.stack([-x * .08 * np.ones(m), -np.ones(m), -.5 + .2 * rng.random(m)], 1),
                        line(H, W, S) + V(0, -drop, 0), np.stack([x * (.75 * (1 - np.clip(k / .4, 0, 1)) + .05), -np.ones(m), 0 * k], 1), length * (.9 + .2 * rng.random(m)), width, layer, tints(m, (1., .97, .93), .14), rows=4)
        for m, length, width, drop, layer in ((15, .1, .056, .02, .009), (19, .06, .044, .002, .013)):       # and the pale lining, tucked away when folded
            k = np.linspace(0, 1, m)
            line = lambda a, b, c: np.where((k < .4)[:, None], mix(a, b, np.clip(k / .4, 0, 1)), mix(b, c, np.clip((k - .4) / .6, 0, 1)))
            feathers_of('belly', line(H0, W0, E0), np.stack([0 * k, -np.ones(m), -.5 * np.ones(m)], 1), line(H, W, S) + V(0, -drop, .012),
                        np.stack([x * (.75 * (1 - np.clip(k / .4, 0, 1)) + .05), -np.ones(m), 0 * k], 1), length, width, -.02, tints(m, (.9, .84, .76), .14), rows=4, open_layer=layer, up=V(0, 0, 1.))
        # the arm itself, under the coverts
        ring, seg = 6, 9
        path0 = [H0, H0 * .5 + W0 * .5, W0, W0 * .67 + E0 * .33, W0 * .33 + E0 * .67, E0, E0 * .6 + V(x * .1, .36, .0) * .4, V(x * .1, .36, .0), V(x * .09, .37, .0)]
        path1 = [H, H * .5 + W * .5, W, W * .67 + E * .33, W * .33 + E * .67, E, E * .5 + S * .5, S, S - V(x * .04, 0, 0)]
        thick = [.005, .010, .013, .014, .015, .016, .018, .018, .012]

        def tube(path, flat):
            v = []
            for i, (c, r) in enumerate(zip(path, thick)):
                along = unit(path[min(i + 1, seg - 1)] - path[max(i - 1, 0)])
                u = unit(np.cross(along, V(0, .3, 1))); w = np.cross(along, u)
                v += [c + (u * math.cos(g) + w * math.sin(g)) * r for g in np.arange(ring) / ring * 2 * math.pi]
            return np.array(v)
        faces = []
        for i in range(seg - 1):
            for j in range(ring):
                a, b, c, d = i * ring + j, i * ring + (j + 1) % ring, (i + 1) * ring + j, (i + 1) * ring + (j + 1) % ring
                faces += [(a, b, c), (b, d, c)]
        t1 = tube(path1, 1); faces = np.array(faces)
        if (normals(t1, faces) * (t1 - np.repeat(path1, ring, axis=0))).sum() < 0:
            faces = faces[:, ::-1]
        folded = tube(path0, 1) - V(x * .06, 0, 0)
        out.solid(folded, faces, (.11, .066, .034), {k: flap(t1, t1 * 0, k)[0] for k in FLIGHT})
    # the tail: twelve feathers in a stack, fanned out in flight
    k = np.linspace(-1, 1, 12)
    order = -.004 * np.abs(k)
    root = np.stack([.014 * k, .098 + 0 * k, -.096 + order], 1)
    closed = row(np.stack([.10 * k, -np.ones(12), -.24 + 0 * k], 1)); opened = row(np.stack([.62 * k, -np.ones(12), -.10 + 0 * k], 1))

    def tail(d, w):
        rows, cols = 5, 3
        pos, nor = np.empty((12, rows, cols, 3)), np.empty((12, rows, cols, 3))
        n = row(np.cross(np.cross(d, V(0, 0, -1.)), d) + V(.18, 0, 0) * k[:, None]); side = np.cross(d, n)
        for r in range(rows):
            for c in range(cols):
                a, s = r / (rows - 1), c / (cols - 1) * 2 - 1
                pos[:, r, c] = root + d * .2 * a + side * (s * w / 2) + n * (.004 * (1 - np.abs(k)) - .05 * w * s * s)[:, None]
                nor[:, r, c] = row(n + side * s * .25)
        return pos, nor
    p, n = tail(closed, .05); q, m = tail(opened, .062)
    out.cards('tail', p, n, tints(12, (.95, .92, .88), .06), {name: (q, m) for name in FLIGHT})
    return out.mesh('owl_wings')


def main():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    parts = [body(), head(), eyes(), wings()]
    os.makedirs(OUT, exist_ok=True)
    write_glb(os.path.join(OUT, 'owl.glb'), parts)
    im = bpy.data.images.new('feathers', feathers.SHEET, feathers.SHEET, alpha=True)
    im.alpha_mode = 'CHANNEL_PACKED'                 # the colour goes on under the clear parts: no dark rims when it is scaled down
    im.pixels.foreach_set(feathers.sheet().ravel())
    im.filepath_raw = os.path.join(OUT, 'feathers.png'); im.file_format = 'PNG'; im.save()
    for m in parts:
        print(f"owl: {m['name']} {len(m['position'])} vertices, {len(m['index'])} triangles")


if __name__ == '__main__':
    main()
