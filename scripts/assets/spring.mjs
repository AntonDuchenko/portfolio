// Builds public/models/{,low/}{spring,easter}.glb (spring.py): the cherries in bloom and the daffodils,
// which a visitor loads in spring only, and Easter's eggs, nest, basket and bread, at Easter only.
//
//   node scripts/assets/spring.mjs      (part of `npm run assets`)

import { Logger, NodeIO, TextureInfo } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webp } from './webp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..'), SRC = join(ROOT, 'assets-src/flora');
const SPRING = ['cherry_a', 'cherry_b', 'daffodils'];
/** bytes; the low tier (src/quality.ts): half the textures' size, no normal maps, the lighter cherries */
const BUDGET = { 'spring.glb': 420e3, 'easter.glb': 420e3, 'low/spring.glb': 130e3, 'low/easter.glb': 360e3 };
/** by material name. The sheet's upper half is the blossom, its lower half the eggs' patterns; the
 *  bark is the forest's, and so is the blossom on Easter's tree: the scene puts them on (assets.ts). */
const DRESS = { Leaves_Blossom: { half: 0, cards: true }, Shell: { half: 1 }, Straw: {}, Petals: { twoSided: true }, Bark_NormalTree: {} };

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const failures = [];
for (const low of [false, true]) for (const file of ['spring.glb', 'easter.glb']) {
  const doc = await io.read(join(SRC, 'spring.glb')), root = doc.getRoot(), [scene] = root.listScenes(), names = scene.listChildren().map(n => n.getName().split('|')[0]);
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const own = { 'spring.glb': 'Leaves_Blossom', 'easter.glb': 'Shell' }[file], materials = {}, models = {};
  const texture = async (name, half, scale, quality, alpha) => doc.createTexture(name).setMimeType('image/webp').setImage(await webp(join(SRC, `${name}.png`), { scale, quality, alpha, half }));
  for (const [name, { half, cards, twoSided }] of Object.entries(DRESS)) {
    const m = materials[name] = doc.createMaterial(name).setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(!!cards || !!twoSided);
    if (name !== own) continue;
    m.setBaseColorTexture(await texture('spring', half, low ? .5 : 1, 82, cards));
    m.getBaseColorTextureInfo().setWrapS(TextureInfo.WrapMode.CLAMP_TO_EDGE).setWrapT(TextureInfo.WrapMode.CLAMP_TO_EDGE);
    if (cards) {
      m.setAlphaMode('MASK').setAlphaCutoff(.5);
      if (!low) m.setNormalTexture(await texture('spring_n', half, .5, 82));
    }
  }
  for (const node of [...scene.listChildren()]) {
    const [full, material] = node.getName().split('|'), light = full.endsWith('_low'), model = full.replace('_low', '');
    const otherTier = low ? !light && names.includes(`${model}_low`) : light;
    if (otherTier || SPRING.includes(model) !== (file === 'spring.glb')) { node.dispose(); continue; }
    const { half } = DRESS[material];
    for (const p of node.getMesh().listPrimitives()) {
      p.setMaterial(materials[material]);
      const uv = p.getAttribute('TEXCOORD_0');
      if (half !== undefined) uv.setArray(uv.getArray().map((x, i) => i % 2 ? x * 2 - half : x));
      else if (material !== 'Bark_NormalTree') p.setAttribute('TEXCOORD_0', null);
    }
    if (!models[model]) { models[model] = doc.createNode(model); scene.addChild(models[model]); }
    scene.removeChild(node); models[model].addChild(node);
  }
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));   // the bark's coordinates run past 1 on purpose
  await doc.transform(prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12, quantizeColor: 8 }));
  const path = low ? `low/${file}` : file, out = join(ROOT, 'public/models', path);
  await io.write(out, doc);
  const bytes = statSync(out).size;
  console.log(`${path}: ${Object.keys(models).length} models, ${(bytes / 1024).toFixed(0)} KB (${root.listTextures().map(t => `${t.getName()} ${(t.getImage().length / 1024).toFixed(0)}`).join(', ')})`);
  if (bytes > BUDGET[path]) failures.push(`${path}: ${bytes} bytes > ${BUDGET[path]}`);
}
if (failures.length) { console.error('\nBudget exceeded:\n  ' + failures.join('\n  ')); process.exit(1); }
