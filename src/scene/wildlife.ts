import { Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { GATE_Z } from '../config';
import { look } from '../theme/themes';
import { hash } from './evergreen';
import { fires } from './lights';
import { castsNone } from './shadowMaps';
import { type Blob, blobs, type Triple } from './shapes';
import { fireflyTex, fireTex, type GlowSprite, sprite } from './sprites';
import { scene } from './stage';
import { pathX, surfaceY } from './terrain';
import type { Item } from './undergrowth';

/* Whoever else is out at night:
   - a hare at the edge of the track, who bolts across it into the dark (white in winter);
   - eyes in the bushes, in pairs, blinking; they watch from afar and shut when one comes near;
   - moths round the two lanterns at the door (none in winter).
   Glows go into the sprite batches, the hare is one mesh. All of it follows from the time and
   where the visitor is, so a replay needs no reset; no draw from the layout's random stream. */

const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const pair = (make: (s: number) => Blob): Blob[] => [make(-1), make(1)];

/* ── the hare ──────────────────────────────────────────────────────── */
const HARE_AT = 25;                                 // m into the walk
const BOLTS = 8.5;                                  // m between it and the visitor
const RUN = 2.1, LEAPS = 7, LEAP_H = .3;            // s; over the run; m
const HARE_SIZE = 1.3;                              // a big one: seen from 8 m
const FUR: Triple = look.snow ? [.55, .58, .64] : [.17, .115, .07], WHITE: Triple = [.6, .58, .55], TIP: Triple = [.03, .025, .02];
const HARE: Blob[] = [
  { r: [.085, .1, .17], at: [0, .14, .02], turn: [-.25, 0, 0], colour: FUR, speckle: .25 },
  { r: [.095, .115, .115], at: [0, .125, -.09], colour: FUR, speckle: .25 },
  { r: [.052, .058, .078], at: [0, .27, .17], turn: [.25, 0, 0], colour: FUR, speckle: .25 },
  ...pair(s => ({ r: [.017, .09, .026], at: [s * .026, .385, .115], turn: [-.3, 0, -s * .14], colour: FUR })),
  ...pair(s => ({ r: [.012, .025, .02], at: [s * .036, .462, .09], turn: [-.3, 0, -s * .14], colour: TIP })),
  { r: [.036, .038, .036], at: [0, .15, -.205], colour: WHITE },
  ...pair(s => ({ r: [.022, .075, .026], at: [s * .04, .06, .12], colour: FUR })),
  ...pair(s => ({ r: [.028, .024, .08], at: [s * .065, .02, -.06], colour: FUR })),
  ...pair(s => ({ r: [.008, .01, .01], at: [s * .046, .285, .195], colour: TIP }))
];
let hare: { mesh: Mesh; from: Vector3; to: Vector3 } | null = null, bolted = -1;

function buildHare(startZ: number) {
  const mesh = new Mesh(blobs(HARE), new MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  mesh.scale.setScalar(HARE_SIZE);
  castsNone(mesh);                                 // it runs: a baked shadow would stay behind
  scene.add(mesh);
  const z = startZ - HARE_AT;
  hare = { mesh, from: new Vector3(pathX(z) + 1.75, 0, z), to: new Vector3(pathX(z) - 9, 0, z - 5.5) };
}

function updateHare(dt: number, camZ: number) {
  if (!hare) return;
  const { mesh, from, to } = hare;
  bolted = camZ > from.z + BOLTS ? -1 : Math.max(0, bolted) + dt;
  const u = Math.max(0, bolted) / RUN;
  mesh.visible = u < 1;
  if (!mesh.visible) return;
  const leap = u * LEAPS % 1, up = u > 0 ? Math.sin(Math.PI * leap) : 0;
  mesh.position.lerpVectors(from, to, u);
  mesh.position.y = surfaceY(mesh.position.x, mesh.position.z) + up * LEAP_H;
  // sitting, it faces along the path; running, where it runs, nose up on the way up
  mesh.rotation.set(u > 0 ? -.5 * Math.cos(Math.PI * leap) : 0, u > 0 ? Math.atan2(to.x - from.x, to.z - from.z) : -2.2, 0, 'YXZ');
  mesh.scale.set(HARE_SIZE, HARE_SIZE, HARE_SIZE * (1 + .22 * up));
}

/* ── eyes in the dark ──────────────────────────────────────────────── */
const EVERY = 6, SEEN_FROM = 26, SHUT_AT = 8;     // m between the pairs along the walk; m to the visitor
const REACH = 7.5;                                  // m from the track: further out the mist takes them
const LEAVES_R = .93, LEAVES_H = .72;               // m, a bush of size 1: just outside its leaves, mid-height
const watchers: { eyes: GlowSprite[]; z: number; ph: number }[] = [];

/** on the side of the bush that faces a visitor 12 m before it */
function buildEyes(startZ: number, bushes: readonly Item[]) {
  const near = bushes.filter(b => b.z < startZ - 14 && b.z > GATE_Z + 14 && Math.abs(b.x - pathX(b.z)) < REACH).sort((a, b) => b.z - a.z);
  let next = Infinity;
  for (const { x, z, s } of near) {
    if (z > next) continue;
    next = z - EVERY;
    const i = watchers.length, a = Math.atan2(pathX(z + 12) - x, 12), r = LEAVES_R * s;
    const eyes = [-1, 1].map(k => {
      const sp = sprite(fireflyTex, .1, 0);
      sp.position.set(x + Math.sin(a) * r + k * .065, surfaceY(x, z) + LEAVES_H * s * (.8 + .4 * hash(i + 320)), z + Math.cos(a) * r);
      scene.add(sp); return sp;
    });
    watchers.push({ eyes, z, ph: hash(i + 330) * 5 });
  }
}

function updateEyes(t: number, camZ: number) {
  for (const { eyes, z, ph } of watchers) {
    const d = camZ - z, b = (t + ph) % 4.1;
    const open = smooth((SEEN_FROM - d) / 6) * smooth((d - SHUT_AT) / .5) * (b < .16 || (b > .4 && b < .52) ? 0 : 1);
    for (const e of eyes) { e.material.opacity = open; e.scale.set(e.userData.base, e.userData.base * (.25 + .75 * open), 1); }
  }
}

/* ── moths ─────────────────────────────────────────────────────────── */
const PER_LAMP = 4;
const moths: { sp: GlowSprite; lamp: Vector3; k: number }[] = [];

function buildMoths() {
  if (look.noFireflies) return;
  const lamps = fires.filter(f => f.outside && f.shadow).flatMap(f => f.light ? [f.light.position] : []);   // the pair at the door
  lamps.forEach((lamp, l) => {
    for (let i = 0; i < PER_LAMP; i++) { const sp = sprite(fireTex, .035, .8); scene.add(sp); moths.push({ sp, lamp, k: l * PER_LAMP + i }); }
  });
}

function updateMoths(t: number, inside: number) {
  for (const { sp, lamp, k } of moths) {
    // round the light, never on a circle: three sines out of step, and a flutter
    const a = t * (1.9 + hash(k + 400) * 1.6) * (k % 2 ? 1 : -1) + k * 1.7, r = .3 + .13 * Math.sin(t * 2.3 + k * 2.1);
    sp.position.set(lamp.x + Math.cos(a) * r, lamp.y + .16 * Math.sin(t * 3.1 + k) + .03 * Math.sin(t * 23 + k * 5), lamp.z + .1 + Math.abs(Math.sin(a)) * r);
    sp.material.opacity = (.55 + .35 * Math.sin(t * 31 + k * 3)) * (1 - inside);
  }
}

/** After the facade (its lanterns), before the sprites are batched. */
export function buildWildlife(startZ: number, bushes: readonly Item[]) { buildHare(startZ); buildEyes(startZ, bushes); buildMoths(); }

export function updateWildlife(t: number, dt: number, camZ: number, inside: number) {
  updateHare(dt, camZ); updateEyes(t, camZ); updateMoths(t, inside);
}
