import {
  Color, DynamicDrawUsage, type InstancedMesh, type Material, MeshStandardMaterial, NormalBlending, Object3D
} from 'three';
import { GATE_Z, TAV_END, TAV_HW, WING } from '../config';
import { Q } from '../quality';
import { rand, random, side } from '../random';
import { bounds, instanced, parts } from './assets';
import { type GlowSprite, mistTex, sprite } from './sprites';
import { scene } from './stage';
import { pathX, surfaceY } from './terrain';
import { brookZ, dry, waterEdge } from './brookShape';
import { look } from '../theme/themes';
import { foliage, LIT_FROM_ABOVE, litFromAbove, matte, MOONLIT_GREENS, repainted, tinted as tintedLeaves } from './foliage';
import { stoneParts } from './rocks';
import { rebakeMoon } from './shadowMaps';
import { addShadow, moveShadow } from './shadows';
import { snowy } from './snow';
import { windy } from './wind';

// The forest is finite (route 0 → GATE_Z): instances behind the camera are
// re-placed ahead of it, never past GATE_Z + 4.
// Draw calls: pine_a and pine_b are bark + leaves (2 each), snag and rock one each → 6.
const SPREAD = 122, AHEAD = 190, BEHIND = 14;

interface Placement { x: number; y: number; z: number; h: number; w: number; rx?: number; ry?: number; rz?: number }
interface Field {
  meshes: InstancedMesh[]; count: number; place: (z: number) => Placement; data: Placement[];
  /** radius at the ground of the unscaled model, m */
  foot: number;
  /** contact shadows (shadows.ts): the first patch's index, the radius per unit of scale */
  shade?: { first: number; r: number };
}
/** a field's contact shadow: `r` × the model's reach, `k` deep */
interface Shade { r: number; k: number }

const dummy = new Object3D(), fields: Field[] = [];
const mists: { sp: GlowSprite; drift: number; phase: number }[] = [];

function write(f: Field, i: number) {
  const d = f.data[i];
  dummy.position.set(d.x, d.y, d.z); dummy.rotation.set(d.rx || 0, d.ry || 0, d.rz || 0);
  dummy.scale.set(d.w, d.h, d.w); dummy.updateMatrix();
  for (const m of f.meshes) m.setMatrixAt(i, dummy.matrix);
  if (f.shade) moveShadow(f.shade.first + i, d.x, d.z, f.shade.r * d.w);
}
// The Nature kit is painted for daylight; the prototype's forest was near-black
// (bark 0x1d1f26). Multiply the kit colours down into a cold night tone.
const NIGHT_TINT: Record<string, number> = {
  Leaves_Pine: 0x879c9e, Bark_NormalTree: 0x5d5a66, Bark_DeadTree: 0x6e6e78,
  Grass: 0x5d6b66, Leaves: 0x64787a, Mushrooms: 0x50555e
};
// the kit's plants that sway (wind.ts): the model's height and the tip's swing, m
const SWAY: Record<string, [number, number]> = { Leaves_Pine: [7, .07], Grass: [.8, .07], Leaves: [.8, .05] };
// how far leaves are lit as if they faced up (foliage.ts): by their own normals the ones
// turned from the moon were black — grass read as spikes, boughs as paper cut-outs
const SOFT: Record<string, number> = { Leaves_Pine: .5, Grass: .85, Leaves: .75 };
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
      sh.fragmentShader = matte(sh.fragmentShader)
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
        sh.fragmentShader = matte(sh.fragmentShader)
          .replace('#include <map_fragment>', '#include <map_fragment>\n' + MOONLIT_GREENS)
          .replace('#include <normal_fragment_maps>', litFromAbove(up));
      };
    }
  }
  if (SOFT[m.name] !== undefined) m.userData.shade = .7;
  if (m.alphaTest > 0) m.alphaToCoverage = Q.antialias;   // cut-out edges smoothed by MSAA, not stepped
  const season = look.tint?.[m.name];
  if (season !== undefined) m.color.multiply(new Color(...season));
  snowy(m);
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
  const ps = name === 'rock' ? stoneParts(name) : parts('forest', name), b = bounds(ps);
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
  still.forEach((p, k) => { f.data[count + k] = p; write(f, count + k); });
  for (const m of meshes) { m.frustumCulled = false; m.instanceMatrix.setUsage(DynamicDrawUsage); scene.add(m); }
  for (let i = 0; i < count; i++) {
    // spread over SPREAD metres from just behind the start; anything that would land
    // past GATE_Z + 4 (inside the tavern) is kept at scale 0 and never re-placed
    const z = startZ + 10 - random() * SPREAD;
    f.data[i] = f.place(z);
    if (z < GATE_Z + 4) f.data[i].w = f.data[i].h = 0;
    write(f, i);
  }
  for (const m of meshes) m.instanceMatrix.needsUpdate = true;
  fields.push(f); return f;
}
interface Size { reach: number; height: number }

// Kit pines are bushy: at the base the crown reaches ~3.5 m from the trunk. Trunks are
// pushed out by that reach so branch tips stay CLEAR m from the camera line.
const CLEAR = 1.2;

/** The grove: trees beside and behind the tavern, which the walk's recycled trees never
 *  reach (they stop 4 m before the facade). It frames the house from the approach and
 *  closes the view behind its roof; the yard and the facade's line of sight stay clear. */
