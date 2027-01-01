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
   the visitor is, so a replay needs no reset.
   On St Valentine's they are a pair, and told apart the way real ones are. The doe is a little
   heavier and turns brown in spring some two weeks before the buck, the back first (Flux 1970,
   mountain hares): he is still all white. And it is the doe who boxes, to keep a suitor in his
   place (Holley & Greenwood 1984, brown hares). */

/** m of open ground round it (app.ts keeps the stones and plants out) */
const HARE_ROOM = look.sweethearts ? 1.4 : 1.1, SIGHT = 5;
const HARE_AT = 25;                                 // m into the walk
const NOTICES = look.sweethearts ? 11 : 17, BOLTS = 9;   // m between it and the visitor (the pair is busy with each other)
const SITS = -1.75, SIZE = 1.12;                    // rad: side-on to the visitor; a big one

/* The run goes by distance, not by time: a pose for every eighth of a stride (hare.py `LOPE`),
   made so that the feet on the ground move back by just what the body moves on. From footage of
   a brown hare: 2.4 strides a second, each about its own length — the first ones slower. */
const KEYS = 8, KEY = SIZE / KEYS;                  // m the body moves on from pose to pose
const CROUCH = .18, PUSH = .2, PUSHED = KEY * 1.02; // s, s, m: the hind feet stay where it sat
const SPRINGS = 2;                                  // the pose that push ends in
const START = 2 * PUSHED / PUSH, LOPE = 2.7, GETS_GOING = .7;   // m/s, m/s, s
const RUN = 13;                                     // m, by then it is out of sight
const HEADINGS = [-2.15, -2.05, -2.25, -1.95, -2.35, -1.85, -2.45,   // rad: ahead and across, the first the best
  -2.1, -2.2, -2, -2.3, -1.9, -2.4, -2.5, -2.55, -2.6, -2.65];      // and between them, when none of those is clear
const BERTH = .5;                                   // m between it and a trunk or a stone

/* The pair sits nose to nose until she is up and boxes him, as the visitor comes: by distance, for
   bouts by the clock fell where they were too far or already looking round. He has his back to the
   way out: he lets her pass, turns about in a hop and runs after her — level with her, the two
   were one shape with four ears. */
const APART = .25, NEARER = .1;                     // m from the middle; m to the visitor, out of her way
const LATE = .5, TURNS = .4, HOP = .13;             // s, s, m
const DOE = 1.06, SHED = .95;                       // her size; how far her white coat has gone
const SPARS = 19, BLOWS = 4.5;                      // m between them and the visitor; a second
const LEANS = .13;                                  // rad: she at him, he away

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
  // the spring coat comes through on the back and the nape first, ragged at the flanks
  // (not on the folded hocks: they are turned up too, and made two brown bars across the legs as it ran)
  float winter = WINTER * (1. - uShed * smoothstep(.2, .5, dot(normalize(vUpright), vec3(0., .78, -.62)) + (tuft - .5) * .7) * smoothstep(.1, .17, vRest.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.6, .63, .68), winter * vFur.y);
  // agouti: grey at the root, the coat's colour above, black at the tip of every third hair
  float grey = dot(diffuseColor.rgb, vec3(.33));
  vec3 hair = mix(vec3(grey * .75), mix(vec3(grey), diffuseColor.rgb, .76) * 1.2,   // night takes the red out
    smoothstep(.1, .45, h));
  hair *= 1. - (1. - winter) * .75 * mix(step(.62, one), .38, away) * smoothstep(.55, .8, h);
  // little light at the roots; snow-white hair passes it on
  diffuseColor.rgb = hair * (.78 + .44 * tuft) * mix(1., .72 + .56 * broad, 1. - winter) * mix(.5 + .35 * winter, 1., smoothstep(0., .7, h)) * NIGHT;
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
uniform float uShed;
float furHash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float fur3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(furHash(i), furHash(i + vec3(1,0,0)), f.x), mix(furHash(i + vec3(0,1,0)), furHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(furHash(i + vec3(0,0,1)), furHash(i + vec3(1,0,1)), f.x), mix(furHash(i + vec3(0,1,1)), furHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

function fur(shells: boolean, shed: number) {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: shells, depthWrite: !shells });
  const defs = `#define LONGEST ${LONGEST}\n#define HAIR ${HAIR}\n#define WINTER ${look.snow ? '1.' : '0.'}\n#define NIGHT vec3(.8, .8, .82)\n${shells ? '#define HAS_SHELLS\n' : ''}`
    + `#define SHELL_H ${shells ? `(float(gl_InstanceID + 1) / ${SHELLS}.)` : '0.'}\n`;
  m.customProgramCacheKey = () => `fur${shells}`;
  m.onBeforeCompile = sh => {
    sh.uniforms.uShed = { value: shed };
    sh.vertexShader = defs + 'varying vec3 vFur, vRest, vUpright;\n' + sh.vertexShader.replace('#include <morphtarget_vertex>', GROW);
    sh.fragmentShader = defs + litAsCoat(sh.fragmentShader).replace('#include <color_fragment>', HAIRS).replace('void main() {', NOISE + '\nvoid main() {');
  };
  return m;
}

