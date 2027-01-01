import {
  Color, DynamicDrawUsage, type InstancedMesh, type Material, MeshStandardMaterial, NormalBlending, Object3D, type Vector3
} from 'three';
import { GATE_Z, TAV_END, TAV_HW, WING } from '../config';
import { Q } from '../quality';
import { rand, random, side } from '../random';
import { bounds, has, instanced, type Part, plantParts } from './assets';
import { type GlowSprite, mistTex, sprite } from './sprites';
import { scene } from './stage';
import { pathX, surfaceY } from './terrain';
import { brookZ, dry, waterEdge } from './brookShape';
import { look } from '../theme/themes';
import { BLOSSOM_EDGE, foliage, LIT_FROM_ABOVE, leafy, litFromAbove, MOONLIT_GREENS, repainted, tinted as tintedLeaves } from './foliage';
import { stoneParts } from './rocks';
import { moonStale, rebakeMoon } from './shadowMaps';
import { addShadow, moveShadow } from './shadows';
import { NEEDLES, snowy } from './snow';
import { type Sway, windy } from './wind';

// The forest is finite (route 0 → GATE_Z): instances behind the camera are
// re-placed ahead of it, never past GATE_Z + 4.
const SPREAD = 122, AHEAD = 190, BEHIND = 14;
// One model for every distance: exchanged for a lighter one far away, the plants changed before the
// visitor's eyes (review), and the light one saved only ~0.7 ms of GPU a frame. The low tier has
// lighter models of its own, the whole way too (scripts/assets/flora.mjs). Those behind the visitor are
// not drawn; that is looked over every RESORT m of the walk.
const RESORT = 4;

export interface Placement { x: number; y: number; z: number; h: number; w: number; rx?: number; ry?: number; rz?: number }
interface Field {
  meshes: InstancedMesh[]; count: number; place: (z: number) => Placement; data: Placement[];
  /** radius at the ground of the unscaled model, m */
  foot: number;
  /** contact shadows (shadows.ts): the first patch's index, the radius per unit of scale */
  shade?: { first: number; r: number };
  /** the crowns' colours, by the plant's number */
  colour?: (i: number) => Color;
}
/** a field's contact shadow: `r` × the model's reach, `k` deep */
interface Shade { r: number; k: number }

const dummy = new Object3D(), fields: Field[] = [];
const mists: { sp: GlowSprite; drift: number; phase: number; home: Vector3 }[] = [];

function stand(f: Field, i: number, p: Placement) {
  f.data[i] = p;
  if (f.shade) moveShadow(f.shade.first + i, p.x, p.z, f.shade.r * p.w);
}

