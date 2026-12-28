// Builds public/models/{forest,village,props}.glb from the Quaternius kits.
//
//   node scripts/assets/build.mjs      (after bevel.py, if a refined model has to change)
//
// Each kit becomes ONE .glb (shared textures are stored once). Every model is a root
// node named by its key below; the scene clones nodes by name (src/scene/assets.ts).
// Steps: weld → per-material simplification → merge → dedup/prune → textures to
// 1K WebP → meshopt compression. Budgets from CLAUDE.md are checked at the end and
// the build fails if one is exceeded. A manifest with tris and bounds per model is
// written next to this script — use it for placement numbers (hard rules 1–3).

import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup, getBounds, mergeDocuments, meshopt, prune, resample, textureCompress, weld
} from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
// Two variants: the full one, and a low tier for phones and weak GPUs (src/quality.ts):
// half-size textures and no normal maps, ~¼ of the texture memory. Same geometry.
const VARIANTS = [
  { out: join(ROOT, 'public/models'), tex: 1024, normalMaps: true },
  { out: join(ROOT, 'public/models/low'), tex: 512, normalMaps: false }
];

const NATURE = 'assets-src/kits/Stylized Nature MegaKit[Standard]/glTF';
const VILLAGE = 'assets-src/kits/Medieval Village MegaKit[Standard]/Medieval Village MegaKit[Standard]/glTF';
const PROPS = 'assets-src/kits/Fantasy Props MegaKit[Standard]/Exports/glTF';
// timber and furniture with their edges rounded in Blender (bevel.py): geometry only, the
// materials come from the kit's own file
const REFINED = join(ROOT, 'assets-src/refined');

/* key: { src, tris: {material: target triangles}, budget,
   trunkOnly? (a material whose largest connected piece alone is kept) } */
