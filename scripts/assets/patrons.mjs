// Builds public/models/patrons.glb: the people in the tavern's hall (src/scene/patrons.ts),
// from the Ultimate Animated Character Pack (Quaternius, CC0).
//
//   node scripts/assets/patrons.mjs      (part of `npm run assets`)
//
// They hardly move, so no clip is shipped: a frame of the pack's own animation is baked into
// each skeleton as its rest pose, and the scene breathes, nods and lifts mugs on top of it.
// Each body becomes one primitive (one draw call) with its colours in the vertices; the pack's
// flat facets are smoothed where the surface is round.

import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeDocuments, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const KIT = join(ROOT, 'assets-src/kits/Character/glTF');
const OUT = join(ROOT, 'public/models/patrons.glb');
const BUDGET = { tris: 4500, bytes: 400e3 };          // per person; the file
const CREASE = Math.cos(55 * Math.PI / 180);          // sharper edges than this stay sharp
const HAIR_TRIS = 1500;                               // the pack's hair is 3–4k triangles

// the pack paints every face black with white eyes; by candlelight they read as shadows
const EYES = [.03, .02, .015], FAIR = [.5, .29, .18], TANNED = [.36, .19, .1], PALE = [.56, .36, .25];
/* key: { src, pose: [clip, 0…1 of its length], colours (linear) by the pack's material name,
   drop? (parts left out) }. `Tunic`: the Vikings' body is part of their `Skin`; what of it
   hangs on the trunk and the legs is dressed. */
const SEATED = ['SitDown', 1], STANDING = ['Idle', .3];
const PEOPLE = {
  keeper: { src: 'Viking_Male', pose: STANDING, colours: { Skin: TANNED, Tunic: [.3, .25, .18], Face: EYES, Hair: [.2, .055, .015], Main: [.16, .075, .035], Light: [.2, .1, .05], Pants: [.05, .03, .02] } },
  wizard: { src: 'Wizard', pose: SEATED, colours: { Skin: PALE, Face: EYES, Hair: [.5, .48, .44], Clothes: [.035, .06, .13], Hat: [.03, .05, .11], Belt: [.08, .04, .02], Gold: [.35, .2, .05] } },
  redhead: { src: 'Viking_Female', pose: SEATED, colours: { Skin: FAIR, Tunic: [.05, .1, .06], Face: EYES, Hair: [.27, .07, .02], Main: [.13, .07, .035], Light: [.35, .27, .17], Pants: [.05, .03, .02] } },
  hunter: { src: 'Casual_Male', pose: SEATED, colours: { Skin: FAIR, Face: EYES, Hair: [.07, .035, .015], Shirt: [.2, .085, .035], Belt: [.05, .025, .012], Pants: [.06, .05, .03] } },
  elder: { src: 'OldClassy_Male', pose: SEATED, drop: ['Hat'], colours: { Skin: TANNED, Face: EYES, Hair: [.42, .4, .37], Shirt: [.34, .29, .2], Detail: [.12, .05, .02], Belt: [.05, .02, .01], Pants: [.09, .07, .045] } }
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

/** the skeleton takes the clip's pose at `at` (0…1); the nearest key is enough */
function bakePose(doc, [clip, at]) {
  const anim = doc.getRoot().listAnimations().find(a => a.getName() === clip);
  if (!anim) throw new Error(`no clip ${clip}`);
  for (const ch of anim.listChannels()) {
    const times = ch.getSampler().getInput(), i = Math.round((times.getCount() - 1) * at);
    const v = ch.getSampler().getOutput().getElement(i, []), node = ch.getTargetNode();
    switch (ch.getTargetPath()) {
      case 'translation': node.setTranslation(v); break;
      case 'rotation': node.setRotation(v); break;
      case 'scale': node.setScale(v); break;
    }
  }
  for (const a of doc.getRoot().listAnimations()) {     // with its parts: left behind, they kept 2 MB of keys
    for (const part of [...a.listChannels(), ...a.listSamplers()]) part.dispose();
    a.dispose();
  }
}

const ATTRIBUTES = ['POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0'];
const add = (a, b) => a.map((v, k) => v + b[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };

/** one part's triangles with smoothed normals and welded vertices: { vertices, index } */
function smoothPart(prim) {
  const [pos, nor, joints, weights] = ATTRIBUTES.map(n => prim.getAttribute(n)), n = pos.getCount();
  const here = new Map();
  for (let i = 0; i < n; i++) {
    const k = pos.getElement(i, []).map(x => x.toFixed(4)).join();
    here.set(k, [...here.get(k) ?? [], i]);
  }
  const vertices = [], welded = new Map(), at = new Array(n);
  for (const [k, list] of here) for (const i of list) {
    const own = nor.getElement(i, []);
    const normal = unit(list.map(j => nor.getElement(j, [])).filter(m => dot(own, m) > CREASE).reduce(add, [0, 0, 0]));
    const id = k + normal.map(x => x.toFixed(2)).join();
    if (!welded.has(id)) { welded.set(id, vertices.length); vertices.push([pos.getElement(i, []), normal, joints.getElement(i, []), weights.getElement(i, [])]); }
    at[i] = welded.get(id);
  }
  return { vertices, index: Uint32Array.from(prim.getIndices().getArray(), i => at[i]) };
}

const DRESSED = /^(Torso|Abdomen|Hips|Body|Shoulder|UpperArm|UpperLeg|LowerLeg)/;
/** the bone a vertex mostly follows */
const mainBone = (bones, [, , joints, weights]) => bones[joints[weights.indexOf(Math.max(...weights))]].getName();

/** every part of the body in one primitive, its colour in the vertices */
function onePiece(doc, { colours, drop = [] }) {
  const bones = doc.getRoot().listSkins()[0].listJoints();
  const mesh = doc.getRoot().listMeshes()[0], data = [[], [], [], [], []], index = [];
  for (const prim of mesh.listPrimitives()) {
    const part = prim.getMaterial().getName();
    if (!drop.includes(part)) {
      const colour = colours[part];
      if (!colour) throw new Error(`no colour for ${part}`);
      const { vertices, index: all } = smoothPart(prim);
      const [tris] = part === 'Hair' && all.length > HAIR_TRIS * 3
        ? MeshoptSimplifier.simplify(all, new Float32Array(vertices.flatMap(v => v[0])), 3, HAIR_TRIS * 3, .05) : [all];
      const kept = new Map();                         // the vertices that survived, renumbered
      for (const i of tris) {
        if (!kept.has(i)) {
          kept.set(i, data[0].length / 3);
          const tunic = part === 'Skin' && colours.Tunic && DRESSED.test(mainBone(bones, vertices[i]));
          [...vertices[i], tunic ? colours.Tunic : colour].forEach((v, k) => data[k].push(...v));
        }
        index.push(kept.get(i));
      }
    }
    prim.dispose();
  }
  const buffer = doc.getRoot().listBuffers()[0];
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const body = doc.createPrimitive().setMaterial(doc.createMaterial('patron').setRoughnessFactor(.95).setMetallicFactor(0))
    .setIndices(accessor('SCALAR', new Uint16Array(index)))
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(data[0]))).setAttribute('NORMAL', accessor('VEC3', new Float32Array(data[1])))
    .setAttribute('JOINTS_0', accessor('VEC4', new Uint8Array(data[2]))).setAttribute('WEIGHTS_0', accessor('VEC4', new Float32Array(data[3])))
    .setAttribute('COLOR_0', accessor('VEC3', new Float32Array(data[4])));
  mesh.addPrimitive(body);
  return index.length / 3;
}

