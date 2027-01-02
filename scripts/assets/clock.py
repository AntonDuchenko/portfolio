"""1 April's cuckoo clock, which the owl looks out of: a Black Forest clock in the shape of a house, on a post by
the brook. Built from code after clocks of the 1860s-80s ("Bahnhaeusle", the railway keeper's house: vine leaves
along the roof, turned columns, a crossbar with rosettes, bone numerals, a leaf for a pendulum, fir cones for
weights), as big as an owl needs. Its hands run backwards, so its numerals do too.

    blender --background --factory-startup --python scripts/assets/clock.py

Into assets-src/flora/ (committed): clock.png, the wood's grain, and clock.glb; clock.mjs packs them. Metres; the
origin is on the ground under the post, +z looks at the visitor. `clock_pendulum`, `clock_minute` and the
doors turn about their own origins: src/scene/clock.ts knows where those are.
"""
import math
import os
import sys

import numpy as np
from mathutils.geometry import tessellate_polygon

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from flesh import write_glb                                   # noqa: E402
from flora import Plant, V, tris, unit                        # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets-src/flora')
WOOD = 'Wood'
X, Y, Z = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)
# linear: smoked oak for the case, walnut for what is turned, limewood for what is carved, bone
SMOKED, WALNUT, LIME, BONE, RED, NIGHT = V(.06, .035, .021), V(.115, .06, .031), V(.215, .125, .062), V(.62, .54, .41), V(.13, .042, .024), V(.006, .004, .003)
GRAIN = .6, .22                                               # m: the grain's tile along the wood and across it

# the case: half its width, its foot, the ridge and how steep the roof is; the walls' front
HALF, FOOT, RIDGE, STEEP, FRONT = .34, 1.14, 2.7, .9, .17       # the ridge: the open doors swing under the gable's board
DOOR, SILL, ARCH = .2, 1.8, 2.14                              # half the doorway, its foot, where its arch begins
DIAL, DIAL_R = V(0, 1.53, FRONT), .235
COLUMN = HALF + .03
BAR = 1.25                                                    # the crossbar's height
gable = lambda x: RIDGE - STEEP * abs(x)