const KITS = {
  forest: {
    dir: NATURE,
    dropNormalMaps: true,          // night + fog: normal maps are invisible at forest distance
    items: {
      pine_a: { src: 'Pine_5', budget: 1650 },    // whole: cut to 140, the trunks by the path showed their corners
      // Pine_2's bark is the trunk plus 14 bare branch pieces under the lowest needles
      // (y 0.9–2.3): cut to budget they turned into long crooked sticks poking out at eye
      // level (review) — only the trunk is kept
      pine_b: { src: 'Pine_2', trunkOnly: 'Bark_NormalTree', tris: { Bark_NormalTree: 420, Leaves_Pine: 760 }, budget: 1200 },
      // broadleaf trees for the seasons that colour them (src/theme/themes.ts: autumn): the
      // bark is mostly inside the crown and is cut hard; the leaves are cards and stay whole
      // (cut, they fused into stretched sheets, like the bushes did)
      oak_a: { src: 'CommonTree_3', tris: { Bark_NormalTree: 520 }, budget: 2350 },
      oak_b: { src: 'CommonTree_5', tris: { Bark_NormalTree: 520 }, budget: 1850 },
      snag: { src: 'DeadTree_3', tris: { Bark_DeadTree: 1180 }, budget: 1200 },
      // (the stones are made in the scene: src/scene/rocks.ts)
      grass: { src: 'Grass_Common_Short', budget: 160 },
      // undergrowth along the walk and around the tavern (src/scene/undergrowth.ts)
      // bushes are hundreds of leaf cards: simplified (900 → 247) the cards fused into flat,
      // stretched sheets that read as grey film — kept whole, a few dozen copies
      bush: { src: 'Bush_Common', budget: 900 },
      fern: { src: 'Fern_1', budget: 290 },
      tallgrass: { src: 'Grass_Wispy_Tall', tris: { Grass: 300 }, budget: 320 },
      mushroom: { src: 'Mushroom_Common', tris: { Mushrooms: 240 }, budget: 260 },
      // flowering bushes in the undergrowth and the tavern's window boxes (tavern.ts)
      flowers: { src: 'Bush_Common_Flowers', budget: 1368 }
    }
  },
  village: {
    dir: VILLAGE,
    items: Object.fromEntries([
      'Wall_UnevenBrick_Straight', 'Wall_UnevenBrick_Window_Wide_Flat',
      'Wall_Plaster_Straight', 'Wall_Plaster_Window_Wide_Flat', 'Wall_Plaster_Window_Wide_Round',
      'Wall_Plaster_WoodGrid', 'Corner_Exterior_Wood', 'Wall_BottomCover', 'Door_8_Flat',
      'Window_Wide_Flat1', 'Window_Wide_Round1',
      'Roof_RoundTiles_6x14', 'Roof_Front_Brick6',
      'Prop_Chimney', 'Floor_WoodDark', 'HoleCover_Straight',
      // the exterior (src/scene/tavern.ts): jetty brackets, shutters, vines; the side wing
      'Roof_Support2', 'WindowShutters_Wide_Round_Open', 'Prop_Vine1', 'Prop_Vine2',
      'Wall_UnevenBrick_Door_Round', 'DoorFrame_Round_Brick', 'Door_4_Round',
      'Wall_UnevenBrick_Window_Thin_Round', 'Window_Thin_Round1', 'Roof_RoundTiles_4x4', 'Roof_Front_Brick4',
      'Prop_Chimney2', 'Prop_Wagon'
    ].map(n => [n, { src: n }]))
  },
  props: {
    dir: PROPS,
    items: Object.fromEntries([
      'Table_Large', 'Bench', 'Stool', 'Chair_1', 'Barrel', 'Barrel_Holder', 'Cabinet',
      'Shelf_Small_Bottles', 'Shelf_Simple', 'Mug', 'Candle_1', 'CandleStick', 'Chandelier',
      'Lantern_Wall', 'Bottle_1', 'Crate_Wooden', 'Table_Plate', 'Peg_Rack', 'Cauldron'
    ].map(n => [n, { src: n }]).concat([
      // autumn's harvest in the yard and by the bar (src/scene/seasonal.ts). The fruit is
      // the vertex-coloured part, 1.7–4.3k tris of round apples and carrots seen from
      // metres away: cut to a few hundred (the whole set was +160 KB for every visitor)
      ['Barrel_Apples', { src: 'Barrel_Apples', tris: { MI_Trim_Props_Vertex: 500 }, budget: 1350 }],
      ['FarmCrate_Apple', { src: 'FarmCrate_Apple', tris: { MI_Trim_Props_Vertex: 700 }, budget: 1700 }],
      ['FarmCrate_Carrot', { src: 'FarmCrate_Carrot', tris: { MI_Trim_Props_Vertex: 700 }, budget: 1700 }]
    ]))
  }
};

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

const triCount = prim => {
  const i = prim.getIndices();
  return (i ? i.getCount() : prim.getAttribute('POSITION').getCount()) / 3;
};
function nodeTris(node) {
  let n = 0;
  node.traverse(c => { const m = c.getMesh(); if (m) for (const p of m.listPrimitives()) n += triCount(p); });
  return n;
}

// Leaves are hundreds of separate alpha cards and bark has thin branches: plain edge
// collapse cannot remove islands, so it stalls far above the budget. Step up:
// collapse + prune small islands, then vertex clustering (sloppy) as the last resort.
function simplifyTo(prim, target) {
  const pos = prim.getAttribute('POSITION').getArray();
  const src = new Uint32Array(prim.getIndices().getArray());
  const want = target * 3;
  let [out] = MeshoptSimplifier.simplify(src, pos, 3, want, .08, ['Prune']);
  if (out.length > want) [out] = MeshoptSimplifier.simplifySloppy(src, pos, 3, null, want, 1);
  prim.getIndices().setArray(pos.length / 3 > 65535 ? out : new Uint16Array(out));
}

