"""Sculpts the stones: field rocks, the boulders by the track, pebbles. Each is a ball split along a
few planes, weathered, cracked and pitted at 160k points; a light one of a few hundred triangles
wears that relief as a picture (colour with its hollows' dark, and normals), baked from it.

    blender --background --factory-startup --python scripts/assets/stones.py

Writes assets-src/flora/stones.glb, stone.png, stone_n.png (committed); flora.mjs packs them.
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from flesh import write_glb                                   # noqa: E402
from flora_sheet import OUT, V, bleed, save, stage, unit      # noqa: E402

PX = 1024
# box: the size the scene lays them by (ground.ts, forest.ts, brook.ts); at: their quarter of the sheet
STONES = {
    'rock': dict(box=((-1.714, -.051, -1.159), (1.335, 1.848, 1.32)), tris=640, cuts=9, seed=11, at=(0, 0)),
    'edge_rock': dict(box=((-.53, -.465, -.415), (.427, .394, .393)), tris=560, cuts=10, seed=24, at=(.5, 0)),
    'edge_slab': dict(box=((-.556, -.592, -.583), (.589, .696, .598)), tris=560, cuts=12, seed=39, at=(0, .5)),
    'pebble': dict(box=((-.22, -.007, -.16), (.263, .088, .195)), tris=90, cuts=6, seed=53, at=(.5, .5))
}


def field(p, fn):
    return np.array([fn(Vector(q)) for q in p])


def sculpt(d, cuts, seed):
    """the stone's radius along each direction, and its colour"""
    rng = np.random.default_rng(seed); n = unit(rng.normal(size=(cuts, 3)) * V(1, .8, 1)); at = rng.uniform(.52, .86, cuts)
    # split faces: the ball's surface or the nearest plane, their edges worn a little round
    c = np.maximum(d @ n.T, .04); k = 24.
    r = -np.log(np.exp(-k) + np.exp(-k * at / c).sum(1)) / k
    p = d * r[:, None] + seed
    big = field(p * 1.6, lambda q: noise.fractal(q, 1, 2, 4)); mid = field(p * 6, lambda q: noise.fractal(q, .9, 2.1, 5))
    fine = field(p * 26, lambda q: noise.fractal(q, .8, 2, 4))
    cell = field(p * 2.1 + big[:, None] * .35, lambda q: noise.voronoi(q)[0][1] - noise.voronoi(q)[0][0])       # 0 on the cracks
    crack = np.clip(1 - cell / .05, 0, 1) ** 1.6 * np.clip(field(p * 1.1 + 7, noise.noise) * 3 + .35, 0, 1)
    beds = np.abs(np.sin((p @ unit(rng.normal(size=3) + V(0, 2, 0))) * 21 + big * 5)) ** 6                        # layers, worn back
    r = r + big * .035 + mid * .022 + fine * .006 - crack * .045 - beds * .008
    grey = .30 + .11 * mid + .10 * fine + .05 * big; tone = np.stack([grey * 1.03, grey, grey * .95], 1)
    rust = np.clip(field(p * 1.9 + 3, lambda q: noise.fractal(q, 1, 2, 3)) - .15, 0, .5)[:, None]; tone = tone * (1 - rust) + tone * V(1.25, .98, .7) * rust
    spots = field(p * 5.5 + 11, lambda q: noise.voronoi(q)[0][0]) + mid * .28; lichen = np.clip((.2 - spots) / .06, 0, 1) * np.clip(field(p * 1.3 + 5, noise.noise) * 4, 0, 1)
    tone = tone * (1 - lichen[:, None]) + V(.47, .5, .4) * (.85 + .4 * fine[:, None]) * lichen[:, None]
    return r, np.clip(tone * (1 - .6 * crack[:, None]), .02, 1)


