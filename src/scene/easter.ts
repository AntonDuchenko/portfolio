import { type BufferGeometry, type Group, type Material, Mesh, type MeshStandardMaterial, Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { D, FLOOR_Y, GATE_Z } from '../config';
import { look } from '../theme/themes';
import { has, parts } from './assets';
import { BROOK, deckY } from './brookShape';
import { hash } from './evergreen';
import type { Clump } from './flowers';
import { BLOSSOM_EDGE, foliage } from './foliage';
import { hareSpot } from './hare';
import { COUPLE_D } from './patrons';
import { castsNone } from './shadowMaps';
import { addShadow } from './shadows';
import { scene } from './stage';
import { prop } from './tavern';
import { groundLit, pathX, surfaceY } from './terrain';

/* Easter (the theme's `eggs`): the hare was here before the visitor. It sits on a nest of painted
   eggs, then it bolts and the nest stays (the Easter hare that lays them is
   first described, as far as is known, in 1682); more
   of them lie in the grass along the track, one has rolled to the bridge's rail; a young cherry in the
   yard is hung with them, a basket stands by the door; in the hall two guests tap eggs over the
   Easter bread (patrons.ts). Models: scripts/assets/spring.py.

   Everything outside is a mesh per material: shells, straw and threads, the tree's bark and its
   blossom. No draw from the layout's random stream. */

const DESIGNS = 7;                                   // lying (spring.py, one_egg)

/** Where the eggs lie along the walk, on alternating sides, now and then two together. Settled before
 *  anything else is laid. `clear`: false where none may lie */
export function eggSpots(startZ: number, clear: (x: number, z: number) => boolean): Clump[] {
  if (!look.eggs) return [];
  const out: Clump[] = [];
  for (let z = startZ - 4.5, i = 0; z > GATE_Z + 5; z -= 4.5 + 3.5 * hash(i * 7 + 1201), i++) {
    const x = pathX(z) + (i % 2 ? 1 : -1) * (1.2 + .4 * hash(i * 7 + 1202));
    out.push({ x, z, k: i * 3 });
    if (hash(i * 7 + 1203) < .4) out.push({ x: x + .16, z: z - .14, k: i * 3 + 1 });
  }
  return out.filter(s => clear(s.x, s.z));
}

/** models laid down and merged, a mesh per material */
function laidOut() {
  const by = new Map<Material, BufferGeometry[]>(), o = new Object3D();
  return {
    put(name: string, x: number, y: number, z: number, turn = 0, size = 1) {
      o.position.set(x, y, z); o.rotation.set(0, turn, 0); o.scale.setScalar(size); o.updateMatrix();
      for (const { geometry, material } of parts('easter', name)) by.set(material, [...by.get(material) ?? [], geometry.applyMatrix4(o.matrix)]);
    },
    meshes: () => [...by].map(([material, gs]) => new Mesh(mergeGeometries(gs), material))
  };
}

const EGG = 1.12;                                    // × 13 cm: a hen's own size is lost from the path

export function buildEaster(startZ: number, inside: Group, eggs: readonly Clump[]): void {
  if (!look.eggs || !has('easter')) return;
  const out = laidOut();

  const nest = hareSpot(startZ);
  out.put('nest', nest.x, surfaceY(nest.x, nest.z), nest.z);
  for (const { x, z, k } of eggs) {
    out.put(`egg_${k % DESIGNS}`, x, surfaceY(x, z), z, hash(k + 1300) * 6.28, EGG);
    addShadow({ x, z, rx: .09, k: .6 });
  }
  const s = 1.5, rail = .84;                         // along the bridge, out from its middle
  out.put('egg_0', rail, deckY(s) + .062, BROOK.z + s, 1.2, EGG);
  addShadow({ x: rail, z: BROOK.z + s, rx: .09, k: .5, y: deckY(s) + .06 });

  const basket = { x: 1.55, z: GATE_Z + 1.15 };
  out.put('basket', basket.x, surfaceY(basket.x, basket.z), basket.z, .5);
  addShadow({ ...basket, rx: .28, k: .6 });

  if (look.yardTree) {
    const [x, dz] = look.yardTree, z = GATE_Z + dz;
    out.put('egg_tree', x, surfaceY(x, z), z);
    addShadow({ x, z, rx: .9, k: .4 });
  }

  for (const mesh of out.meshes()) { dress(mesh); scene.add(castsNone(mesh)); }
  table(inside);
}

/** by lantern light: shells have a dull shine, straw none */
function dress(mesh: Mesh) {
  const m = mesh.material as MeshStandardMaterial;   // GLTFLoader makes no other kind
  if (m.name === 'Leaves_Blossom') { mesh.material = foliage(m, 'diffuseColor.rgb *= .8;', .8, [9, { reach: .08 }], BLOSSOM_EDGE); return; }   // its wood is the forest's, and sways as little
  if (m.name.startsWith('Bark_')) return;
  m.roughness = m.name === 'Shell' ? .42 : .95;
  groundLit(m);
}

/** on the far end of their table, beyond the hall's own plates and mugs: a plate of eggs before her,
 *  the tall Easter loaf before him, clear of the hands that meet */
function table(inside: Group) {
  const top = FLOOR_Y + .81, spread = laidOut(), plate = { x: 1.56, z: D(COUPLE_D - .58) };
  prop('Table_Plate', plate.x, top, plate.z, 0, inside).scale.setScalar(1.1);
  spread.put('plateful', plate.x, top + .012, plate.z);
  spread.put('paska', 2.24, top, D(COUPLE_D - .5), .4, 1.1);
  for (const mesh of spread.meshes()) inside.add(mesh);
}