// Keeps only the largest connected piece of a primitive (vertices joined by triangles or
// by sharing a position — UV seams split welded vertices).
function keepLargestPiece(prim) {
  const pos = prim.getAttribute('POSITION'), idx = prim.getIndices().getArray(), n = pos.getCount();
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const join = (a, b) => { parent[find(a)] = find(b); };
  const at = new Map();
  for (let i = 0; i < n; i++) {
    const k = pos.getElement(i, []).map(x => x.toFixed(4)).join();
    if (at.has(k)) join(i, at.get(k)); else at.set(k, i);
  }
  for (let t = 0; t < idx.length; t += 3) { join(idx[t + 1], idx[t]); join(idx[t + 2], idx[t]); }
  const size = new Map();
  for (let t = 0; t < idx.length; t += 3) size.set(find(idx[t]), (size.get(find(idx[t])) ?? 0) + 1);
  const main = [...size].sort((a, b) => b[1] - a[1])[0][0];
  const out = [];
  for (let t = 0; t < idx.length; t += 3) if (find(idx[t]) === main) out.push(idx[t], idx[t + 1], idx[t + 2]);
  prim.getIndices().setArray(n > 65535 ? new Uint32Array(out) : new Uint16Array(out));
}

// Everything is placed by the kit's bounds (hard rules 1–3): a refined model must fill the same box.
const BOX_TOLERANCE = .02;   // m: a rounded corner may draw in by about its bevel's width
const sceneBounds = doc => getBounds(doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]);
function sameBox(src, a, b) {
  const off = Math.max(...[0, 1, 2].flatMap(k => [Math.abs(a.min[k] - b.min[k]), Math.abs(a.max[k] - b.max[k])]));
  if (off > BOX_TOLERANCE) throw new Error(`${src}: refined geometry is ${off.toFixed(3)} m off the kit's bounds`);
}

// The kit's model with its geometry replaced by the refined one, if there is one.
async function readModel(dir, src) {
  const kit = await io.read(join(ROOT, dir, `${src}.gltf`)), file = join(REFINED, `${src}.glb`);
  if (!existsSync(file)) return kit;
  const doc = await io.read(file);
  sameBox(src, sceneBounds(kit), sceneBounds(doc));
  const own = new Set(doc.getRoot().listMaterials());
  const bare = [doc.getRoot().listScenes()[0], ...doc.getRoot().listNodes()];
  mergeDocuments(doc, kit);
  const byName = new Map(doc.getRoot().listMaterials().filter(m => !own.has(m)).map(m => [m.getName(), m]));
  for (const node of bare.slice(1)) for (const prim of node.getMesh?.()?.listPrimitives() ?? []) {
    const name = prim.getMaterial()?.getName(), m = byName.get(name);
    if (!m) throw new Error(`${src}: the refined model's material ${name} is not in the kit`);
    prim.setMaterial(m);
  }
  for (const s of doc.getRoot().listScenes()) if (s !== bare[0]) s.dispose();
  for (const n of doc.getRoot().listNodes()) if (!bare.includes(n)) n.dispose();
  doc.getRoot().setDefaultScene(bare[0]);
  await doc.transform(prune());
  return doc;
}

async function loadItem(dir, key, item) {
  const doc = await readModel(dir, item.src);
  await doc.transform(weld());
  if (item.trunkOnly) for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) if (prim.getMaterial()?.getName() === item.trunkOnly) keepLargestPiece(prim);
  if (item.tris) {
    await MeshoptSimplifier.ready;
    for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
      const target = item.tris[prim.getMaterial()?.getName()];
      const have = triCount(prim);
      if (!target || have <= target) continue;
      // error bound is generous on purpose: the target count is what matters
      simplifyTo(prim, target);
    }
  }
  // wrap everything under one node named by the key
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  const wrap = doc.createNode(key);
  for (const child of scene.listChildren()) { scene.removeChild(child); wrap.addChild(child); }
  scene.addChild(wrap);
  return doc;
}