interface Seat {
  from: Vector3; sits: number; size: number; shed: number;
  /** s after the first one; s before it is off; m it leaps meanwhile, turning */
  late: number; crouch: number; hop: number;
  /** −1: mirrored, so that it looks round over its other shoulder */
  hand: 1 | -1;
}
interface Hare extends Seat { root: Group; poses: number[]; patch: number }
const hares: Hare[] = [];
let pose: Record<string, number> = {}, boulders: readonly Item[] = [], bolted = -1, heading = 0;

/** false where a stone or a flower would stand in the hare, or in spring, when there is a nest to see,
 *  within SIGHT m before it on the visitor's line of sight */
export function offTheHare(startZ: number): (x: number, z: number) => boolean {
  const at = hareSpot(startZ), sight = look.blossom ? SIGHT : 0;
  return (x, z) => {
    const s = Math.min(Math.max(z - at.z, 0), sight);   // the line leaves it towards the track, a metre in 6
    return Math.hypot(x - at.x + s / 6, z - at.z - s) > HARE_ROOM;
  };
}

/** where it sits (the pair: the middle between them) */
export function hareSpot(startZ: number) { const z = startZ - HARE_AT; return { x: pathX(z) + 1.6, z }; }

function seats(startZ: number): Seat[] {
  const { x, z } = hareSpot(startZ), alone: Seat = { from: new Vector3(x, 0, z), sits: SITS, size: SIZE, shed: 0, late: 0, crouch: CROUCH, hop: 0, hand: 1 };
  if (!look.sweethearts) return [alone];
  return [{ ...alone, from: new Vector3(x + APART, 0, z), size: SIZE * DOE, shed: SHED },
    { ...alone, from: new Vector3(x - APART, 0, z + NEARER), sits: -SITS - 2 * Math.PI, late: LATE, crouch: TURNS, hop: HOP, hand: -1 }];   // −2π: he turns away from the visitor
}

export function buildHare(startZ: number, stones: readonly Item[]) {
  const body = animalPart('hare'), eyes = animalPart('hare_eyes');
  if (!body || !eyes) return;
  pose = poseIndex('hare'); boulders = stones;
  const gloss = wet(new MeshStandardMaterial({ vertexColors: true }));
  for (const seat of seats(startZ)) hares.push(standing(seat, new InstancedMesh(body, fur(true, seat.shed), SHELLS), new Mesh(body, fur(false, seat.shed)), new Mesh(eyes, gloss)));
}