def plain(name, paint=None, image=None, normal=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    out, d = n.new('ShaderNodeOutputMaterial'), n.new('ShaderNodeBsdfDiffuse'); l.new(d.outputs[0], out.inputs[0])
    if paint:
        c = n.new('ShaderNodeVertexColor'); c.layer_name = paint; l.new(c.outputs[0], d.inputs[0])
    if image:
        t = n.new('ShaderNodeTexImage'); t.image = image; n.active = t
    return m


def only(ob, *also):
    bpy.ops.object.select_all(action='DESELECT')
    for o in (*also, ob):
        o.select_set(True)
    bpy.context.view_layer.objects.active = ob


def stone(name, box, tris, cuts, seed, at, images):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=7, radius=1); high = bpy.context.object; me = high.data
    p = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', p); d = unit(p.reshape(-1, 3))
    r, tone = sculpt(d, cuts, seed); p = d * r[:, None]
    lo, hi = (np.array(b) for b in box); p = (p - p.min(0)) / np.ptp(p, axis=0) * (hi - lo) + lo
    me.vertices.foreach_set('co', p.ravel()); me.update()
    c = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.column_stack([tone, np.ones(len(tone))]).ravel())
    me.shade_smooth(); me.materials.clear(); me.materials.append(plain('high', paint='col'))
    only(high); bpy.ops.object.duplicate(); low = bpy.context.object
    m = low.modifiers.new('less', 'DECIMATE'); m.ratio = tris / len(me.polygons); bpy.ops.object.modifier_apply(modifier='less')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.25, island_margin=.02); bpy.ops.object.mode_set(mode='OBJECT')
    m = low.data; m.shade_smooth(); uv = np.empty(len(m.loops) * 2, np.float32); m.uv_layers.active.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2); uv = (uv - uv.min(0)) / np.ptp(uv, axis=0); uv = uv * .48 + .01 + np.array(at); m.uv_layers.active.data.foreach_set('uv', uv.astype(np.float32).ravel())
    reach = float(np.linalg.norm(hi - lo)) * .035
    for kind, im in images.items():
        m.materials.clear(); m.materials.append(plain('low', image=im)); only(low, high)
        bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=reach, max_ray_distance=reach * 2.5, margin=10, use_clear=False)
    m.calc_loop_triangles(); loops = np.array([t.loops[:] for t in m.loop_triangles]); vi = np.empty(len(m.loops), np.int32); m.loops.foreach_get('vertex_index', vi)
    co, no = np.empty(len(m.vertices) * 3), np.empty(len(m.vertices) * 3); m.vertices.foreach_get('co', co); m.vertices.foreach_get('normal', no)
    key, first, inverse = np.unique(np.column_stack([vi, np.round(uv * 8192)]).astype(int), axis=0, return_index=True, return_inverse=True)
    v = vi[first]; high.hide_render = low.hide_render = True
    print(f'{name}: {len(loops)} tris, {len(v)} vertices')
    return {'name': f'{name}|stone', 'position': co.reshape(-1, 3)[v], 'normal': no.reshape(-1, 3)[v], 'uv': np.column_stack([uv[first, 0], 1 - uv[first, 1]]), 'index': inverse.ravel()[loops]}


if __name__ == '__main__':
    sc = stage(4, PX); sc.cycles.samples = 48; sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = True
    images = {'COMBINED': bpy.data.images.new('stone', PX, PX), 'NORMAL': bpy.data.images.new('stone_n', PX, PX, is_data=True)}
    images['COMBINED'].generated_color = (.2, .2, .2, 0); images['NORMAL'].generated_color = (.5, .5, 1, 1)
    write_glb(os.path.join(OUT, 'stones.glb'), [stone(name, **s, images=images) for name, s in STONES.items()])
    for im in images.values():
        a = np.empty(PX * PX * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(PX, PX, 4)
        if im.name == 'stone':                                # the colour runs on past the seams
            a = bleed(a)
        a[..., 3] = 1; save(os.path.join(OUT, f'{im.name}.png'), a)
