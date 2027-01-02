// Builds public/models/{,low/}clock.glb: the cuckoo clock of 1 April (clock.py), loaded on that day only.
//
//   node scripts/assets/clock.mjs      (part of `npm run assets`)

import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP, KHRTextureTransform } from '@gltf-transform/extensions';
import { meshopt, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webp } from './webp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..'), SRC = join(ROOT, 'assets-src/flora');
const BUDGET = { 'clock.glb': 420e3, 'low/clock.glb': 220e3 };                  // bytes

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
for (const [path, budget] of Object.entries(BUDGET)) {
  const low = path.startsWith('low/'), doc = await io.read(join(SRC, 'clock.glb')), root = doc.getRoot();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const grain = doc.createTexture('grain').setMimeType('image/webp').setImage(await webp(join(SRC, 'clock.png'), { scale: low ? .5 : 1, quality: 70 }));
  const wood = doc.createMaterial('Wood').setRoughnessFactor(.8).setMetallicFactor(0).setBaseColorTexture(grain);
  // the grain runs on past the tile, and only 0…1 packs small: scaled down here, back up by the texture's transform
  const uvs = root.listMeshes().flatMap(m => m.listPrimitives()).map(p => p.setMaterial(wood).getAttribute('TEXCOORD_0')), all = uvs.map(a => [a.getMin([]), a.getMax([])]);
  const from = Math.floor(Math.min(...all.flatMap(([min]) => min))), tiles = Math.ceil(Math.max(...all.flatMap(([, max]) => max))) - from;
  for (const a of uvs) a.setArray(a.getArray().map(x => (x - from) / tiles));
  wood.getBaseColorTextureInfo().setExtension('KHR_texture_transform', doc.createExtension(KHRTextureTransform).createTransform().setScale([tiles, tiles]));
  // a parent for each: the packing keeps its own scale on the mesh's node (assets.ts `parts`)
  const [scene] = root.listScenes();
  for (const node of [...scene.listChildren()]) { scene.removeChild(node); scene.addChild(doc.createNode(node.getName().split('|')[0]).addChild(node)); }
  await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: low ? .35 : .8, error: low ? .002 : .0004 }), prune({ keepAttributes: true }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 14, quantizeColor: 12 }));   // smoked oak is 2 % white: 8 bits leave it 5 steps
  const out = join(ROOT, 'public/models', path); await io.write(out, doc);
  const bytes = statSync(out).size, tris = root.listMeshes().flatMap(m => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
  console.log(`${path}: ${tris} tris, ${(bytes / 1024).toFixed(0)} KB (grain ${(grain.getImage().length / 1024).toFixed(0)})`);
  if (bytes > budget) { console.error(`Budget exceeded: ${bytes} bytes > ${budget}`); process.exitCode = 1; }
}
