import { InstancedMesh, type MeshStandardMaterial, Object3D } from 'three';
import { GATE_Z } from '../config';
import { Q } from '../quality';
import { look } from '../theme/themes';
import { has, parts } from './assets';
import { hash } from './evergreen';
import { matte } from './foliage';
import { castsNone } from './shadowMaps';
import { scene } from './stage';
import { groundLit, pathX, surfaceY } from './terrain';

/* Flowers in the track's verge, in families: the snowdrops at winter's end (drawn in
   sweethearts.ts) and spring's wild daffodils. Their places are settled before the forest and the stones
   are laid, which keep off them: bells hung on a boulder's face. No draw from the layout's random
   stream. */

export interface Clump { x: number; z: number; k: number }
/** m from the track's middle: the nearest and how much further; clumps in a family: the fewest and how
 *  many more; how far apart they stand, m */
interface Habit { near: number; far: number; few: number; more: number; spread: number }
const SNOWDROPS: Habit = { near: 1.45, far: 1.3, few: 2, more: 4, spread: .7 };
const DAFFODILS: Habit = { near: 1.5, far: 2.1, few: 3, more: 5, spread: 1.15 };

/** `clear`: false where nothing may grow (the lantern posts, the hares, the water) */
export function flowerClumps(startZ: number, clear: (x: number, z: number) => boolean): Clump[] {
  const habit = look.sweethearts ? SNOWDROPS : look.blossom ? DAFFODILS : null;
  if (!habit) return [];
  const out: Clump[] = [];
  for (let z = startZ - 3, i = 0; z > GATE_Z + 3; z -= 1.6 + 2.6 * hash(i * 3 + 300), i++) {
    const side = hash(i * 3 + 301) < .5 ? -1 : 1, cx = pathX(z) + side * (habit.near + habit.far * hash(i * 3 + 302));
    const family = habit.few + Math.floor(hash(i + 400) * habit.more);
    for (let j = 0; j < family; j++) {
      const k = i * 31 + j * 11 + 500, x = cx + (hash(k) - .5) * habit.spread, zz = z + (hash(k + 1) - .5) * habit.spread;
      if (clear(x, zz)) out.push({ x, z: zz, k });
    }
  }
  return out;
}
const STONE_ROOM = .6;                               // m: half the widest stone (0.5 m) and a hand
/** keeps what is strewn along the walk off what was laid before it */
export const offLaid = (laid: readonly { x: number; z: number }[], room = STONE_ROOM) => (x: number, z: number): boolean =>
  laid.every(c => Math.hypot(x - c.x, z - c.z) > room);

/** the daffodils: one draw call */
export function buildFlowers(clumps: readonly Clump[]): void {
  if (!look.blossom || look.sweethearts || !has('spring')) return;
  const { geometry, material } = parts('spring', 'daffodils')[0], some = Q.tier === 'high' ? clumps : clumps.filter((_, i) => i % 2);
  const petals = material as MeshStandardMaterial;   // GLTFLoader makes no other kind
  petals.color.setScalar(.8);                        // the night
  petals.onBeforeCompile = sh => { sh.fragmentShader = matte(sh.fragmentShader); };
  petals.customProgramCacheKey = () => 'petals';
  groundLit(petals);
  const mesh = new InstancedMesh(geometry, petals, some.length), o = new Object3D();
  some.forEach(({ x, z, k }, i) => {
    o.position.set(x, surfaceY(x, z), z); o.rotation.set(0, hash(k + 2) * 6.28, 0); o.scale.setScalar(.85 + .4 * hash(k + 3)); o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  });
  scene.add(castsNone(mesh));
}
