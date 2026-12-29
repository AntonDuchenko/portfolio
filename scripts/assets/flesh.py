"""Bodies of flesh for the animals (hare.py, owl.py): bones with rounded masses on them, blended
into one skin, and that skin carried from pose to pose. Runs inside Blender (numpy, openvdb).

A body is a list of masses, each fixed to a bone. In one relaxed pose their smooth union is
meshed; every other pose moves the same vertices with the bones, evens out the folds
(delta mush) and lays the skin back on the union as it is in THAT pose, so a bent knee is
shaped like a bent knee and not like a kinked hose. The poses leave as morph targets.

Axes are the scene's: x to the animal's left, y up, z the way it faces. Metres.
"""
import json
import math
import struct

import bpy
import numpy as np
import openvdb

V = lambda *a: np.array(a, float)
unit = lambda v: v / max(1e-9, float(np.linalg.norm(v)))


def turn(axis, angle):
    """rotation matrix about an axis (columns: the turned base vectors)"""
    x, y, z = unit(np.asarray(axis, float))
    c, s, C = math.cos(angle), math.sin(angle), 1 - math.cos(angle)
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s],
                     [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
                     [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


class Bone:
    """from a to b; columns of R: x sideways, y the bone's upper side, z along it"""
    def __init__(self, a, b, side=(1, 0, 0)):
        self.a, self.b = np.asarray(a, float), np.asarray(b, float)
        self.len = float(np.linalg.norm(self.b - self.a))
        z = unit(self.b - self.a)
        side = np.asarray(side, float)
        x = unit(side - z * side.dot(z))
        self.R = np.stack([x, np.cross(z, x), z], 1)

    def at(self, x=0., y=0., k=0.):
        """a point by its offsets sideways and up (m) and the share of the length"""
        return self.a + self.R @ V(x, y, k * self.len)

    def local(self, p):
        return (p - self.a) @ self.R


def two_bones(a, c, l1, l2, bend):
    """the middle joint between a and c, on the side of `bend`; c is pulled in if out of reach"""
    d = c - a
    r = min(float(np.linalg.norm(d)), (l1 + l2) * .999)
    c = a + unit(d) * r
    k = (l1 * l1 - l2 * l2 + r * r) / (2 * r)
    h = math.sqrt(max(0., l1 * l1 - k * k))
    n = np.asarray(bend, float)
    n = unit(n - unit(d) * n.dot(unit(d)))
    return a + unit(d) * k + n * h, c


# ── masses: signed distances in a bone's own frame ─────────────────
def ball(c, r, rot=None):
    """ellipsoid; c = (sideways m, up m, share of the bone), r = half sizes, rot = local matrix"""
    r = np.asarray(r, float)

    def d(q, bone):
        q = q - V(c[0], c[1], c[2] * bone.len)
        if rot is not None:
            q = q @ rot
        k0 = np.linalg.norm(q / r, axis=1)
        k1 = np.linalg.norm(q / (r * r), axis=1)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
    return d


def limb(ra, rb, flat=1., k0=0., k1=1.):
    """tapered rod along the bone, `flat` < 1 narrows it sideways"""
    def d(q, bone):
        q = q / V(flat, 1, 1)
        a, b = k0 * bone.len, k1 * bone.len
        ln = b - a
        rr = ra - rb
        a2 = ln * ln - rr * rr
        z = q[:, 2] - a
        y = z - ln
        x2 = (q[:, 0] ** 2 + q[:, 1] ** 2) * ln * ln
        y2, z2 = y * y * ln * ln, z * z * ln * ln
        k = np.sign(rr) * rr * rr * x2
        out = (np.sqrt(np.maximum((q[:, 0] ** 2 + q[:, 1] ** 2) * a2, 0)) + z * rr) / ln - ra
        c1 = np.sign(y) * a2 * y2 > k
        c2 = np.sign(z) * a2 * z2 < k
        out = np.where(c2, np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2 + z * z) - ra, out)
        out = np.where(c1, np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2 + y * y) - rb, out)
        return out * min(1., flat)
    return d


