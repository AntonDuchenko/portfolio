// Builds public/models/animals.glb: the hare and the owl (src/scene/hare.ts, owl.ts), sculpted
// in Blender by hare.py and owl.py.
//
//   node scripts/assets/animals.mjs      (part of `npm run assets`)

import { Document, NodeIO, TextureInfo } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { mergeDocuments, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = join(ROOT, 'assets-src/animals');
const OUT = join(ROOT, 'public/models/animals.glb');
const BUDGET = 930e3;                                 // bytes; the last 50 KB are St Valentine's: two boxing poses, his tufts
const PLUMAGE = 512;                                  // px: she is a hundred tall at her nearest

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const target = new Document();
target.createBuffer();
for (const name of ['hare', 'owl']) {
  const file = join(SRC, `${name}.glb`);
  if (existsSync(file)) mergeDocuments(target, await io.read(file));
}
const [main, ...rest] = target.getRoot().listScenes();
for (const s of rest) { for (const child of s.listChildren()) main.addChild(child); s.dispose(); }
target.getRoot().setDefaultScene(main);
const [buffer, ...spare] = target.getRoot().listBuffers();
for (const a of target.getRoot().listAccessors()) a.setBuffer(buffer);
for (const b of spare) b.dispose();
// the owl's feathers, all cut from one sheet
if (existsSync(join(SRC, 'feathers.png'))) {
  target.createExtension(EXTTextureWebP).setRequired(true);
  const sheet = target.createTexture('feathers').setMimeType('image/webp').setImage(await sharp(join(SRC, 'feathers.png')).resize(PLUMAGE).webp({ quality: 82, alphaQuality: 90, exact: true }).toBuffer());
  const plumage = target.createMaterial('plumage').setBaseColorTexture(sheet);
  // no repeat: scaled down, the white strip along the bottom bled over onto the feathers' tips at the top
  plumage.getBaseColorTextureInfo().setWrapS(TextureInfo.WrapMode.CLAMP_TO_EDGE).setWrapT(TextureInfo.WrapMode.CLAMP_TO_EDGE);
  for (const m of target.getRoot().listMeshes()) if (/^owl_(body|head|wings)$/.test(m.getName())) for (const p of m.listPrimitives()) p.setMaterial(plumage);
}
// 14 bits over half a metre: .04 mm
await target.transform(prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 8, quantizeColor: 12, quantizeTexcoord: 12 }));
await io.write(OUT, target);
const bytes = statSync(OUT).size;
console.log(`animals.glb: ${main.listChildren().map(n => n.getName()).join(', ')}, ${(bytes / 1024).toFixed(0)} KB`);
if (bytes > BUDGET) { console.error(`Budget exceeded: ${bytes} bytes > ${BUDGET}`); process.exit(1); }