/** lays the field out for a visitor at camZ; `whole`: those behind as well, for the shadows' bake */
function sort(f: Field, camZ: number, whole: boolean) {
  let n = 0;
  f.data.forEach((d, i) => {
    if (d.w <= 0 || (!whole && d.z > camZ + 4)) return;
    dummy.position.set(d.x, d.y, d.z); dummy.rotation.set(d.rx || 0, d.ry || 0, d.rz || 0);
    dummy.scale.set(d.w, d.h, d.w); dummy.updateMatrix();
    for (const m of f.meshes) {
      m.setMatrixAt(n, dummy.matrix);
      if (m.instanceColor && f.colour) m.setColorAt(n, f.colour(i));
    }
    n++;
  });
  for (const m of f.meshes) {
    m.count = n; m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}
// The plants are photographed in daylight (scripts/assets/flora_sheet.py); the prototype's forest
// was near-black (bark 0x1d1f26). Multiply their colours down into a cold night tone.
const NIGHT_TINT: Record<string, number> = {
  Leaves_Pine: 0xf6fff6, Bark_NormalTree: 0x5d5a66, Bark_DeadTree: 0x6e6e78,
  Grass: 0x5d6b66, Leaves: 0xa4b4a4, Mushrooms: 0x50555e
};
// the plants that sway (wind.ts), by the model's height, m; a tree's wood goes with its needles
const TREE: [number, Sway] = [9, { reach: .08, bough: .028 }];
const SWAY: Record<string, [number, Sway]> = { Leaves_Pine: TREE, Bark_NormalTree: TREE, Grass: [.8, { reach: .07 }], Leaves: [.8, { reach: .05, bough: .05 }] };
// how far leaves are lit as if they faced up (foliage.ts): by their own normals the ones
// turned from the moon were black — grass read as spikes, boughs as paper cut-outs
const SOFT: Record<string, number> = { Leaves_Pine: .15, Grass: .85, Leaves: .75 };
const tinted = new Set<Material>();
export function night(m: Material) {
  const tint = NIGHT_TINT[m.name], recolor = look.recolor?.[m.name];   // the theme's (src/theme/themes.ts)
  if ((tint === undefined && !recolor) || tinted.has(m) || !(m instanceof MeshStandardMaterial)) return;
  tinted.add(m);
  // a new colour on the texture's pattern stands in for the night tint: multiplied by the
  // tint as well, autumn's bracken and straw went black. Lit from above like the bushes
  // (foliage.ts): the blades turned from the moon read as black spikes on the snow.
  if (recolor) {
    m.customProgramCacheKey = () => `recolor${recolor.join()}`;
    m.onBeforeCompile = sh => {
      sh.fragmentShader = leafy(sh.fragmentShader)
        .replace('#include <map_fragment>', '#include <map_fragment>\n' + repainted(...recolor))
        .replace('#include <normal_fragment_maps>', LIT_FROM_ABOVE);
    };
  } else if (tint !== undefined) {
    m.color.multiply(new Color(tint));
    // the season's own green: softer than the bushes — needles keep some of their tiers' shape
    const up = SOFT[m.name];
    if (up !== undefined) {
      m.customProgramCacheKey = () => `soft${up}`;
      m.onBeforeCompile = sh => {
        sh.fragmentShader = leafy(sh.fragmentShader)
          .replace('#include <map_fragment>', '#include <map_fragment>\n' + MOONLIT_GREENS)
          .replace('#include <normal_fragment_maps>', litFromAbove(up));
      };
    }
  }
  if (SOFT[m.name] !== undefined) m.userData.shade = .52;
  if (m.alphaTest > 0) m.alphaToCoverage = Q.antialias;   // cut-out edges smoothed by MSAA, not stepped
  const season = look.tint?.[m.name];
  if (season !== undefined) m.color.multiply(new Color(...season));
  if (m.name === 'Leaves_Pine') snowy(m, .12, false, NEEDLES); else snowy(m, .46);
  const sway = SWAY[m.name];
  if (sway) windy(m, ...sway);
}

let startZ = 0;

/** a tree whose trunk would stand in the brook steps out of it, along z, onto the bank
 *  (after its random draws, so the rest of the layout is unchanged) */
function ashore(p: Placement): Placement {
  if (dry(p.x, p.z, .7)) return p;
  const c = brookZ(p.x), z = c + Math.sign(p.z - c || 1) * (waterEdge(p.x) + .7);
  return { ...p, z, y: p.y + surfaceY(p.x, z) - surfaceY(p.x, p.z) };
}

/** `count` instances recycled along the walk, plus `fixed` ones that never move (the grove
 *  around the tavern) in the same draw call. */
function field(name: string, count: number, place: (z: number, size: Size) => Placement,
  fixed: (size: Size) => Placement[] = () => [], shade?: Shade) {
  const ps = name === 'rock' ? stoneParts(name) : plantParts(name), b = bounds(ps);
  ps.forEach(p => night(p.material));
  // horizontal reach from the trunk and height of the unscaled model
  const size = { reach: Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z), height: b.max.y };
  const still = fixed(size);
  const meshes = instanced(ps, count + still.length);
  const f: Field = { meshes, count, place: z => name === 'rock' ? place(z, size) : ashore(place(z, size)), data: new Array<Placement>(count + still.length), foot: name === 'rock' ? size.reach : .35 };
  if (shade) {
    f.shade = { first: -1, r: shade.r * size.reach };
    for (let i = 0; i < count + still.length; i++) {
      const at = addShadow({ x: 0, z: 0, rx: 0, k: shade.k });
      if (i === 0) f.shade.first = at;
    }
  }
  still.forEach((p, k) => { stand(f, count + k, p); });
  for (const m of meshes) { m.frustumCulled = false; m.instanceMatrix.setUsage(DynamicDrawUsage); scene.add(m); }
  for (let i = 0; i < count; i++) {
    // spread over SPREAD metres from just behind the start; anything that would land
    // past GATE_Z + 4 (inside the tavern) is kept at scale 0 and never re-placed
    const z = startZ + 10 - random() * SPREAD;
    const p = f.place(z);
    stand(f, i, z < GATE_Z + 4 ? { ...p, w: 0, h: 0 } : p);
  }
  fields.push(f); return f;
}

