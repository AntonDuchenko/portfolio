import { type Box3, Color, type Material, Object3D } from 'three';
import { GATE_Z, TAV_END, TAV_HW, WING } from '../config';
import { Q } from '../quality';
import { rand, random, side } from '../random';
import { bounds, instanced, parts } from './assets';
import { foliage, MOONLIT_GREENS, repainted, tinted } from './foliage';
import { night, type Placement, standing } from './forest';
import { addShadow } from './shadows';
import { snowy } from './snow';
import { scene } from './stage';
import { pathX, surfaceY } from './terrain';
import { windy } from './wind';
import { look } from '../theme/themes';

/* Undergrowth (scripts/assets/flora.py): bushes, ferns and tall wispy grass along the walk and in
   the tavern's yard, and small clusters of mushrooms at the path's edge (no glow: the warm
   caps and their halos read as odd blobs, removed on review). They stay where they are laid, from just
   behind the start to the tavern. Bushes and ferns are modelled leaf by leaf, on the low tier as
   cards (`standing`, forest.ts); a contact shadow lies under every bush.
   Bases sink into the ground (hard rule 1). */

export interface Item { x: number; z: number; s: number; sy?: number }

/** `rooted`: the model's origin is its ground line and the parts below it are roots and
 *  stray low leaves meant to be buried — it stands on its origin, at the lowest ground
 *  under its footprint (on a slope its downhill edge hung in the air). Otherwise its lowest
 *  point goes to the ground at its centre. (The bushes once reached 0.23 below their origin with
 *  1 % of their vertices: stood on that, they hovered 0.2–0.4 m.) */
function placed(b: Box3, items: Item[], rooted: boolean): Placement[] {
  const r = Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z) * .6;
  return items.map(it => {
    const k = it.sy ?? it.s, d = r * it.s;
    const ground = rooted
      ? Math.min(...[[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]].map(([dx, dz]) => surfaceY(it.x + dx, it.z + dz))) - .06 * k
      : surfaceY(it.x, it.z) - .03 - b.min.y * k;
    return { x: it.x, y: ground, z: it.z, h: k, w: it.s, ry: rand(0, 6.28) };
  });
}

/** one model for every distance */
function lay(name: string, items: Item[], rooted = false) {
  if (!items.length || look.hide?.includes(name)) return;   // the season has none (winter: ferns)
  const ps = parts('forest', name), o = new Object3D();
  ps.forEach(p => night(p.material));
  const meshes = instanced(ps, items.length);
  placed(bounds(ps), items, rooted).forEach((p, i) => {
    o.position.set(p.x, p.y, p.z); o.rotation.set(0, p.ry ?? 0, 0); o.scale.set(p.w, p.h, p.w); o.updateMatrix();
    for (const m of meshes) m.setMatrixAt(i, o.matrix);
  });
  for (const m of meshes) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); scene.add(m); }
}

/* Contact shadows under the bushes (shadows.ts): lit from above (see foliage) they cast
   nothing, and with the ground under them as bright as anywhere they sat on it like balls. */
function contactShadows(items: Item[], radius: number) {
  for (const it of items) addShadow({ x: it.x, z: it.z, rx: radius * it.s, k: 1 });
}

/** the holiday's tree, what lies under it, and the view of them from the path */
const byTree = (x: number, z: number) => {
  const tree = look.yardTree;
  return tree !== undefined && (Math.hypot(x - tree[0], z - GATE_Z - tree[1]) < 3
    || (x > tree[0] - 2 && x < 0 && z > GATE_Z + 1.2 && z < GATE_Z + 10));
};
/** clear of the building and its doorstep, the side wing, and the yard in front of the wing (its
 *  cart and the view of it from the path) */
const yard = (x: number, z: number) => (Math.abs(x) < TAV_HW + .6 && z > TAV_END - .6 && z < GATE_Z + 1.2)
  || (x > 0 && x < WING.x1 + .8 && z > WING.z1 - .8 && z < WING.z0 + .8)
  || (x > WING.x0 && x < WING.x1 + 4 && z > WING.z0 && z < GATE_Z + 9)
  || byTree(x, z);

/** its leaves are modelled one by one: cards on the low tier (scripts/assets/flora.py) */
const LEAF_BY_LEAF = Q.tier === 'high';
/** a shrub's leaves: `recolor` as in foliage.ts */
export const shrubLeaves = (m: Material, recolor: string) =>
  foliage(m, recolor, undefined, [1.2, { reach: .04, bough: .045, leaf: LEAF_BY_LEAF ? .014 : undefined }], LEAF_BY_LEAF ? 0 : undefined);
// no two shrubs of one green (× the season's)
const GREENS = [[1, 1, 1], [.8, .9, .95], [1.2, 1.12, .85]].map(([r, g, b]) => new Color(r, g, b));