function standing(seat: Seat, coat: InstancedMesh, skin: Mesh, eyes: Mesh): Hare {
  const still = new Matrix4();
  coat.instanceMatrix.setUsage(DynamicDrawUsage);
  for (let i = 0; i < SHELLS; i++) coat.setMatrixAt(i, still);
  coat.frustumCulled = false;
  const parts = [skin, coat, eyes], poses = skin.morphTargetInfluences ?? [];   // one set for all three (three gives an instanced mesh none)
  for (const m of parts) { m.morphTargetInfluences = poses; m.receiveShadow = true; }
  const root = new Group(); root.name = 'hare'; root.add(...parts);
  root.traverse(castsNone);                        // it runs: a baked shadow would stay behind
  scene.add(root);
  return { ...seat, root, poses, patch: addShadow({ x: seat.from.x, z: seat.from.z, rx: .34, k: .75 }) };
}

/** the way out that keeps clear of the trunks and stones standing there now (the pair: for both, side by side) */
function wayOut(): number {
  const room = (a: number) => {
    let gap = BERTH;
    for (const { from } of hares) for (let d = 1; d < RUN; d += .3) {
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
  const first = hares[0];
  if (!first) return;
  if (camZ > first.from.z + BOLTS) bolted = -1;
  else {
    if (bolted < 0) heading = wayOut();
    bolted = Math.max(0, bolted) + dt;
  }
  const spar = hares.length > 1 ? smooth((first.from.z + SPARS - camZ) / .6) : 0;
  for (const hare of hares) moveHare(hare, hare === first ? t : t + 2.3, camZ, spar);   // their ears don't twitch as one
}

/** `spar`, 0…1: up on the hind legs, boxing */
function moveHare({ root, poses, from, sits, size, late, crouch, hop, hand, patch }: Hare, t: number, camZ: number, spar: number) {
  const off = Math.max(0, bolted - late), down = smooth(off / crouch), way = ran(Math.max(0, off - crouch));
  root.visible = way < RUN;
  if (!root.visible) { moveShadow(patch, from.x, from.z, 0); return; }

  const weight: Record<string, number> = {}, his = hop > 0;
  let boxing = 0;
  if (way > PUSHED) {
    const phase = SPRINGS + (way - PUSHED) / (KEY * size / SIZE), i = Math.floor(phase), k = phase - i;
    weight[`run${i % KEYS}`] = 1 - k; weight[`run${(i + 1) % KEYS}`] = k;
  } else {
    weight.look = smooth((from.z + NOTICES - camZ) / 2.2) * (1 - down);
    // an ear swings round at something, and back
    weight.ear = smooth(Math.max(0, Math.sin(t * .9 + 1) - .55) * 5) * (1 - down) * (1 - weight.look * .6);
    weight[`run${SPRINGS}`] = way / PUSHED;
    weight.crouch = down - way / PUSHED;
    // she strikes, left and right; he only keeps his paws up
    boxing = spar * (1 - down) * (1 - weight.look); weight.ear *= 1 - boxing;
    const blow = .5 + (his ? .2 : .5) * Math.sin(t * BLOWS * 2 * Math.PI);
    weight.boxl = boxing * blow; weight.boxr = boxing * (1 - blow);
  }
  for (const [name, i] of Object.entries(pose)) poses[i] = weight[name] ?? 0;

  const dx = Math.sin(heading), dz = Math.cos(heading), x = from.x + dx * way, z = from.z + dz * way;
  root.position.set(x, surfaceY(x, z) + hop * Math.sin(Math.PI * down), z);
  // along the slope it runs on, or the feet sink at the track's edge
  const slope = Math.atan2(surfaceY(x + dx * .2, z + dz * .2) - surfaceY(x - dx * .2, z - dz * .2), .4);
  root.rotation.set(-slope * Math.min(1, way / PUSHED) + boxing * (his ? -LEANS : LEANS), sits + (heading - sits) * down, 0, 'YXZ');
  // quick shallow breaths while it sits
  const breath = way > 0 ? 0 : .012 * Math.sin(t * 7.5);
  root.scale.set(hand * size * (1 + breath), size * (1 + breath * .4), size);
  moveShadow(patch, x, z, .34);
}