class Carving(Plant):
    """what a carver has: boards sawn to an outline, turned wood, leaves. Each piece gets its own stretch of grain."""

    def lot(self):
        """where on the grain's tile a piece of wood was cut, and how dark it came out"""
        return self.rng.random(2), self.rng.uniform(.9, 1.1)

    def piece(self, p, n, f, colour, along, shade=1., lot=None, girth=None):
        """`along`: the way its grain runs; `lot`: one for all the faces of a piece; `girth`: m round it, for what is turned"""
        offset, tint = lot or self.lot()
        p, n = np.asarray(p, float).reshape(-1, 3), np.asarray(n, float).reshape(-1, 3); along = unit(np.asarray(along, float))
        across = np.where(np.abs(n @ X)[:, None] > .7, Z, X); across = unit(across - (across @ along)[:, None] * along + 1e-6 * Y)
        uv = np.column_stack([((p * across).sum(-1) if girth is None else girth) / GRAIN[1], p @ along / GRAIN[0]]) + offset
        self.add(WOOD, p, n, uv, np.asarray(colour) * np.broadcast_to(np.asarray(shade, float).reshape(-1, 1), (len(p), 1)) * tint, f)

    def board(self, outline, back, front, colour, along=Y, bevel=.006, frame=(X, Y, Z), at=V(0, 0, 0), behind=None):
        """sawn to `outline` (anticlockwise, seen from the front), its front edge taken off"""
        lot = self.lot(); q = np.asarray(outline, float); q = q[np.linalg.norm(q - np.roll(q, 1, 0), axis=1) > 1e-6]; k = len(q); m = np.asarray(frame)
        edge = unit(np.roll(q, -1, 0) - q); out = np.column_stack([edge[:, 1], -edge[:, 0]]); before = np.roll(out, 1, 0)
        miter = unit(out + before); soft = (out * before).sum(1) > .8; inner = q - miter * (bevel / np.maximum(.5, (miter * out).sum(1)))[:, None]
        world = lambda xy, z: np.column_stack([xy, np.broadcast_to(z, len(xy))]) @ m + at
        face = np.array(tessellate_polygon([[(*p, 0) for p in inner]])).reshape(-1, 3); a, b, c = (inner[face[:, i]] for i in range(3))
        turned = (b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0] < 0; face[turned] = face[turned][:, ::-1]
        self.piece(world(inner, front), np.tile(m[2], (k, 1)), face, colour, along, lot=lot)
        self.piece(world(q, back), np.tile(-m[2], (k, 1)), face[:, ::-1], colour if behind is None else behind, along, lot=lot)
        i, j = np.arange(k), (np.arange(k) + 1) % k; ends = lambda s: (np.where(soft[i, None], miter[i], out[i]), np.where(soft[j, None], miter[j], out[i]))[s]
        for near, far, za, zb, lean, tone in ((q, q, back, front - bevel, 0, .8), (q, inner, front - bevel, front, 1, 1.25)):
            corner = np.stack([world(near[i], za), world(near[j], za), world(far[j], zb), world(far[i], zb)], 1)
            n = np.stack([np.column_stack([ends(s), np.full(k, lean)]) @ m for s in (0, 1, 1, 0)], 1); o = np.arange(k)[:, None] * 4
            self.piece(corner, unit(n), np.concatenate([o + [0, 1, 2], o + [0, 2, 3]]), colour, along, tone, lot)

    def box(self, lo, hi, colour, along=Y, bevel=.005, behind=None):
        (x0, y0, z0), (x1, y1, z1) = lo, hi; self.board([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1, colour, along, bevel, behind=behind)

    def turned(self, profile, at, axis, colour, sides=18, flutes=0, deep=0.):
        """on the lathe: `profile`: (radius, along the axis); then cut with `flutes`"""
        lot = self.lot(); axis = unit(V(*axis)); a = unit(np.cross(axis, V(.3, .2, .93))); b = np.cross(axis, a); q = np.asarray(profile, float); s = np.arange(sides + 1) / sides * 2 * np.pi
        ring = a * np.cos(s)[:, None] + b * np.sin(s)[:, None]; cut = 1 - deep * (.5 - .5 * np.cos(s * flutes))
        for (r0, h0), (r1, h1) in zip(q[:-1], q[1:]):
            slope = unit(V(h1 - h0, r0 - r1, 0)); n = ring * slope[0] + axis * slope[1]
            p = np.stack([at + ring * (r * cut)[:, None] + axis * h for r, h in ((r0, h0), (r1, h1))]); i = np.arange(sides); w = sides + 1
            f = np.concatenate([np.stack([i, i + 1, i + w + 1], -1), np.stack([i, i + w + 1, i + w], -1)]); d = np.cross(p.reshape(-1, 3)[f[0, 1]] - p.reshape(-1, 3)[f[0, 0]], p.reshape(-1, 3)[f[0, 2]] - p.reshape(-1, 3)[f[0, 0]])
            self.piece(p, np.concatenate([n, n]), f if d @ n[0] > 0 else f[:, ::-1], colour, axis, np.tile(.72 + .28 * cut, 2) * (.85 if r0 == r1 else 1), lot, np.tile(s, 2) * q[:, 0].max())

    def leaf(self, foot, tip, face, size, colour=LIME, curl=.16):
        """a vine leaf, five lobes, hollowed along its veins"""
        tip, face = unit(V(*tip)), unit(V(*face)); face = unit(face - tip * (face @ tip)); side = np.cross(tip, face); n = 48; s = np.arange(n + 1) / n * 2 * np.pi - np.pi
        veins = np.array([0, .95, -.95, 2.0, -2.0]); long = np.array([1, .84, .84, .56, .56]); off = np.abs(s[:, None] - veins); lobes = long * np.exp(-(off / .56) ** 2.4)
        r = np.maximum(.56 * (1 - .75 * np.exp(-((np.pi - np.abs(s)) / .3) ** 2)), lobes.max(1)) * (1 + .07 * (np.abs((s * 24 / (2 * np.pi)) % 1 - .5) * 4 - 1)); r[-1] = r[0]
        vein = np.minimum(1, off.min(1) / .34); rho = np.array([.02, .3, .55, .8, .97, 1]); k = len(rho)
        h = np.stack([size * (.17 * np.sin(np.pi * min(1, t * .92 + .08)) * (.25 + .75 * vein) - curl * t ** 2.4 * (r / r.max())) for t in rho]); h[-1] -= size * .05
        p = foot + (tip * (np.cos(s) * r)[:, None] * rho[:, None, None] + side * (np.sin(s) * r)[:, None] * rho[:, None, None]) * size + face * h[..., None]
        du = np.gradient(p, axis=0); dv = np.roll(p[:, :-1], -1, 1) - np.roll(p[:, :-1], 1, 1); dv = np.concatenate([dv, dv[:, :1]], 1); m = unit(np.cross(du, dv)); m *= np.sign(m @ face)[..., None]
        m[0] = face; m[-1] = unit(m[-1] + (p[-1] - foot) / size * 1.5); i, j = np.meshgrid(np.arange(k - 1), np.arange(n), indexing='ij'); q = i * (n + 1) + j; w = n + 1
        f = np.concatenate([np.stack([q, q + w, q + w + 1], -1).reshape(-1, 3), np.stack([q, q + w + 1, q + 1], -1).reshape(-1, 3)]); a = p.reshape(-1, 3)
        if np.cross(a[f[40, 1]] - a[f[40, 0]], a[f[40, 2]] - a[f[40, 0]]) @ face < 0:
            f = f[:, ::-1]
        self.piece(p, m, f, colour, tip, ((.5 + .55 * vein) * np.array([.6, .9, 1.05, 1.1, 1, .5])[:, None]).ravel())

    def vine(self, path, r, colour=LIME, sides=7):
        """a tendril; `r` at its root, a third of it at its end"""
        path = np.asarray(path, float); steps = np.linspace(0, 1, len(path)); self.tube(WOOD, path, r * (1 - .67 * steps), sides, .9); self.parts[WOOD][3][-1][:] = colour * self.rng.uniform(.85, 1.1)

    def scroll(self, at, r, turns, start, hand, thick, lead=None, face=(X, Y)):
        """a tendril wound into a snail; `lead`: where it comes from"""
        s = np.linspace(0, 1, 26); a = start + hand * s * turns * 2 * np.pi; rad = r * (1 - s) ** .8 + .004
        path = at + np.cos(a)[:, None] * rad[:, None] * face[0] + np.sin(a)[:, None] * rad[:, None] * face[1]
        if lead is not None:                                  # in along the curve's own beginning
            t = np.linspace(0, 1, 7)[:-1, None]; tangent = unit(path[1] - path[0]); bend = path[0] - tangent * np.linalg.norm(path[0] - lead) * .5
            path = np.concatenate([(1 - t) ** 2 * lead + 2 * t * (1 - t) * bend + t ** 2 * path[0], path])
        self.vine(path, thick); self.turned([(0, -.004), (thick * 1.3, 0), (thick * 1.3, .004), (0, .01)], at, Z, LIME, 8)


arc = lambda cx, cy, r, a0, a1, n: [(cx + r * math.cos(a), cy + r * math.sin(a)) for a in np.linspace(a0, a1, n)]


# ── the case ──────────────────────────────────────────────────────────
def walls(c):
    """upright boards round a doorway, closed to the ridge; the back, the sides, a dark room within"""
    plank = lambda x0, x1, y0, y1=None: c.board([(x0, y0), (x1, y0), (x1, gable(x1) + .012 if y1 is None else y1), (x0, gable(x0) + .012 if y1 is None else y1)], FRONT - .035, FRONT, SMOKED, behind=NIGHT)
    for s in (-1, 1):
        for a, b in ((.27, .34), (DOOR, .27)):
            plank(*sorted((s * a, s * b)), FOOT)
        plank(*sorted((s * DOOR, s * .067)), FOOT, SILL)
        c.board([(s * .34, FOOT), (s * .34, gable(.34) + .012), (s * .34 - .03 * s, gable(.31) + .012), (s * .34 - .03 * s, FOOT)][::s], -.19, FRONT - .035, SMOKED, behind=NIGHT)
    plank(-.067, .067, FOOT, SILL)
    c.board([*arc(0, ARCH, DOOR, np.pi, 0, 15), (DOOR, gable(DOOR) + .012), (0, RIDGE + .012), (-DOOR, gable(DOOR) + .012)], FRONT - .035, FRONT, SMOKED, behind=NIGHT)
    house = [(-HALF, FOOT), (HALF, FOOT), (HALF, gable(HALF) + .012), (0, RIDGE + .012), (-HALF, gable(HALF) + .012)]
    c.board(house, -.2, -.17, NIGHT, behind=SMOKED); c.box((-.36, FOOT - .035, -.2), (.36, FOOT, FRONT + .02), WALNUT, X)
    c.box((-.325, SILL - .03, -.18), (.325, SILL, FRONT - .02), NIGHT, X)   # its floor, and the ceiling: no roof to be seen from the door
    for s in (-1, 1):
        c.board([(0, RIDGE - .035), (0, RIDGE - .01), (s * .325, gable(.325) - .01), (s * .325, gable(.325) - .035)][::s], -.18, FRONT - .02, NIGHT)


def doorway(c):
    """a carved arch round it, the sill she comes out on"""
    ring = lambda r0, r1, z, colour: c.board([(-r1, SILL), (-r0, SILL), *arc(0, ARCH, r0, np.pi, 0, 17), (r0, SILL), (r1, SILL), *arc(0, ARCH, r1, 0, np.pi, 17)], FRONT - .03, z, colour)
    ring(DOOR - .004, DOOR + .045, FRONT + .018, WALNUT); ring(DOOR - .002, DOOR + .02, FRONT + .032, LIME)
    c.box((-.27, SILL - .03, FRONT - .03), (.27, SILL, FRONT + .15), WALNUT, X, .008)
    scallops = [p for i in range(6) for p in arc(-.25 + .5 * (i + .5) / 6, SILL - .045, .5 / 12, np.pi, 2 * np.pi, 7)]
    c.board([*scallops, (.25, SILL - .025), (-.25, SILL - .025)], FRONT + .115, FRONT + .135, LIME, X, .004)
    for x in (-.2, .2):                                       # a bracket under each end of it
        c.board([(0, 0), (.02, 0), (.13, .085), (.13, .1), (0, .1)], -.012, .012, WALNUT, X, .003, (Z, Y, -X), V(x, SILL - .13, FRONT))


def dial(c):
    at, ring = DIAL, DIAL_R
    c.turned([(ring + .012, 0), (ring + .012, .018), (ring, .034), (ring - .016, .034), (ring - .024, .02)], at, Z, WALNUT, 56)
    c.turned([(ring - .024, .02), (ring - .03, .0165), (.118, .0165)], at, Z, SMOKED * .75, 56)
    c.turned([(.118, .0165), (.116, .028), (.104, .032), (.096, .022), (.07, .024), (.062, .034), (.05, .034), (.044, .024), (.024, .026), (.02, .046), (0, .046)], at, Z, LIME, 40)
    stroke = {'I': ([((0, -1), (0, 1))], .5), 'V': ([((-.42, 1), (0, -1)), ((.42, 1), (0, -1))], 1.15), 'X': ([((-.42, -1), (.42, 1)), ((.42, -1), (-.42, 1))], 1.15)}
    for hour, text in enumerate(('XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI')):
        a = hour * np.pi / 6; out = V(-math.sin(a), math.cos(a), 0); right = np.cross(out, Z); wide = sum(stroke[t][1] for t in text); tall = .027; w = min(.021, .088 / wide); x = -wide / 2
        mid = at + out * .164 + Z * .0165; bar = lambda p, q, half: c.board([(p[0] - half, p[1]), (q[0] - half, q[1]), (q[0] + half, q[1]), (p[0] + half, p[1])][::-1 if q[1] > p[1] else 1], 0, .007, BONE, out, .0012, (right, out, Z), mid)
        for t in text:
            lines, room = stroke[t]
            for k, (p, q) in enumerate(lines):
                f = lambda v: ((x + room / 2 + v[0]) * w, v[1] * tall)
                bar(f(p), f(q), .0042 if k == 0 or t == 'I' else .0026)
            x += room
        for e in (-1, 1):
            h = wide * w / 2 + .002; c.board([(-h, -.0025), (h, -.0025), (h, .0025), (-h, .0025)], 0, .0066, BONE, out, .001, (right, out, Z), mid + out * e * tall)
    hand(c, .1, at + Z * .046, -2 * np.pi / 3)                # eight, on such a dial


def frame(c):
    """the turned columns, the crossbar with its rosettes, the drops"""
    for s in (-1, 1):
        x = s * COLUMN; z = FRONT + .012; top = gable(COLUMN) - .06
        c.box((x - .042, top - .09, z - .05), (x + .042, top + .1, z + .038), WALNUT); c.leaf(V(x, top - .05, z + .04), Y, Z, .075, LIME, .05)
        low = BAR + .06; h = top - .09 - low
        profile = [(.036, 0), (.036, .03), (.026, .04), (.034, .055), (.034, .065), (.022, .08), (.029, .16), (.031, h * .45), (.027, h - .12), (.02, h - .09), (.033, h - .075), (.033, h - .06), (.024, h - .045), (.036, h - .03), (.036, h)]
        c.turned(profile, V(x, low, z), Y, WALNUT, 20, 10, .12)
        c.box((x - .058, BAR - .058, FRONT - .05), (x + .058, BAR + .06, FRONT + .062), RED, X, .008)
        c.turned([(.046, .0), (.046, .006), (.036, .016), (.02, .021), (.012, .019), (.011, .027), (0, .031)], V(x, BAR, FRONT + .062), Z, LIME, 32, 8, .22)
        c.turned([(.03, 0), (.034, -.014), (.02, -.026), (.03, -.05), (.033, -.066), (.022, -.092), (.009, -.106), (.014, -.118), (.012, -.13), (0, -.15)], V(x, BAR - .056, FRONT + .006), Y, WALNUT, 16)
        c.turned([(.024, 0), (.024, .035), (.016, .045), (.028, .062), (.03, .078), (.02, .095), (.011, .102), (.016, .114), (.012, .128), (0, .134)], V(s * (COLUMN + .055), BAR, FRONT + .01), X * s, WALNUT, 16)
    c.box((-COLUMN + .05, BAR - .03, FRONT), (COLUMN - .05, BAR + .03, FRONT + .045), WALNUT, X, .012)
    c.turned([(.013, -.3), (.013, .3)], V(0, BAR + .034, FRONT + .03), X, LIME, 8)
    c.turned([(.011, -.3), (.011, .3)], V(0, BAR - .034, FRONT + .03), X, RED, 8)


def roof(c):
    """four lapped boards a side, a scalloped board along the gable, vine leaves growing up to the ridge"""
    slope = math.atan(STEEP); down = lambda s: V(s * math.cos(slope), -math.sin(slope), 0); up = lambda s: V(s * math.sin(slope), math.cos(slope), 0); top = V(0, RIDGE, 0); LONG = .74
    for s in (-1, 1):
        d, u = down(s), up(s); lay = Z if s > 0 else -Z
        for k in range(4):                                    # each from under the one above
            a, tilt = k * LONG / 4 - .012, .07; dd = d * math.cos(tilt) - u * math.sin(tilt) * -1; uu = np.cross(lay, dd) * (1 if np.cross(lay, dd) @ u > 0 else -1)
            quad = [(0, 0), (LONG / 4 + .045, 0), (LONG / 4 + .045, .024), (0, .024)]
            m = (dd, uu, np.cross(dd, uu)); z = m[2] @ Z; c.board(quad, -.235 if z > 0 else -(FRONT + .16), FRONT + .16 if z > 0 else .235, WALNUT * (.8 + .1 * (k % 2)), Z, .004, m, top + d * max(a, 0) + u * (.03 - .012))
        m = (d, u, np.cross(d, u)); z = m[2] @ Z; n = 9; w = LONG / n
        cut = [p for i in range(n) for p in arc((i + .5) * w, -.03, w / 2, np.pi, 2 * np.pi, 7)]; edge = [*cut, (LONG, .05), (-.04, .05)]
        c.board(edge, FRONT + .125, FRONT + .15, LIME * .8, d, .005, m, top) if z > 0 else c.board([(-x, y) for x, y in edge][::-1], FRONT + .125, FRONT + .15, LIME * .8, d, .005, (-d, u, Z), top)
        for i in range(n):                                    # a drilled hole in every scallop
            c.turned([(.011, 0), (.0, .0015)], top + d * (i + .5) * w - u * .03 + Z * (FRONT + .1495), Z, NIGHT, 10)
        front = Z * (FRONT + .165); t = np.linspace(.02, .97, 30); wave = .075 + .024 * np.sin(t * 20); c.vine(top + front + d * (t * LONG)[:, None] + u * wave[:, None], .012)
        for k, (at, size) in enumerate(((.16, .17), (.41, .155), (.66, .14), (.9, .12))):
            lean = unit(u * 1 - d * .35 + V(0, .15, 0)); foot = top + front + d * at * LONG + u * .085
            c.leaf(foot + Z * .008, lean, Z + d * .25 * (-1) ** k + u * .15, size * .8)
            if k < 3:
                c.scroll(foot + d * .085 + u * .03, .022, 1.2, -1.2 * s, s, .006, foot + d * .03 - u * .01)
    for a, size, lift in ((0, .2, .13), (.85, .155, .09), (-.85, .155, .09)):
        tip = V(math.sin(a), math.cos(a), 0); c.leaf(top + V(0, lift, FRONT + .185) + tip * .035, tip, Z + tip * .2, size)
    c.vine([top + Z * (FRONT + .16) + V(0, .02, 0), top + Z * (FRONT + .17) + V(0, .09, 0), top + Z * (FRONT + .18) + V(0, .17, 0)], .015)
    c.turned([(.036, 0), (.036, .008), (.022, .018), (.012, .016), (0, .024)], top + V(0, .035, FRONT + .15), Z, RED, 20, 7, .2)
    c.board([(-.05, -.012), (0, -.05), (.05, -.012), (.05, .012), (.02, .045), (-.02, .045), (-.05, .012)], -.235, FRONT + .15, WALNUT, Z, .006, at=V(0, RIDGE + .05, 0))   # the ridge, closed
    c.leaf(V(0, ARCH + DOOR + .075, FRONT + .02), Y, Z, .1, LIME, .05)


def scrollwork(c):
    """fretwork under the eaves and on both sides, more of it and three leaves under the crossbar"""
    z = Z * (FRONT - .02)
    for s in (-1, 1):
        side = lambda x, y: V(s * (HALF + .04 + x), y, 0) + z
        for y, h in ((2.08, 1), (1.6, -1)):                  # h: which way it grows
            root = side(.005, y - h * .13)
            c.scroll(side(.085, y), .05, 1.35, np.pi / 2 * (1 - s), s * h, .011, root); c.scroll(side(.045, y - h * .115), .03, 1.2, np.pi if s < 0 else 0, -s * h, .008, side(.0, y - h * .2))
            c.leaf(side(.075, y + h * .03) + Z * .012, V(s * .55, h * .9, 0), Z, .1); c.leaf(side(.05, y - h * .1) + Z * .012, V(s * .9, -h * .25, 0), Z, .075)
    low = BAR - .05
    for s in (-1, 1):
        c.scroll(V(s * .2, low - .045, FRONT + .01), .042, 1.3, np.pi / 2, -s, .01, V(s * .045, low + .005, FRONT + .01)); c.scroll(V(s * .29, low - .03, FRONT + .01), .028, 1.2, np.pi / 2, s, .008, V(s * .15, low + .01, FRONT + .01))
        c.leaf(V(s * .1, low - .015, FRONT + .024), V(s * .75, -.7, 0), Z, .1)
    c.leaf(V(0, low - .005, FRONT + .03), -Y, Z, .135)


def post(c):
    """chamfered, on two stones' height of ground; braces up to the case, the chains and the weights"""
    w, cut, z = .078, .018, -.06; outline = [(-w + cut, -w), (w - cut, -w), (w, -w + cut), (w, w - cut), (w - cut, w), (-w + cut, w), (-w, w - cut), (-w, -w + cut)]
    up = (X, -Z, Y); c.board(outline, -.15, FOOT - .03, WALNUT * .62, Y, .004, up, V(0, 0, z))
    c.board([(x * 1.32, y * 1.32) for x, y in outline], -.15, .2, WALNUT * .55, Y, .02, up, V(0, 0, z)); c.board([(x * 1.22, y * 1.22) for x, y in outline], FOOT - .14, FOOT - .034, WALNUT * .7, Y, .012, up, V(0, 0, z))
    for s in (-1, 1):
        knee = [(s * .07, .74), (s * .07, .84), *[(s * (.07 + .2 * (1 - math.cos(a))), .84 + .225 * math.sin(a)) for a in np.linspace(.2, np.pi / 2, 9)], (s * .31, FOOT - .035), (s * .31, FOOT - .075), *[(s * (.13 + .18 * (1 - math.cos(a))), .8 + .24 * math.sin(a)) for a in np.linspace(np.pi / 2, .1, 9)]]
        area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(knee, knee[1:] + knee[:1])); c.board(knee if area > 0 else knee[::-1], z - .03, z + .03, WALNUT * .7, Y, .006)
        x, end = s * .2, (.5, .72)[s > 0]; hang = V(x, 0, .1); n = int((FOOT - .05 - end) / .021); a = np.linspace(0, 2 * np.pi, 7)
        for k in range(n):                                    # a chain: links, every other one turned
            side = X if k % 2 else Z; c.tube(WOOD, hang + Y * (end + .012 + k * .021) + side * (np.cos(a) * .0065)[:, None] + Y * (np.sin(a) * .0135)[:, None], .0022, 3, 1); c.parts[WOOD][3][-1][:] = V(.07, .06, .045)
        cone(c, hang + Y * end)


