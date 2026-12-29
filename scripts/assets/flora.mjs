// Builds public/models/{,low/}forest.glb: the plants (flora.py) dressed with the sheets they are
// cut from (flora_sheet.py), the stones (stones.py) and the two tiles the ground is painted with (terrain.ts).
//
//   node scripts/assets/flora.mjs      (part of `npm run assets`, after build.mjs)

import { Logger, NodeIO, TextureInfo } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { getBounds, mergeDocuments, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '../..'), SRC = join(ROOT, 'assets-src/flora');
// the low tier (src/quality.ts): half the textures' size, no normal maps, the plants' lighter models
// (`<plant>_low`) in place of the full ones, under the same names
const VARIANTS = [
  { out: 'public/models/forest.glb', scale: 1, normals: true, low: false, budget: 3.3e6 },
  { out: 'public/models/low/forest.glb', scale: .5, normals: false, low: true, budget: 1.3e6 }
];
/** triangles: what stands around the visitor by the dozen */
const BUDGET = { pine_a: 7500, pine_b: 7500, pine_a_low: 2800, pine_b_low: 2500, snag: 1800, pine_yard: 7500, oak_a: 5800, oak_b: 5000, oak_a_low: 1700, oak_b_low: 1500, bush: 24500, bush_low: 2900, fern: 3300, fern_low: 330, grass: 160, tallgrass: 540, mushroom: 900, rock: 640, edge_rock: 560, edge_slab: 560, pebble: 90 };
/** by material name (forest.ts tints them for the night): the sheet, or the vertices' colours alone */
const DRESS = {
  Bark_NormalTree: { map: 'bark' }, Bark_DeadTree: { map: 'bark', colour: [1.5, 1.6, 1.75] },
  Leaves_Pine: { map: 'sheet', normal: true }, Leaves_NormalTree: { map: 'sheet', normal: true }, Leaves_TwistedTree: { map: 'sheet', normal: true }, Leaves: { map: 'sheet', normal: true }, Flowers: { map: 'sheet', normal: true },
  Grass: { twoSided: true }, Mushrooms: {}, stone: { map: 'stone', normal: true }
};

/** Colour and alpha are scaled apart: together sharp multiplies one by the other, and the colour
 *  under the cut-out parts, which the edges are mipmapped with, is lost. */