/** Plants that stay where they are laid (undergrowth.ts), drawn as the trees are. `dress`: the model's
 *  materials, null for a part left out. */
export function standing(name: string, data: Placement[], dress: (m: Material) => Material | null, colour?: (i: number) => Color): void {
  if (!data.length) return;
  const meshes = instanced(plantParts(name).flatMap(p => {
    night(p.material);
    const material = dress(p.material);
    return material ? [{ ...p, material }] : [];
  }), data.length);
  const f: Field = { meshes, count: 0, place: () => data[0], data, foot: .35, colour };
  for (const m of meshes) {
    m.frustumCulled = false; m.instanceMatrix.setUsage(DynamicDrawUsage); scene.add(m);
    if (colour && m.material.name.startsWith('Leaves')) m.setColorAt(0, colour(0));   // makes the attribute; sort() fills it
  }
  sort(f, startZ, true);                             // as the trees: the first frame bakes the moon's shadows
  fields.push(f);
}
interface Size { reach: number; height: number }

// Trunks are pushed out by their crown's reach so branch tips stay CLEAR m from the camera line.
const CLEAR = 2;

/** x of a crown of reach `r`, moved out of the yard: on the right beyond the side wing and the cart
 *  in front of it, on the left beyond the holiday's tree (xmas.ts, easter.ts), so that the walk's last
 *  metres see it whole — a spruce once stood right in it */
function offYard(x: number, z: number, r: number): number {
  if (x > 0) return z - r < GATE_Z + 6 ? Math.max(x, WING.x1 + 2.5 + r) : x;
  const tree = look.yardTree;
  return tree && z - r < GATE_Z + 14 ? Math.min(x, tree[0] - 2 - r) : x;
}

/** The grove: trees beside and behind the tavern, which the walk's recycled trees never
 *  reach (they stop 4 m before the facade). It frames the house from the approach and
 *  closes the view behind its roof; the yard and the facade's line of sight stay clear. */
function grove(n: number, size: Size, minH: number, maxH: number, sink = 0, crowns: readonly Crown[] = []): Placement[] {
  const out: Placement[] = [];
  for (let tries = 0; out.length < n && tries < n * 40; tries++) {
    const x = rand(-45, 45), z = rand(GATE_Z - 50, GATE_Z + 10);
    const h = rand(minH, maxH), s = h / size.height, reach = size.reach * s;
    const hw = x > 0 ? WING.x1 + 2 : TAV_HW + 3;                       // the side wing on the right
    if (Math.abs(x) < hw + reach && z > TAV_END - 3 - reach && z < GATE_Z + 4 + reach) continue;
    if (z > GATE_Z - 2 && Math.abs(x) < 7 + reach) continue;          // the approach sees the facade
    if (!apart(crowns, x, z, reach)) continue;
    out.push({ x, z, y: surfaceY(x, z) - sink, h: s, w: s, ry: rand(0, 6.28), rz: rand(-.05, .05) });
  }
  return out;
}

// no two spruces of one green: bluer, yellower, darker (× the needles' colour, linear)
const GREENS = [[1, 1, 1], [.72, .8, .82], [1.25, 1.2, .8], [.86, 1.02, 1.12], [1.12, .98, .74]].map(([r, g, b]) => new Color(r, g, b));
/** every crown takes one of the colours in turn, all of them in `leaf` if given */
function dye(f: Field, colours: readonly Color[], leaf?: Material) {
  f.colour = i => colours[i * 7 % colours.length];
  for (const m of f.meshes) if ((m.material as Material).name.startsWith('Leaves')) {
    if (leaf) m.material = leaf;
    m.setColorAt(0, colours[0]);                     // makes the attribute; sort() fills it
  }
}