def cone(c, top):
    """a weight cast as a fir cone: scales in rows, each row half a scale on"""
    L, R, around, rows, cols, steps = .27, .046, 9, 13, 36, 40; s = np.arange(cols + 1) / cols * 2 * np.pi; t = np.linspace(0, 1, steps)
    k = t[:, None] * rows; row = np.floor(k); within = k - row; turned_ = s[None] * around / 2 / np.pi + row % 2 / 2; x = np.abs(turned_ % 1 - .5) * 2
    lip = np.clip(1.15 - x ** 2 * .9 - (1 - within) * .2, 0, 1); swell = .74 + .3 * lip * within ** .6
    shape = np.sin(np.pi * np.clip(t * .9 + .08, 0, 1)) ** .62 * (1.1 - .25 * t); r = R * shape[:, None] * swell; r[0] = .008; r[-1] = .002
    p = top + np.stack([np.cos(s) * r, np.broadcast_to(-t[:, None] * L, r.shape), np.sin(s) * r], -1); around_ = np.roll(p[:, :-1], -1, 1) - np.roll(p[:, :-1], 1, 1); around_ = np.concatenate([around_, around_[:, :1]], 1)
    n = unit(np.cross(np.gradient(p, axis=0), around_)); n *= np.sign((n * np.stack([np.cos(s) + 0 * r, 0 * r, np.sin(s) + 0 * r], -1)).sum(-1, keepdims=True) + 1e-9)
    i, j = np.meshgrid(np.arange(steps - 1), np.arange(cols), indexing='ij'); q = i * (cols + 1) + j; w = cols + 1
    f = np.concatenate([np.stack([q, q + 1, q + w + 1], -1).reshape(-1, 3), np.stack([q, q + w + 1, q + w], -1).reshape(-1, 3)]); c.piece(p, n, f, V(.1, .055, .03), Y, (.35 + .75 * lip * within).ravel())
    c.turned([(.012, -.006), (.014, .006), (0, .014)], top, Y, V(.07, .06, .045), 10)