async function webp(name, scale, quality) {
  const { data, info } = await sharp(join(SRC, `${name}.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = Math.round(info.width * scale), n = info.width * info.height;
  const plane = async at => {                          // three equal channels: a lone one comes back as any number of them
    const one = Buffer.alloc(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) one[i * 3 + k] = data[i * 4 + at(k)];
    const out = await sharp(one, { raw: { width: info.width, height: info.height, channels: 3 } }).resize(px).raw().toBuffer({ resolveWithObject: true });
    if (out.info.channels !== 3) throw new Error(`${name}: ${out.info.channels} channels after the resize`);
    return out.data;
  };
  const rgb = await plane(k => k), alpha = name === 'sheet' ? await plane(() => 3) : null, channels = alpha ? 4 : 3;
  const out = Buffer.alloc(px * px * channels);
  for (let i = 0; i < px * px; i++) for (let k = 0; k < channels; k++) out[i * channels + k] = k < 3 ? rgb[i * 3 + k] : alpha[i * 3];
  return sharp(out, { raw: { width: px, height: px, channels } }).webp({ quality, alphaQuality: 85, exact: true, effort: 6 }).toBuffer();
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const failures = [], manifest = {};
for (const v of VARIANTS) {
  const doc = await io.read(join(SRC, 'flora.glb')), root = doc.getRoot(), [scene] = root.listScenes(), [buffer] = root.listBuffers();
  mergeDocuments(doc, await io.read(join(SRC, 'stones.glb')));
  const [, stones] = root.listScenes(), [, spare] = root.listBuffers();
  for (const n of stones.listChildren()) scene.addChild(n);
  stones.dispose();
  for (const a of root.listAccessors()) a.setBuffer(buffer);
  spare.dispose();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const texture = async (name, quality, share = 1) => doc.createTexture(name).setMimeType('image/webp').setImage(await webp(name, v.scale * share, quality));
  const maps = { sheet: await texture('sheet', 80), bark: await texture('bark', 80), stone: await texture('stone', 78) }, materials = {};
  const relief = v.normals ? { sheet: await texture('sheet_n', 82, .5), stone: await texture('stone_n', 82) } : {};   // the sheet's: twigs, not needles
  for (const [name, { map, normal, colour, twoSided }] of Object.entries(DRESS)) {
    const m = materials[name] = doc.createMaterial(name).setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(map === 'sheet' || !!twoSided);
    if (map) m.setBaseColorTexture(maps[map]);
    if (normal && v.normals) m.setNormalTexture(relief[map]);
    if (colour) m.setBaseColorFactor([...colour.map(c => c / 1.75), 1]);
    if (map === 'sheet') {
      m.setAlphaMode('MASK').setAlphaCutoff(.5);
      m.getBaseColorTextureInfo().setWrapS(TextureInfo.WrapMode.CLAMP_TO_EDGE).setWrapT(TextureInfo.WrapMode.CLAMP_TO_EDGE);
    }
  }
  const plants = {}, names = scene.listChildren().map(n => n.getName().split('|')[0]);
  for (const node of [...scene.listChildren()]) {
    const [model, material] = node.getName().split('|'), light = model.endsWith('_low'), plant = model.replace('_low', '');
    if (v.low ? !light && names.includes(`${plant}_low`) : light) { node.dispose(); continue; }
    if (!DRESS[material]) throw new Error(`flora.glb: no such material: ${node.getName()}`);
    if (!plants[plant]) { plants[plant] = doc.createNode(plant); scene.addChild(plants[plant]); }
    for (const p of node.getMesh().listPrimitives()) p.setMaterial(materials[material]);
    scene.removeChild(node); plants[plant].addChild(node);
  }
  for (const [name, node] of Object.entries(plants)) {
    const plant = v.low && names.includes(`${name}_low`) ? `${name}_low` : name;
    const tris = node.listChildren().reduce((n, c) => n + c.getMesh().listPrimitives()[0].getIndices().getCount() / 3, 0), b = getBounds(node);
    if (tris > (BUDGET[plant] ?? 420)) failures.push(`${plant}: ${tris} tris > ${BUDGET[plant] ?? 420}`);
    manifest[plant] = { tris, min: b.min.map(x => +x.toFixed(3)), max: b.max.map(x => +x.toFixed(3)) };
  }
  // the ground's tiles travel on a triangle each, never drawn
  for (const name of ['floor', 'track']) {
    const m = doc.createMaterial(name).setBaseColorTexture(await texture(name, 78));
    if (v.normals) m.setNormalTexture(await texture(`${name}_n`, 82));
    const at = (type, a) => doc.createAccessor().setType(type).setArray(new Float32Array(a)).setBuffer(buffer);
    const prim = doc.createPrimitive().setMaterial(m).setAttribute('POSITION', at('VEC3', [0, 0, 0, 1, 0, 0, 0, 1, 0])).setAttribute('NORMAL', at('VEC3', [0, 0, 1, 0, 0, 1, 0, 0, 1])).setAttribute('TEXCOORD_0', at('VEC2', [0, 0, 1, 0, 0, 1]));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  }
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));   // the bark's coordinates run past 1 on purpose: it warns of each
  await doc.transform(prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 13, quantizeNormal: 8, quantizeTexcoord: 12, quantizeColor: 8 }));
  await io.write(join(ROOT, v.out), doc);
  const bytes = statSync(join(ROOT, v.out)).size;
  console.log(`${v.out}: ${(bytes / 1024).toFixed(0)} KB (${root.listTextures().map(t => `${t.getName()} ${(t.getImage().length / 1024).toFixed(0)}`).join(', ')})`);
  if (bytes > v.budget) failures.push(`${v.out}: ${bytes} bytes > ${v.budget}`);
}
const file = join(HERE, 'manifest.json');
writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), forest: manifest }, null, 1) + '\n');
if (failures.length) { console.error('\nBudget exceeded:\n  ' + failures.join('\n  ')); process.exit(1); }