const crownOf = (ps: readonly Part[]): Material => {
  const crown = ps.find(p => p.material.name.startsWith('Leaves'));
  if (!crown) throw new Error('a broadleaf tree without leaves');
  return crown.material;
};
/** the blossom was photographed in daylight */
const BLOOM = .8;

/** a crown's middle and its reach, m */
interface Crown { x: number; z: number; r: number }
/** Spring only: grown into each other, a cherry and an oak read as one green tree with white patches, and
 *  a spruce stuck out of a cherry's top. How near two trunks may stand, × their reaches together */
const ROOM = .6, TRIES = 16;
const apart = (crowns: readonly Crown[], x: number, z: number, r: number) =>
  crowns.every(c => Math.hypot(x - c.x, z - c.z) > ROOM * (r + c.r));
/** cherries that stand by the track whatever the seed, the crown's edge CLEAR from it: a phone held
 *  upright sees little else. m into the walk, side */
const ALWAYS = { cherry_a: [[15, -1], [46, -1]], cherry_b: [[29, 1], [62, 1]] } as const, ALWAYS_H = 7;
function always(name: string): (Placement & Crown)[] {
  if (name !== 'cherry_a' && name !== 'cherry_b') return [];
  const b = bounds(plantParts(name)), s = ALWAYS_H / b.max.y, r = b.max.x * s;
  return ALWAYS[name].map(([into, hand]) => {
    const z = startZ - into, x = pathX(z) + hand * (r + CLEAR);
    return { ...ashore({ x, z, y: surfaceY(x, z) - .05, h: s, w: s, ry: into }), r };
  });
}

/** startZ — where the walk begins (it depends on the narration length); `clear`: false where no stone may lie. */
export function buildForest(start: number, clear: (x: number, z: number) => boolean) {
  startZ = start;
  const n = (count: number) => Math.round(count * Q.forest);
  const bloom = look.blossom && has('spring') ? look.blossom : null;
  const crowns: Crown[] = bloom ? [...always('cherry_a'), ...always('cherry_b')] : [], cherries = [...crowns];
  /** remembers a crown; one with no room left is not drawn */
  const stands = (p: Placement, r: number, among: readonly Crown[]): Placement => {
    if (!apart(among, p.x, p.z, r)) return { ...p, w: 0, h: 0 };
    crowns.push({ x: p.x, z: p.z, r }); return p;
  };
  for (const name of ['pine_a', 'pine_b']) dye(field(name, n(125), (z, m) => {
    const h = rand(5, 13), s = h / m.height, r = m.reach * s;
    const x = offYard(side() * (r + CLEAR + rand(0, 30)), z, r);
    return stands({ x, z, y: surfaceY(x, z), h: s, w: s, ry: rand(0, 6.28), rz: rand(-.05, .05) }, r, cherries);
  }, m => grove(n(55), m, 7, 15).map(p => stands(p, m.reach * p.w, [])), { r: .75, k: .55 }), GREENS);   // under the crown: the sky is half hidden
  // bare snags: branches only from ~2/3 of their height, so near the path all one saw was a
  // thick bare trunk cut by the frame — a broken pole (review). A few, 10–24 m off the
  // camera line, where the whole dead silhouette shows in the mist.
  field('snag', n(30), (z, m) => {
    const x = side() * rand(10, 24), s = rand(6, 12) / m.height;
    return stands({ x, z, y: surfaceY(x, z) - .1, h: s, w: s, ry: rand(0, 6.28), rz: rand(-.07, .07) }, m.reach * s, cherries);
  }, m => grove(n(20), m, 7, 13, .1).map(p => stands(p, m.reach * p.w, [])), { r: .3, k: .35 });
  // broadleaf trees, where the season colours them (autumn) or has them in bloom (spring): among the
  // pines, each crown in one of the season's colours. Laid only then — the other seasons' layout (the
  // random sequence) stays as it is.
  const crowned = (names: readonly string[], count: number, colours: readonly number[], recolor: string, edgeOn?: number) => {
    const leaf = foliage(crownOf(plantParts(names[0])), recolor, 3.5, TREE, edgeOn);
    for (const name of names) {
      const f = field(name, n(count), (z, m) => {
        const h = rand(6, 10), s = h / m.height, r = m.reach * s, spot = () => offYard(side() * (r + CLEAR + rand(.5, 10)), z, r);   // near the path: they are the season
        let x = spot();
        for (let i = 1; bloom && i < TRIES && !apart(crowns, x, z, r); i++) x = spot();
        return stands({ x, z, y: surfaceY(x, z) - .05, h: s, w: s, ry: rand(0, 6.28), rz: rand(-.04, .04) }, r, bloom ? crowns : []);
      }, m => [...bloom ? always(name) : [], ...grove(n(5), m, 6, 10, .05, bloom ? crowns : []).map(p => stands(p, m.reach * p.w, []))], { r: .5, k: .45 });
      dye(f, colours.map(c => new Color(c)), leaf);
    }
  };
  if (bloom) crowned(['cherry_a', 'cherry_b'], 24, bloom, `diffuseColor.rgb *= ${BLOOM.toFixed(2)};`, BLOSSOM_EDGE);
  if (look.broadleaf) crowned(bloom ? ['oak_b'] : ['oak_a', 'oak_b'], bloom ? 12 : 24, look.broadleaf, tintedLeaves(.46, .46, .46));
  field('rock', n(170), (z, m) => {
    const x = pathX(z) + side() * rand(1.4, 7), w = rand(.15, .5), s = clear(x, z) ? w / m.reach : 0;   // off the trodden track
    return { x, z, y: surfaceY(x, z) - w * .4, h: s * rand(.6, 1), w: s, rx: rand(-.3, .3), ry: rand(0, 6.28), rz: rand(-.3, .3) };
  }, () => [], { r: .95, k: .5 });
  // the first render, behind the gate, bakes the moon's shadows: every tree stands by then
  for (const f of fields) sort(f, startZ, true);

  for (let i = 0; i < Q.mist; i++) {
    const sp = sprite(mistTex, rand(14, 26), rand(.1, .22));
    sp.material.blending = NormalBlending;
    const z = startZ + 10 - random() * SPREAD;
    sp.position.set(rand(-16, 16), rand(.3, 1.6), z);
    sp.visible = z > GATE_Z + 4;
    scene.add(sp); mists.push({ sp, drift: rand(-.25, .25), phase: rand(0, 10), home: sp.position.clone() });
  }
}