def clock():
    c = Carving('clock', 4)
    for part in (walls, doorway, dial, frame, roof, scrollwork, post):
        part(c)
    return c


# ── what moves ────────────────────────────────────────────────────────
def door(s):
    """one leaf of the two, shut, hung at its origin: `s` −1 on the left"""
    c = Carving(f'clock_door_{"lr"[s > 0]}', 8 + s); w = DOOR - .004; shape = [(0, 0), (w, 0), (w, ARCH - SILL + w - .01), *arc(w, ARCH - SILL - .01, w, np.pi / 2, np.pi, 9)]   # the left one
    c.board(shape if s < 0 else [(-x, y) for x, y in shape][::-1], -.008, .008, RED, Y, .004); mid = lambda x, y, z: V(-s * x, y, z)
    for face in (1, -1):                                      # carved on both sides: open, it shows its back
        c.leaf(mid(.105, .24, face * .009), Y, Z * face, .12, LIME, .05); c.vine([mid(.105, .06, face * .012), mid(.09, .15, face * .014), mid(.105, .25, face * .016)], .006)
    for y in (.08, .3):
        c.turned([(.009, -.03), (.009, .03)], V(0, y, .006), Y, BONE * .35, 8)
    return c


def pendulum():
    """hung at its origin: a rod and a carved leaf"""
    c = Carving('clock_pendulum', 5); c.board([(-.007, -.44), (.007, -.44), (.005, 0), (-.005, 0)], -.004, .004, LIME * .8)
    c.turned([(.07, -.008), (.074, 0), (.07, .008), (.058, .012), (.054, .006), (0, .006)], V(0, -.47, 0), Z, WALNUT, 32); c.leaf(V(0, -.5, .008), Y, Z, .085, LIME, .05); return c


