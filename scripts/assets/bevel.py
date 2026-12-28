"""Rounds the hard edges of the kits' timber and furniture. The kits model a beam as a bare
box (12 triangles): its edges are knife-sharp and catch no light. Real wood is worn round.

    blender --background --factory-startup --python scripts/assets/bevel.py

Reads the source .gltf of every model listed below and writes geometry only (no textures) to
assets-src/refined/<model>.glb; scripts/assets/build.mjs takes the geometry from there and
the materials from the kit. The results are committed, so building the assets needs no Blender.

Per connected piece: every edge sharper than SHARP gets a rounded bevel of the model's width,
narrower on thin pieces, and the normals are weighted by face area, so the flat faces stay
flat and only the bevel turns. Edges on a wall module's border are left alone: modules stand
edge to edge, and a bevel there would cut a groove at every seam.
"""
import math
import os

import bmesh
import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
KITS = os.path.join(ROOT, 'assets-src/kits')
VILLAGE = os.path.join(KITS, 'Medieval Village MegaKit[Standard]/Medieval Village MegaKit[Standard]/glTF')
PROPS = os.path.join(KITS, 'Fantasy Props MegaKit[Standard]/Exports/glTF')
OUT = os.path.join(ROOT, 'assets-src/refined')

SHARP = math.radians(38)
THIN = .22                 # the bevel is at most this share of a piece's thinnest side
SMALLEST = .0015           # m: a narrower bevel is not worth its triangles
MODULE = 1.0               # wall modules reach x -1..1

# model: (bevel width in m, segments, is a wall module)
MODELS = {
    VILLAGE: {
        'Corner_Exterior_Wood': (.022, 2, False), 'Wall_BottomCover': (.02, 2, True),
        'Roof_Support2': (.016, 2, False), 'Door_8_Flat': (.01, 2, False), 'Door_4_Round': (.01, 1, False),
        'Wall_Plaster_Straight': (.016, 2, True), 'Wall_Plaster_Window_Wide_Flat': (.016, 2, True),
        'Wall_Plaster_Window_Wide_Round': (.016, 2, True), 'Wall_Plaster_WoodGrid': (.014, 1, True),
        'Wall_UnevenBrick_Straight': (.016, 2, True), 'Wall_UnevenBrick_Window_Wide_Flat': (.016, 2, True),
        'Window_Wide_Flat1': (.01, 1, False), 'Window_Wide_Round1': (.01, 1, False),
        'WindowShutters_Wide_Round_Open': (.01, 1, False), 'Roof_Front_Brick6': (.018, 2, False),
        'Prop_Wagon': (.01, 1, False),
    },
    PROPS: {
        'Table_Large': (.012, 2, False), 'Bench': (.012, 2, False), 'Stool': (.01, 2, False),
        'Barrel': (.008, 1, False), 'Cabinet': (.008, 1, False), 'Crate_Wooden': (.009, 1, False),
        'Shelf_Simple': (.008, 1, False), 'Mug': (.004, 1, False),
    },
}


def islands(bm):
    seen = set()
    for v in bm.verts:
        if v in seen:
            continue
        stack, piece = [v], []
        seen.add(v)
        while stack:
            u = stack.pop()
            piece.append(u)
            for e in u.link_edges:
                w = e.other_vert(u)
                if w not in seen:
                    seen.add(w)
                    stack.append(w)
        yield piece


def on_border(e):
    return any(all(abs(v.co.x - s * MODULE) < .003 for v in e.verts) for s in (-1, 1))


def bevel(me, width, segments, module):
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0002)
    for piece in list(islands(bm)):
        size = [max(v.co[k] for v in piece) - min(v.co[k] for v in piece) for k in range(3)]
        offset = min(width, THIN * min(size))
        if offset < SMALLEST:
            continue
        edges = {e for v in piece for e in v.link_edges
                 if len(e.link_faces) == 2 and e.calc_face_angle(0) > SHARP and not (module and on_border(e))}
        if edges:
            bmesh.ops.bevel(bm, geom=list(edges), offset=offset, segments=segments, profile=.5,
                            affect='EDGES', clamp_overlap=True, loop_slide=True, material=-1)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) <= math.radians(50)
    bm.to_mesh(me)
    bm.free()


def refine(folder, name, width, segments, module):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(folder, name + '.gltf'), import_shading='NORMALS')
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    before = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)
    for o in meshes:
        if o.data.has_custom_normals:
            bpy.context.view_layer.objects.active = o
            bpy.ops.mesh.customdata_custom_splitnormals_clear()
        bevel(o.data, width, segments, module)
        mod = o.modifiers.new('weighted', 'WEIGHTED_NORMAL')
        mod.keep_sharp = True
        mod.weight = 90
    after = sum(len(o.data.polygons) for o in meshes)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + '.glb'), export_format='GLB', export_apply=True,
                              export_image_format='NONE', export_vertex_color='ACTIVE', export_animations=False, export_yup=True,
                              export_texcoords=True, export_normals=True, export_materials='EXPORT')
    print(f'REFINED {name}: {before} -> {after} tris')


os.makedirs(OUT, exist_ok=True)
for folder, models in MODELS.items():
    for name, (width, segments, module) in models.items():
        refine(folder, name, width, segments, module)
