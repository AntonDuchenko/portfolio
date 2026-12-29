import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { Q } from '../quality';
import { look } from '../theme/themes';
import { animalPart, litAsCoat, poseIndex, wet } from './animals';
import { gapAt } from './forest';
import { castsNone } from './shadowMaps';
import { addShadow, moveShadow } from './shadows';
import { scene } from './stage';
import { pathX, surfaceY } from './terrain';
import type { Item } from './undergrowth';

/* A hare at the edge of the track. It sits up and listens, turns its head to the visitor, then
   lopes across the path into the dark (white in winter, with black ear tips). The body and its
   poses come from Blender (scripts/assets/hare.py); the fur is grown here: the skin is drawn
   once, solid, and then in SHELLS thin layers one above the other, each keeping only the
   cross-sections of the hairs that reach that high. All of it follows from the time and where
   the visitor is, so a replay needs no reset. */

/** m of open ground round it (app.ts keeps the stones and plants out) */
export const HARE_ROOM = 1.1;
const HARE_AT = 25;                                 // m into the walk
const NOTICES = 17, BOLTS = 9;                      // m between it and the visitor
const SITS = -1.75, SIZE = 1.12;                    // rad: side-on to the visitor; a big one

/* The run goes by distance, not by time: a pose for every eighth of a stride (hare.py `LOPE`),
   made so that the feet on the ground move back by just what the body moves on. From footage of
   a brown hare: 2.4 strides a second, each about its own length — the first ones slower. */
const KEYS = 8, KEY = SIZE / KEYS;                  // m the body moves on from pose to pose
const CROUCH = .18, PUSH = .2, PUSHED = KEY * 1.02; // s, s, m: the hind feet stay where it sat
const SPRINGS = 2;                                  // the pose that push ends in
const START = 2 * PUSHED / PUSH, LOPE = 2.7, GETS_GOING = .7;   // m/s, m/s, s
const RUN = 13;                                     // m, by then it is out of sight
const HEADINGS = [-2.15, -2.05, -2.25, -1.95, -2.35, -1.85, -2.45];   // rad: ahead and across, the first the best
const BERTH = .5;                                   // m between it and a trunk or a stone

const SHELLS = Q.tier === 'high' ? 22 : 10;
const LONGEST = .03;                                // m, as in hare.py
const HAIR = .0016;                                 // m between hairs

const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/* uv.x: the fur's length there, uv.y: 1 where the coat turns white in winter. `h` is the layer's
   height along the hair, 0 the skin … 1 the tips. */