class Mass:
    def __init__(self, bone, shape, soft=.02, cut=False):
        self.bone, self.shape, self.soft, self.cut = bone, shape, soft, cut


def distance(p, bones, masses):
    d = None
    for m in masses:
        b = bones[m.bone]
        e = m.shape(b.local(p), b)
        if d is None:
            d = e
            continue
        if m.cut:                       # carved out of what is there so far
            e = -e
            h = np.maximum(m.soft - np.abs(d - e), 0) / m.soft
            d = np.maximum(d, e) + h * h * m.soft * .25
        else:
            h = np.maximum(m.soft - np.abs(d - e), 0) / m.soft
            d = np.minimum(d, e) - h * h * m.soft * .25
    return d


def skin(bones, masses, lo, hi, voxel, tris):
    """the union as a triangle mesh of about `tris` triangles: vertices, faces"""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    n = np.ceil((hi - lo) / voxel).astype(int)
    axes = [lo[i] + np.arange(n[i]) * voxel for i in range(3)]
    field = np.empty(n, np.float32)
    for i, x in enumerate(axes[0]):
        yy, zz = np.meshgrid(axes[1], axes[2], indexing='ij')
        field[i] = distance(np.stack([np.full(yy.size, x), yy.ravel(), zz.ravel()], 1), bones, masses).reshape(yy.shape)
    grid = openvdb.FloatGrid(1.)
    grid.copyFromArray(np.clip(field, -4 * voxel, 4 * voxel))
    pts, quads = grid.convertToQuads(0.)
    me = bpy.data.meshes.new('skin')
    me.from_pydata((pts * voxel + lo).tolist(), [], quads[:, ::-1].tolist())
    o = bpy.data.objects.new('skin', me)
    bpy.context.collection.objects.link(o)
    s = o.modifiers.new('smooth', 'SMOOTH'); s.iterations = 2; s.factor = .5
    t = o.modifiers.new('tri', 'TRIANGULATE')
    t.quad_method = 'SHORTEST_DIAGONAL'
    m = o.modifiers.new('fewer', 'DECIMATE'); m.ratio = min(1., tris / (len(quads) * 2))
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    v = np.empty(len(ev.vertices) * 3); ev.vertices.foreach_get('co', v)
    ev.calc_loop_triangles()
    f = np.empty(len(ev.loop_triangles) * 3, int); ev.loop_triangles.foreach_get('vertices', f)
    bpy.data.objects.remove(o)
    v, f = v.reshape(-1, 3), f.reshape(-1, 3)
    # outward, whichever way the volume's mesher wound them
    vol = np.einsum('ij,ij->i', v[f[:, 0]], np.cross(v[f[:, 1]], v[f[:, 2]])).sum()
    return v, f if vol > 0 else f[:, ::-1]


def normals(v, f):
    n = np.zeros_like(v)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