/** The shrubs: `plain` without flowers, the rest with them. Their leaves are photographed grey: their
 *  brightness in the season's dark green, a little darker than the ferns. */
function shrubs(items: Item[], plain: number) {
  const data = placed(bounds(parts('forest', 'bush')), items, true);
  const stems = (m: Material) => { const own = m.clone(); snowy(own, .46); windy(own, 1.2, { reach: .04, bough: .045 }); return own; };   // the trees' bark sways as a tree
  const green = tinted(...(look.bush ?? [.115, .15, .098])), bloomLeaves = new Color(...(look.bloomLeaves ?? [.88, 1.15, .74]));
  standing('bush', data, m => m.name === 'Flowers' ? null : m.name.startsWith('Leaves') ? shrubLeaves(m, green) : stems(m),
    i => i < plain ? GREENS[i % GREENS.length] : bloomLeaves);
  const own = look.recolor?.Flowers, petals = own ? repainted(...own) : MOONLIT_GREENS;   // a season's own flowers (autumn)
  standing('bush', data.slice(plain), m => {
    if (m.name !== 'Flowers') return null;
    const g = shrubLeaves(m, petals);
    g.color.multiply(new Color(own ? 0x9a9a9a : 0x8a8a96));   // dimmed; repainted, not cooled: blue on orange turned them to mud
    return g;
  });
}

/** `clear`: false where nothing may grow (winter's lantern posts). Returns the bushes. */
export function buildUndergrowth(startZ: number, clear: (x: number, z: number) => boolean) {
  const z0 = startZ + 10, z1 = GATE_Z + 2, len = z0 - z1;
  const n = (per: number) => Math.round(len * per * Q.forest);
  const bush: Item[] = [], bloom: Item[] = [], fern: Item[] = [], tall: Item[] = [], shroom: Item[] = [];
  const shrub = (it: Item) => (random() < .3 && !look.hide?.includes('flowers') ? bloom : bush).push(it);
  const along = (min: number, max: number) => { const z = rand(z1, z0); return { x: pathX(z) + side() * rand(min, max), z }; };

  for (let i = n(.45); i--;) shrub({ ...along(3, 15), s: rand(.9, 1.6) });
  for (let i = n(.7); i--;) fern.push({ ...along(2, 11), s: rand(.5, .9) });
  for (let i = n(.9); i--;) { const p = along(1.6, 7); tall.push({ ...p, s: rand(.45, .75), sy: rand(.35, .7) }); }

  // the yard: bushes at the corners and along the side walls, grass at the wall foot
  for (const s of [-1, 1]) {
    shrub({ x: s * (TAV_HW + 1.9), z: GATE_Z + .9, s: rand(1, 1.3) });              // beyond the corner barrels
    for (let i = 0; i < Math.round(4 * Q.forest); i++) shrub({ x: s * (TAV_HW + rand(1, 3.5)), z: GATE_Z - rand(1, 13), s: rand(.9, 1.4) });
    for (let i = 0; i < Math.round(6 * Q.forest); i++) {
      const x = s * (TAV_HW + rand(.35, 1)), z = GATE_Z + rand(.25, .9) - (random() < .5 ? rand(1, 13) : 0);
      if (!yard(x, z)) tall.push({ x, z, s: rand(.35, .55), sy: rand(.3, .5) });
    }
  }

  // grass along the foot of the side wing's outer wall
  for (let i = 0; i < Math.round(5 * Q.forest); i++) tall.push({ x: WING.x1 + rand(.3, .9), z: rand(WING.z1, WING.z0), s: rand(.35, .55), sy: rand(.3, .5) });

  // mushrooms: a small cluster every ~6–9 m at the path's edge
  for (let z = z1 + 1; z < z0; z += rand(5.5, 9)) {
    const cx = pathX(z) + side() * rand(1.5, 2.6), k = 2 + Math.floor(random() * 3);
    for (let j = 0; j < k; j++) shroom.push({ x: cx + rand(-.3, .3), z: z + rand(-.3, .3), s: rand(.35, .6) });
  }

  const free = (p: Item) => !yard(p.x, p.z) && clear(p.x, p.z);
  const plain = bush.filter(free), bushes = [...plain, ...bloom.filter(free)];
  shrubs(bushes, plain.length);
  contactShadows(bushes, 1.25);
  const ferns = fern.filter(free);
  if (!look.hide?.includes('fern')) standing('fern', placed(bounds(parts('forest', 'fern')), ferns, true), m => m);
  lay('tallgrass', tall.filter(p => clear(p.x, p.z)), true);
  lay('mushroom', shroom);
  return bushes;
}