const GROW = /* glsl */`
#include <morphtarget_vertex>
vFur = vec3(uv.x, uv.y, SHELL_H);
vRest = position; vUpright = normal;
{
  // hairs lie back, towards the tail and down, the more the higher
  vec3 n = normalize(objectNormal), back = vec3(0., -.45, -.9);
  back -= n * dot(back, n);
  transformed += (n * vFur.z * .72 + back * vFur.z * vFur.z * .75) * uv.x * LONGEST;
}`;
const HAIRS = /* glsl */`
#include <color_fragment>
{
  float h = vFur.z;
  vec3 q = vRest / HAIR, cell = floor(q);
  // hairs clump into locks, longer than wide the way the coat lies
  vec3 lie = vRest * vec3(1., .62, .2);
  // what is finer than a pixel is averaged, or the coat crawls with dots from afar
  float px = length(fwidth(vRest)), away = smoothstep(.35, 1.1, px / HAIR);
  float broad = fur3(lie * 48.), one = furHash(cell);
  float tuft = broad * .3 + mix(fur3(lie * 150.), .5, smoothstep(.006, .013, px)) * .35 + mix(fur3(lie * 420.), .5, smoothstep(.0025, .006, px)) * .35;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.6, .63, .68), WINTER * vFur.y);
  // agouti: grey at the root, the coat's colour above, black at the tip of every third hair
  float grey = dot(diffuseColor.rgb, vec3(.33));
  vec3 hair = mix(vec3(grey * .75), mix(vec3(grey), diffuseColor.rgb, .76) * 1.2,   // night takes the red out
    smoothstep(.1, .45, h));
  hair *= 1. - (1. - WINTER) * .75 * mix(step(.62, one), .38, away) * smoothstep(.55, .8, h);
  // little light at the roots; snow-white hair passes it on
  diffuseColor.rgb = hair * (.78 + .44 * tuft) * mix(1., .72 + .56 * broad, 1. - WINTER) * mix(.5 + .35 * WINTER, 1., smoothstep(0., .7, h)) * NIGHT;
  if (vFur.x < .02) diffuseColor.rgb = vColor.rgb;                                        // bare: nose, eyelids
  coatThin = h * step(.02, vFur.x);
#ifdef HAS_SHELLS
  if (vFur.x < .02) discard;
  float reach = mix(.6, 1., one) * mix(.72, 1.12, tuft), left = 1. - h / reach;
  // the grid is cut by the skin: what lies along the normal is not a distance from the hair
  vec3 off = fract(q) - .5 - .3 * (vec3(one, furHash(cell + 7.), furHash(cell + 13.)) - .5), up = normalize(vUpright);
  float each = smoothstep(0., .3, left - length(off - up * dot(off, up)) * 1.1);
  // from afar a pixel holds many hairs: their share of it, not one of them
  float share = smoothstep(0., .5, mix(.62, 1.1, tuft) - h) * .7;
  diffuseColor.a = mix(each, share, away);
  if (diffuseColor.a < .02) discard;
#endif
}`;
const NOISE = /* glsl */`
varying vec3 vFur, vRest, vUpright;
float furHash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float fur3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(furHash(i), furHash(i + vec3(1,0,0)), f.x), mix(furHash(i + vec3(0,1,0)), furHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(furHash(i + vec3(0,0,1)), furHash(i + vec3(1,0,1)), f.x), mix(furHash(i + vec3(0,1,1)), furHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

function fur(shells: boolean) {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: shells, depthWrite: !shells });
  const defs = `#define LONGEST ${LONGEST}\n#define HAIR ${HAIR}\n#define WINTER ${look.snow ? '1.' : '0.'}\n#define NIGHT vec3(.8, .8, .82)\n${shells ? '#define HAS_SHELLS\n' : ''}`
    + `#define SHELL_H ${shells ? `(float(gl_InstanceID + 1) / ${SHELLS}.)` : '0.'}\n`;
  m.customProgramCacheKey = () => `fur${shells}`;
  m.onBeforeCompile = sh => {
    sh.vertexShader = defs + 'varying vec3 vFur, vRest, vUpright;\n' + sh.vertexShader.replace('#include <morphtarget_vertex>', GROW);
    sh.fragmentShader = defs + litAsCoat(sh.fragmentShader).replace('#include <color_fragment>', HAIRS).replace('void main() {', NOISE + '\nvoid main() {');
  };
  return m;
}

interface Hare { root: Group; poses: number[]; pose: Record<string, number>; from: Vector3; boulders: readonly Item[]; patch: number }
let hare: Hare | null = null, bolted = -1, heading = 0;

/** where it sits */
export function hareSpot(startZ: number) { const z = startZ - HARE_AT; return { x: pathX(z) + 1.6, z }; }