/** m from a point on the ground to the nearest trunk or rock (they move: recycled along the walk) */
export function gapAt(x: number, z: number): number {
  let gap = Infinity;
  for (const f of fields) for (const p of f.data) if (p.w > 0) gap = Math.min(gap, Math.hypot(p.x - x, p.z - z) - f.foot * p.w);
  return gap;
}

let mistsAt = Infinity;
export function updateMists(dt: number, t: number, camZ: number, inside: number) {
  if (camZ > mistsAt) for (const { sp, home } of mists) { sp.position.copy(home); sp.visible = home.z > GATE_Z + 4; }   // a replay: back where the walk begins
  mistsAt = camZ;
  for (const m of mists) {
    m.sp.position.x += m.drift * dt;
    m.sp.position.y = 1 + Math.sin(t * .25 + m.phase) * .35;
    m.sp.material.opacity = Math.max(0, (.16) * (1 - inside));
    if (m.sp.position.z > camZ + 20) {
      const nz = camZ - rand(60, AHEAD);
      if (nz > GATE_Z + 4) m.sp.position.z = nz; else m.sp.visible = false;
    }
  }
}

let sortedAt = Infinity;
export function updateForest(camZ: number) {
  for (const f of fields) for (let i = 0; i < f.count; i++) {
    if (f.data[i].z <= camZ + BEHIND) continue;
    const nz = camZ - AHEAD + random() * 12;
    if (nz > GATE_Z + 4) { stand(f, i, f.place(nz)); rebakeMoon(); }
  }
  const whole = moonStale();                         // this frame draws the moon's map: everything casts
  if (!whole && Math.abs(camZ - sortedAt) < RESORT) return;
  sortedAt = whole ? Infinity : camZ;
  for (const f of fields) sort(f, camZ, whole);
}