class Carrier:
    """takes the skin of the relaxed pose to any other"""
    def __init__(self, v, f, bones, masses, blend=.012):
        self.v, self.f, self.rest, self.masses = v, f, bones, masses
        self.names = list(bones)
        d = np.full((len(v), len(self.names)), 1.)
        for m in masses:
            if m.cut:
                continue
            i = self.names.index(m.bone)
            d[:, i] = np.minimum(d[:, i], m.shape(bones[m.bone].local(v), bones[m.bone]))
        w = np.exp(-(d - d.min(1, keepdims=True)) / blend)
        e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
        self.e = np.unique(np.sort(e, 1), axis=0)
        self.deg = np.bincount(self.e.ravel(), minlength=len(v)).astype(float)[:, None]
        for _ in range(4):
            w = self.even(w, .5)
        w[w < .01] = 0
        self.w = w / w.sum(1, keepdims=True)
        self.delta = np.einsum('nji,nj->ni', self.frames(self.soft(v)), v - self.soft(v))

    def even(self, x, k):
        s = np.zeros_like(x)
        np.add.at(s, self.e[:, 0], x[self.e[:, 1]])
        np.add.at(s, self.e[:, 1], x[self.e[:, 0]])
        return x + (s / self.deg - x) * k

    def soft(self, v):
        for _ in range(10):
            v = self.even(v, .5)
        return v

    def frames(self, v):
        n = normals(v, self.f)
        first = np.zeros(len(v), int)
        first[self.e[:, 1]] = self.e[:, 0]
        first[self.e[:, 0]] = self.e[:, 1]
        t = v[first] - v
        t -= n * np.einsum('ij,ij->i', t, n)[:, None]
        t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-12)
        return np.stack([t, np.cross(n, t), n], 2)

    def to(self, bones, lay=.6, reach=.012):
        out = np.zeros_like(self.v)
        for i, name in enumerate(self.names):
            w = self.w[:, i:i + 1]
            if not w.any():
                continue
            a, b = self.rest[name], bones[name]
            out += w * (b.a + (a.local(self.v) * V(1, 1, b.len / a.len)) @ b.R.T)
        s = self.soft(out)
        out = s + np.einsum('nij,nj->ni', self.frames(s), self.delta)
        for _ in range(3):              # back onto the flesh as it lies in this pose
            d = distance(out, bones, self.masses)
            out = out - normals(out, self.f) * np.clip(d, -reach, reach)[:, None] * lay
        return out


def write_glb(path, meshes):
    """the scene's own axes and normals, straight to the file: Blender's exporter recomputes the
    normals of morph targets, and a feather is lit by the body's normal, not by its own.
    meshes: [{name, position, normal, color?, uv?, index, targets?: {name: (position, normal)}}]"""
    blob, views, accessors, nodes, out = bytearray(), [], [], [], []

    def put(a, kind, target=None):
        a = np.ascontiguousarray(a)
        while len(blob) % 4:
            blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, **({'target': target} if target else {})})
        acc = {'bufferView': len(views) - 1, 'componentType': 5125 if a.dtype == np.uint32 else 5126,
               'count': len(a) if a.ndim > 1 else a.size, 'type': kind}
        if kind == 'VEC3':
            acc['min'], acc['max'] = a.min(0).tolist(), a.max(0).tolist()
        accessors.append(acc); blob.extend(a.tobytes())
        return len(accessors) - 1

    f32 = lambda a: np.asarray(a, np.float32)
    for m in meshes:
        attr = {'POSITION': put(f32(m['position']), 'VEC3', 34962), 'NORMAL': put(f32(m['normal']), 'VEC3', 34962)}
        if 'color' in m:
            attr['COLOR_0'] = put(f32(m['color']), 'VEC3', 34962)
        if 'uv' in m:
            attr['TEXCOORD_0'] = put(f32(m['uv']), 'VEC2', 34962)
        prim = {'attributes': attr, 'indices': put(np.asarray(m['index'], np.uint32).ravel(), 'SCALAR', 34963)}
        mesh = {'name': m['name'], 'primitives': [prim]}
        if m.get('targets'):
            prim['targets'] = [{'POSITION': put(f32(p) - f32(m['position']), 'VEC3'), 'NORMAL': put(f32(n) - f32(m['normal']), 'VEC3')}
                               for p, n in m['targets'].values()]
            mesh['extras'] = {'targetNames': list(m['targets'])}
            mesh['weights'] = [0.] * len(m['targets'])
        out.append(mesh); nodes.append({'name': m['name'], 'mesh': len(out) - 1})
    while len(blob) % 4:
        blob.append(0)
    doc = json.dumps({'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes,
                      'meshes': out, 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}).encode()
    doc += b' ' * (-len(doc) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(doc) + len(blob)))
        f.write(struct.pack('<I4s', len(doc), b'JSON') + doc + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))