async function buildKit(name, kit, v) {
  const target = new Document();
  target.createBuffer();
  const main = target.createScene(name);
  target.getRoot().setDefaultScene(main);
  for (const [key, item] of Object.entries(kit.items)) {
    const src = await loadItem(kit.dir, key, item);
    mergeDocuments(target, src);
  }
  // collect every merged scene's roots into the main scene
  for (const s of target.getRoot().listScenes()) {
    if (s === main) continue;
    for (const n of s.listChildren()) { s.removeChild(n); main.addChild(n); }
    s.dispose();
  }
  // one buffer
  const [buffer, ...rest] = target.getRoot().listBuffers();
  for (const b of rest) {
    for (const a of target.getRoot().listAccessors()) if (a.getBuffer() === b) a.setBuffer(buffer);
    b.dispose();
  }
  if (kit.dropNormalMaps || !v.normalMaps) {
    for (const m of target.getRoot().listMaterials()) m.setNormalTexture(null);
  }
  await target.transform(
    dedup(),
    prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [v.tex, v.tex], quality: 85 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' })
  );

  // budgets and manifest
  const manifest = {}, errors = [];
  for (const node of main.listChildren()) {
    const key = node.getName(), item = kit.items[key];
    const b = getBounds(node), tris = nodeTris(node);
    manifest[key] = {
      src: item.src, tris,
      min: b.min.map(v => +v.toFixed(3)), max: b.max.map(v => +v.toFixed(3))
    };
    if (item.budget && tris > item.budget) errors.push(`${name}/${key}: ${tris} tris > ${item.budget}`);
  }
  for (const t of target.getRoot().listTextures()) {
    const s = t.getSize();
    if (s && Math.max(...s) > v.tex) errors.push(`${name}: texture ${t.getName()} ${s.join('x')} > ${v.tex}`);
  }
  mkdirSync(v.out, { recursive: true });
  await io.write(join(v.out, `${name}.glb`), target);
  return { manifest, errors };
}

const all = {}, failures = [];
for (const [name, kit] of Object.entries(KITS)) for (const v of VARIANTS) {
  const { manifest, errors } = await buildKit(name, kit, v);
  failures.push(...errors);
  if (v !== VARIANTS[0]) continue;
  all[name] = manifest;
  const tris = Object.values(manifest).reduce((s, m) => s + m.tris, 0);
  console.log(`${name}.glb: ${Object.keys(manifest).length} models, ${tris} tris`);
  for (const [k, m] of Object.entries(manifest)) console.log(`  ${k.padEnd(34)} ${String(m.tris).padStart(6)}`);
}
// The site narrator: one rigged character from the Ultimate Animated Character Pack
// (assets-src/kits/Character, CC0). Flat colours, no textures, so one file serves both tiers. Only the
// clips the avatar plays are kept (src/site/avatar.ts).
const CHARACTER = { src: 'assets-src/kits/Character/glTF/Viking_Male.gltf', clips: ['Idle'], budget: 7000 };
{
  const doc = await io.read(join(ROOT, CHARACTER.src));
  for (const a of doc.getRoot().listAnimations()) if (!CHARACTER.clips.includes(a.getName())) a.dispose();
  // resample drops keyframes that linear interpolation reproduces anyway
  await doc.transform(resample(), prune(), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  let tris = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += triCount(p);
  if (tris > CHARACTER.budget) failures.push(`narrator: ${tris} tris > ${CHARACTER.budget}`);
  await io.write(join(VARIANTS[0].out, 'narrator.glb'), doc);
  all.narrator = { src: CHARACTER.src, tris, clips: doc.getRoot().listAnimations().map(a => a.getName()) };
  console.log(`narrator.glb: ${CHARACTER.src}, ${tris} tris, clips ${all.narrator.clips.join(', ')}`);
}

writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'manifest.json'), JSON.stringify(all, null, 1) + '\n');
if (failures.length) { console.error('\nBudget exceeded:\n  ' + failures.join('\n  ')); process.exit(1); }
