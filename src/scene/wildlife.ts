import type { Group, Object3D, Vector3 } from 'three';
import { GATE_Z } from '../config';
import { look } from '../theme/themes';
import { hash } from './evergreen';
import { fires } from './lights';
import { buildHare, updateHare } from './hare';
import { fireflyTex, fireTex, type GlowSprite, sprite } from './sprites';
import { scene } from './stage';
import { pathX, surfaceY } from './terrain';
import type { Item } from './undergrowth';

/* Whoever else is out at night:
   - a hare at the edge of the track (hare.ts);
   - eyes in the bushes, in pairs, blinking; they watch from afar and shut when one comes near;
   - moths round the two lanterns at the door (none where there are no fireflies: winter, spring).
   Glows go into the sprite batches. All of it follows from the time and
   where the visitor is, so a replay needs no reset; no draw from the layout's random stream. */

const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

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

/** After the facade (its lanterns), before the sprites are batched. Returns what of it is in the hall. */
export function buildWildlife(startZ: number, bushes: readonly Item[], boulders: readonly Item[], inside: Group): Object3D[] {
  buildEyes(startZ, bushes); buildMoths();
  return buildHare(startZ, boulders, inside);
}

export function updateWildlife(t: number, dt: number, camZ: number, inside: number) {
  updateHare(t, dt, camZ); updateEyes(t, camZ); updateMoths(t, inside);
}