await MeshoptSimplifier.ready;
const target = new Document();
target.createBuffer();
const failures = [];
for (const [key, person] of Object.entries(PEOPLE)) {
  const doc = await io.read(join(KIT, `${person.src}.gltf`));
  bakePose(doc, person.pose);
  const tris = onePiece(doc, person);
  if (tris > BUDGET.tris) failures.push(`${key}: ${tris} tris > ${BUDGET.tris}`);
  console.log(`  ${key.padEnd(10)} ${person.src.padEnd(16)} ${tris} tris`);
  const scene = doc.getRoot().listScenes()[0], wrap = doc.createNode(key);
  for (const child of scene.listChildren()) { scene.removeChild(child); wrap.addChild(child); }
  scene.addChild(wrap);
  await doc.transform(prune());
  mergeDocuments(target, doc);
}
const [main, ...rest] = target.getRoot().listScenes();
for (const s of rest) { for (const child of s.listChildren()) main.addChild(child); s.dispose(); }
target.getRoot().setDefaultScene(main);
const [buffer, ...spare] = target.getRoot().listBuffers();
for (const a of target.getRoot().listAccessors()) a.setBuffer(buffer);
for (const b of spare) b.dispose();
// colours in 16 bits: in 8, linear, the dark cloth had two or three steps
await target.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizeColor: 16 }));
await io.write(OUT, target);
const bytes = statSync(OUT).size;
if (bytes > BUDGET.bytes) failures.push(`patrons.glb: ${bytes} bytes > ${BUDGET.bytes}`);
console.log(`patrons.glb: ${Object.keys(PEOPLE).length} people, ${(bytes / 1024).toFixed(0)} KB`);
if (failures.length) { console.error('\nBudget exceeded:\n  ' + failures.join('\n  ')); process.exit(1); }