function grove(n: number, size: Size, minH: number, maxH: number, sink = 0): Placement[] {
  const out: Placement[] = [];
  for (let tries = 0; out.length < n && tries < n * 40; tries++) {
    const x = rand(-45, 45), z = rand(GATE_Z - 50, GATE_Z + 10);
    const h = rand(minH, maxH), s = h / size.height, reach = size.reach * s;
    const hw = x > 0 ? WING.x1 + 2 : TAV_HW + 3;                       // the side wing on the right
    if (Math.abs(x) < hw + reach && z > TAV_END - 3 - reach && z < GATE_Z + 4 + reach) continue;
    if (z > GATE_Z - 2 && Math.abs(x) < 7 + reach) continue;          // the approach sees the facade
    out.push({ x, z, y: surfaceY(x, z) - sink, h: s, w: s, ry: rand(0, 6.28), rz: rand(-.05, .05) });
  }
  return out;
}

/** startZ — where the walk begins (it depends on the narration length). */
export function buildForest(start: number) {
  startZ = start;
  const n = (count: number) => Math.round(count * Q.forest);
  for (const name of ['pine_a', 'pine_b']) field(name, n(105), (z, m) => {
    const h = rand(5, 13), s = h / m.height, r = m.reach * s;
    let x = side() * (r + CLEAR + rand(0, 30));
    // by the yard, right-hand crowns stay beyond the side wing and the cart in front of it
    if (x > 0 && z - r < GATE_Z + 6) x = Math.max(x, WING.x1 + 2.5 + r);
    return { x, z, y: surfaceY(x, z), h: s, w: s, ry: rand(0, 6.28), rz: rand(-.05, .05) };
  }, m => grove(n(45), m, 7, 15), { r: .45, k: .35 });       // under the crown: the sky is half hidden
  // bare snags: branches only from ~2/3 of their height, so near the path all one saw was a
  // thick bare trunk cut by the frame — a broken pole (review). A few, 10–24 m off the
  // camera line, where the whole dead silhouette shows in the mist.
  field('snag', n(30), (z, m) => {
    const x = side() * rand(10, 24), s = rand(6, 12) / m.height;
    return { x, z, y: surfaceY(x, z) - .1, h: s, w: s, ry: rand(0, 6.28), rz: rand(-.07, .07) };
  }, m => grove(n(20), m, 7, 13, .1), { r: .3, k: .35 });
  // broadleaf trees, where the season colours them (autumn): among the pines, each crown
  // in one of the season's leaf colours. Laid only then — the other seasons' layout (the
  // random sequence) stays as it is.
  if (look.broadleaf) {
    const cols = look.broadleaf.map(c => new Color(c)), leaf = foliage(parts('forest', 'oak_a').find(p => p.material.name.startsWith('Leaves'))!.material, tintedLeaves(.9, .9, .9), 3.5, [6, .12]);
    for (const name of ['oak_a', 'oak_b']) {
      const f = field(name, n(24), (z, m) => {
        const h = rand(6, 10), s = h / m.height, r = m.reach * s;
        let x = side() * (r + CLEAR + rand(.5, 10));   // near the path: they are the season
        if (x > 0 && z - r < GATE_Z + 6) x = Math.max(x, WING.x1 + 2.5 + r);
        return { x, z, y: surfaceY(x, z) - .05, h: s, w: s, ry: rand(0, 6.28), rz: rand(-.04, .04) };
      }, m => grove(n(5), m, 6, 10, .05), { r: .5, k: .45 });
      for (const mesh of f.meshes) if ((mesh.material as Material).name.startsWith('Leaves')) {
        mesh.material = leaf;
        for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, cols[(i * 7 + name.length) % cols.length]);
      }
    }
  }
  field('rock', n(170), (z, m) => {
    const x = pathX(z) + side() * rand(1.4, 7), w = rand(.15, .5), s = w / m.reach;   // off the trodden track
    return { x, z, y: surfaceY(x, z) - w * .4, h: s * rand(.6, 1), w: s, rx: rand(-.3, .3), ry: rand(0, 6.28), rz: rand(-.3, .3) };
  }, () => [], { r: .95, k: .5 });

  for (let i = 0; i < Q.mist; i++) {
    const sp = sprite(mistTex, rand(14, 26), rand(.1, .22));
    sp.material.blending = NormalBlending;
    const z = startZ + 10 - random() * SPREAD;
    sp.position.set(rand(-16, 16), rand(.3, 1.6), z);
    sp.visible = z > GATE_Z + 4;
    scene.add(sp); mists.push({ sp, drift: rand(-.25, .25), phase: rand(0, 10) });
  }
}

/** m from a point on the ground to the nearest trunk or rock (they move: recycled along the walk) */
export function gapAt(x: number, z: number): number {
  let gap = Infinity;
  for (const f of fields) for (const p of f.data) if (p.w > 0) gap = Math.min(gap, Math.hypot(p.x - x, p.z - z) - f.foot * p.w);
  return gap;
}

export function updateMists(dt: number, t: number, camZ: number, inside: number) {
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

export function updateForest(camZ: number) {
  for (const f of fields) {
    let dirty = false;
    for (let i = 0; i < f.count; i++) {
      if (f.data[i].z > camZ + BEHIND) {
        const nz = camZ - AHEAD + random() * 12;
        if (nz > GATE_Z + 4) { f.data[i] = f.place(nz); write(f, i); dirty = true; }
      }
    }
    if (!dirty) continue;
    for (const m of f.meshes) m.instanceMatrix.needsUpdate = true;
    rebakeMoon();
  }
}