def hand(c, length, at=V(0, 0, 0), a=0.):
    """pierced bone, turning about `at`"""
    k = length; m = (V(math.cos(a), -math.sin(a), 0), V(math.sin(a), math.cos(a), 0), Z); heart = [(-.0035, -.03), (.0035, -.03), (.0055, k * .3), (.0035, k * .42), (.015, k * .55), (.018, k * .66), (.010, k * .76), (.004, k * .8), (0, k), (-.004, k * .8), (-.010, k * .76), (-.018, k * .66), (-.015, k * .55), (-.0035, k * .42), (-.0055, k * .3)]
    c.board(heart, 0, .005, BONE, m[1], .0012, m, at); c.board([(0, k * .5), (.008, k * .62), (0, k * .74), (-.008, k * .62)], .004, .0056, SMOKED, m[1], .0004, m, at)
    c.turned([(.014, 0), (.014, .007), (.006, .01), (0, .01)], at, Z, BONE, 16); return c


def grain(path, w=256, h=512):
    """a seamless tile: streaks along the wood, pores; grey, the colour is the piece's own"""
    import bpy
    rng = np.random.default_rng(3); fy, fx = np.meshgrid(np.fft.fftfreq(h) * h, np.fft.fftfreq(w) * w, indexing='ij'); g = np.zeros((h, w))
    for across, along, much in ((5, 1.2, .5), (16, 2.5, .55), (52, 6, .5)):
        band = np.exp(-(fy / along) ** 2) * np.exp(-((np.abs(fx) - across) / (across * .6)) ** 2); n = np.fft.ifft2(np.fft.fft2(rng.normal(size=(h, w))) * band).real; g += much * n / n.std()
    pores = np.fft.ifft2(np.fft.fft2(rng.normal(size=(h, w))) * np.exp(-(fy / 22) ** 2 - (fx / 110) ** 2)).real; pores = np.clip(pores / pores.std() - 1.7, 0, 1)
    v = np.clip(.78 + .1 * g - .35 * pores, .25, 1); img = bpy.data.images.new('grain', w, h); img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(np.stack([v, v, v, np.ones_like(v)], -1).astype(np.float32).ravel()); img.filepath_raw = path; img.file_format = 'PNG'; img.save()


if __name__ == '__main__':
    grain(os.path.join(OUT, 'clock.png')); models = [clock(), pendulum(), hand(Carving('clock_minute', 7), .158), door(-1), door(1)]
    for m in models:
        v = np.concatenate([x['position'] for x in m.meshes()]); print(f'{m.name:15s} {tris(m):6d} tris  {v.min(0).round(3)} … {v.max(0).round(3)}')
    write_glb(os.path.join(OUT, 'clock.glb'), [x for m in models for x in m.meshes()])
