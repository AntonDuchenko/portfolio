import { Color, Group, type Material, MathUtils, Mesh, Vector3, type WebGLProgramParametersWithUniforms } from 'three';
import { camera } from '../camera/camera';
import { look } from '../theme/themes';
import { has, parts } from './assets';
import { addShadow } from './shadows';
import { castsNone } from './shadowMaps';
import { scene } from './stage';
import { surfaceY } from './terrain';

/* 1 April (the theme's `upsideDown`): the owl who says cuckoo (audio/cuckoo.ts) keeps house like one, in a Black
   Forest clock on a post before the bridge (scripts/assets/clock.py). It runs backwards: numerals, hand and all.
   Out of its doors she comes with the call, and once more to see who is there (owl.ts). */

// on the bank's dry edge, turned a little to the track; a phone held upright sees only what is close to the track
const AT = { x: camera.aspect < 1 ? -1.62 : -1.95, z: -88.3, turn: .22 } as const;
const ROOM = 1.15;                                  // m about it where nothing grows: its eaves reach .65
// m, as in clock.py
const PENDULUM = new Vector3(0, 1.11, .1), HAND = new Vector3(0, 1.53, .226), HINGE = new Vector3(.198, 1.806, .19);
/** where she stands: on the sill, and behind the shut doors */
const SILL = new Vector3(0, 1.8, .25), INSIDE = .3;
const SWING = .15, BEAT = .71;                       // rad; s a beat: a pendulum half a metre long
const TICK = Math.PI / 30;                           // rad a beat, backwards
const OPEN = 1.9;                                    // rad: past square; further, and the doors' corners are in the roof

/* The lantern beside it lights only the ground (waylights.ts), and the moon stands behind it: from afar the clock
   and she were black on black. So its light is added to them here, from where it hangs, low on the left. */
const LANTERN = new Color(1, .74, .52).multiplyScalar(1.7), FROM = new Vector3(-.62, -.12, .78).normalize();
/** adds the lantern's light to a material's shader; `near`: how much of it, 0…1 */
export function byLantern(sh: WebGLProgramParametersWithUniforms, near: { value: number } = { value: 1 }): void {
  Object.assign(sh.uniforms, { uLantern: { value: LANTERN }, uFrom: { value: FROM }, uNear: near });
  sh.fragmentShader = 'uniform vec3 uLantern, uFrom; uniform float uNear;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>
    totalEmissiveRadiance += diffuseColor.rgb * uLantern * uNear * (.12 + .88 * max(0., dot(normal, (viewMatrix * vec4(uFrom, 0.)).xyz)));`);
}
const lit = (m: Material): Material => { m.onBeforeCompile = sh => { byLantern(sh); }; return m; };

const clock = new Group(), pendulum = new Group(), hand = new Group(), doors = [-1, 1].map(s => ({ s, leaf: new Group() }));

/** the day's, and its model came */
export const clockStands = (): boolean => !!look.upsideDown && has('clock');
/** false where it stands, for whatever is strewn along the walk */
export const offTheClock = (x: number, z: number): boolean => !clockStands() || Math.hypot(x - AT.x, z - AT.z) > ROOM;

export function buildClock(): void {
  if (!clockStands()) return;
  const dress = (to: Group, name: string): void => { for (const p of parts('clock', name)) to.add(new Mesh(p.geometry, lit(p.material))); };
  dress(clock, 'clock'); dress(pendulum, 'clock_pendulum'); dress(hand, 'clock_minute');
  pendulum.position.copy(PENDULUM); hand.position.copy(HAND);
  for (const { s, leaf } of doors) { dress(leaf, s < 0 ? 'clock_door_l' : 'clock_door_r'); leaf.position.set(s * HINGE.x, HINGE.y, HINGE.z); }
  for (const part of [pendulum, hand, ...doors.map(d => d.leaf)]) { part.traverse(castsNone); clock.add(part); }
  clock.position.set(AT.x, surfaceY(AT.x, AT.z), AT.z); clock.rotation.y = AT.turn;
  clock.updateMatrixWorld(); scene.add(clock);
  addShadow({ x: AT.x, z: AT.z, rx: .3, k: .6 });
}

/** she on the sill: where, and which way she looks */
export const sill = (): { perch: Vector3; facing: number } => ({ perch: clock.localToWorld(SILL.clone()), facing: AT.turn });

/** `out`: 0 behind the shut doors … 1 on the sill. The doors fly open before her, and shut after. Returns how far
 *  back from the sill she is, m. */
export function updateClock(t: number, out: number): number {
  const beat = t / BEAT;
  pendulum.rotation.z = Math.sin(beat * Math.PI) * SWING;
  hand.rotation.z = Math.floor(beat + .5) * TICK;     // as the pendulum turns
  for (const { s, leaf } of doors) leaf.rotation.y = s * OPEN * MathUtils.smoothstep(out, 0, .5);
  return INSIDE * (1 - MathUtils.smoothstep(out, .25, 1));
}