export function buildHare(startZ: number, boulders: readonly Item[]) {
  const body = animalPart('hare'), eyes = animalPart('hare_eyes');
  if (!body || !eyes) return;
  const coat = new InstancedMesh(body, fur(true), SHELLS), still = new Matrix4();
  coat.instanceMatrix.setUsage(DynamicDrawUsage);
  for (let i = 0; i < SHELLS; i++) coat.setMatrixAt(i, still);
  coat.frustumCulled = false;
  const skin = new Mesh(body, fur(false)), parts = [skin, coat, new Mesh(eyes, wet(new MeshStandardMaterial({ vertexColors: true })))];
  const poses = skin.morphTargetInfluences!;       // one set for all three (three gives an instanced mesh none)
  for (const m of parts) { m.morphTargetInfluences = poses; m.receiveShadow = true; }
  const root = new Group(); root.name = 'hare'; root.add(...parts); root.scale.setScalar(SIZE);
  root.traverse(castsNone);                        // it runs: a baked shadow would stay behind
  scene.add(root);
  const { x, z } = hareSpot(startZ), from = new Vector3(x, 0, z);
  hare = { root, poses, pose: poseIndex('hare'), from, boulders, patch: addShadow({ x: from.x, z: from.z, rx: .34, k: .75 }) };
}

/** the way out that keeps clear of the trunks and stones standing there now */
function wayOut({ from, boulders }: Hare): number {
  const room = (a: number) => {
    let gap = BERTH;
    for (let d = 1; d < RUN; d += .3) {
      const x = from.x + Math.sin(a) * d, z = from.z + Math.cos(a) * d;
      gap = Math.min(gap, gapAt(x, z), ...boulders.map(b => Math.hypot(b.x - x, b.z - z) - .58 * b.s));
    }
    return gap;
  };
  return HEADINGS.reduce((best, a) => room(a) > room(best) ? a : best);
}

/** m run, `t` s after the crouch */
function ran(t: number): number {
  if (t < PUSH) return PUSHED * (t / PUSH) ** 2;
  return PUSHED + LOPE * (t - PUSH) - (LOPE - START) * GETS_GOING * (1 - Math.exp((PUSH - t) / GETS_GOING));
}

export function updateHare(t: number, dt: number, camZ: number) {
  if (!hare) return;
  const { root, poses, pose, from, patch } = hare;
  if (camZ > from.z + BOLTS) bolted = -1;
  else {
    if (bolted < 0) heading = wayOut(hare);
    bolted = Math.max(0, bolted) + dt;
  }
  const down = smooth(Math.max(0, bolted) / CROUCH), way = ran(Math.max(0, bolted - CROUCH));
  root.visible = way < RUN;
  if (!root.visible) { moveShadow(patch, from.x, from.z, 0); return; }

  const weight: Record<string, number> = {};
  if (way > PUSHED) {
    const phase = SPRINGS + (way - PUSHED) / KEY, i = Math.floor(phase), k = phase - i;
    weight[`run${i % KEYS}`] = 1 - k; weight[`run${(i + 1) % KEYS}`] = k;
  } else {
    weight.look = smooth((from.z + NOTICES - camZ) / 2.2) * (1 - down);
    // an ear swings round at something, and back
    weight.ear = smooth(Math.max(0, Math.sin(t * .9 + 1) - .55) * 5) * (1 - down) * (1 - weight.look * .6);
    weight[`run${SPRINGS}`] = way / PUSHED;
    weight.crouch = down - way / PUSHED;
  }
  for (const [name, i] of Object.entries(pose)) poses[i] = weight[name] ?? 0;

  const dx = Math.sin(heading), dz = Math.cos(heading), x = from.x + dx * way, z = from.z + dz * way;
  root.position.set(x, surfaceY(x, z), z);
  // along the slope it runs on, or the feet sink at the track's edge
  const slope = Math.atan2(surfaceY(x + dx * .2, z + dz * .2) - surfaceY(x - dx * .2, z - dz * .2), .4);
  root.rotation.set(-slope * Math.min(1, way / PUSHED),SITS + (heading - SITS) * down, 0, 'YXZ');
  // quick shallow breaths while it sits
  const breath = way > 0 ? 0 : .012 * Math.sin(t * 7.5);
  root.scale.set(SIZE * (1 + breath), SIZE * (1 + breath * .4), SIZE);
  moveShadow(patch, x, z, .34);
}
