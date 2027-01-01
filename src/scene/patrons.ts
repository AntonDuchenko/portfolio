import { type Bone, type Group, MeshStandardMaterial, type Object3D, Quaternion, SkinnedMesh, Vector3 } from 'three';
import { camera } from '../camera/camera';
import { D, FLOOR_Y } from '../config';
import { loadExtra } from '../loaders/gltf';
import { aim } from '../rig';
import { look } from '../theme/themes';
import { addShadow } from './shadows';
import { prop } from './tavern';

/* The people in the hall. Music played behind the door, and it opened on an empty room.
   Now the innkeeper wipes his counter, three guests sit at the far ends of the tables, facing
   the door (the table hides their short legs), and a wizard on a bar stool. Nobody may come
   between the camera and the poster (it is DOM, always on top): |x| stays over .52. They look
   at their mugs or at each other until the door opens; then heads turn to the visitor one
   after another, a mug goes up, a hand waves, the keeper nods.

   Models: scripts/assets/patrons.mjs — a pose baked into each skeleton, one draw call each, no
   clips. All motion is laid on that pose here, a function of time. Like everything in the
   room they are drawn from the moment the door opens. */

type Act = 'toast' | 'wave' | 'nod' | 'wipe';
interface Seat {
  who: string; x: number; d: number;
  /** turned from the door, rad (+ to the right of the frame) */
  turn: number;
  /** rad the head is turned further, to a companion, until the visitor is noticed; default: it wanders */
  gaze?: number;
  act: Act;
  /** s after the door starts to open: when the head comes up */
  notices: number;
  /** m his seat, or what he stands on, is above the floor; default: SEAT_LIFT */
  lift?: number;
}
const SIZE = .54;                                    // the pack's people are 3.2 tall
const SEAT_LIFT = .12;                               // m: their shoulders clear the table top
const SEATS: readonly Seat[] = [
  { who: 'hunter', x: 2, d: 4.98, turn: -.25, act: 'toast', notices: 1.1 },
  { who: 'elder', x: -2.05, d: 11.2, turn: .15, act: 'nod', notices: 2.3 },
  { who: 'redhead', x: 2.02, d: 9.4, turn: -.2, act: 'wave', notices: 1.6 },
  { who: 'wizard', x: 1.5, d: 11.5, turn: -.15, act: 'nod', notices: 2.1, lift: .46 },   // on the bar's own stool
  { who: 'keeper', x: -1.3, d: 12.75, turn: .1, act: 'wipe', notices: 1.9, lift: .32 }     // the counter is 1.09 high
];
// St Valentine's: two of them share the far end of the right front table — theirs are the shadows
// in the window beside the door (windows.ts) — and have eyes only for each other (his face clears the door's leaf
// 2.75 s in). A phone held upright shows of that table only her: there they sit at the one behind
// it, and the wizard, whose hat stood on her head, takes his usual place in front.
const UPRIGHT = camera.aspect < 1;
export const COUPLE_D = UPRIGHT ? 9.35 : 4.95;
const PAIR: Partial<Record<string, Partial<Seat>>> = {
  redhead: { x: 1.42, d: COUPLE_D, turn: .6, gaze: 0, act: 'nod', notices: 3.6 },
  hunter: { x: 2.26, d: COUPLE_D, turn: -.85, gaze: -.4, notices: 3.2 },
  ...(UPRIGHT && { wizard: { x: 2, d: 4.98, turn: -.25, lift: SEAT_LIFT } })
};

/** a bone and the pose it was built with */
interface Joint { bone: Bone; rest: Quaternion }
interface Person {
  seat: Seat; root: Object3D;
  torso: Joint; neck: Joint; head: Joint;
  /** the right arm: resting on the table, and raised */
  arm: { upper: Joint; lower: Joint; raised: [Quaternion, Quaternion] };
}
const people: Person[] = [];
let models: Object3D | null = null;

/** without the file nobody sits there */
export async function loadPatrons(needed: Promise<unknown>) { models = await loadExtra('models/patrons.glb', needed); }

const Y = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);

function seatPerson(seat: Seat, material: MeshStandardMaterial): Person {
  const root = models?.getObjectByName(seat.who);
  if (!root) throw new Error(`patron ${seat.who} not found`);
  // three takes the dots out of names and numbers the repeated ones: UpperArm.R → UpperArmR_2
  const bones = new Map<string, Bone>();
  root.traverse(o => {
    if ((o as Partial<Bone>).isBone) bones.set(o.name.replace(/_\d+$/, ''), o as Bone);
    if (o instanceof SkinnedMesh) { o.material = material; o.frustumCulled = false; }
  });
  const bone = (n: string) => { const b = bones.get(n); if (!b) throw new Error(`patron ${seat.who}: no bone ${n}`); return b; };
  const joint = (n: string): Joint => ({ bone: bone(n), rest: bone(n).quaternion.clone() });
  root.scale.setScalar(SIZE);
  root.rotation.set(0, seat.turn, 0);
  root.position.set(seat.x, FLOOR_Y + (seat.lift ?? SEAT_LIFT), D(seat.d));

  const upper = bone('UpperArmR'), lower = bone('LowerArmR'), fist = bone('FistR');
  // out to their right (−x), clear of the face
  aim(root, upper, lower, seat.act === 'wave' ? [-1, .1, .3] : [-1, .05, .55]); aim(root, lower, fist, seat.act === 'wave' ? [-.25, 1, .15] : [-.1, .8, .6]);
  const raised: [Quaternion, Quaternion] = [upper.quaternion.clone(), lower.quaternion.clone()];
  // both hands lie on the table (the keeper's right one is on the counter)
  aim(root, upper, lower, [-.3, -.75, .6]); aim(root, lower, fist, [.45, -.1, .9]);
  if (seat.act !== 'wipe') {
    aim(root, bone('UpperArmL'), bone('LowerArmL'), [.35, -.75, .55]); aim(root, bone('LowerArmL'), bone('FistL'), [-.6, -.1, .8]);
  }
  return { seat, root, torso: joint('Torso'), neck: joint('Neck'), head: joint('Head'), arm: { upper: joint('UpperArmR'), lower: joint('LowerArmR'), raised } };
}

/** Seats everybody in the room. Returns what must stay out of its static batch. */
export function buildPatrons(inside: Group): Object3D[] {
  if (!models) return [];
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: .95 });
  const seats = look.sweethearts ? SEATS.map(s => ({ ...s, ...PAIR[s.who] })) : SEATS;
  for (const seat of seats) {
    const p = seatPerson(seat, material);
    inside.add(p.root); people.push(p);
    addShadow({ x: seat.x, z: D(seat.d), rx: .42, k: .5, y: FLOOR_Y });
    if (seat.lift === undefined) prop('Stool', seat.x, FLOOR_Y, D(seat.d), seat.d, inside).scale.y = .5;     // under them: the pack's legs are short
    if (seat.act === 'toast') holdMug(p);
  }
  return people.map(p => p.root);
}

/** a mug in the right hand, upright when it is raised */
function holdMug({ root, arm: { upper, lower, raised } }: Person) {
  const fist = lower.bone.children[0], mug = prop('Mug', 0, 0, 0, Math.PI, root);
  upper.bone.quaternion.copy(raised[0]); lower.bone.quaternion.copy(raised[1]);
  root.updateMatrixWorld(true);
  const at = (o: Object3D) => root.worldToLocal(o.getWorldPosition(new Vector3()));
  const hand = at(fist), along = hand.clone().sub(at(lower.bone)).normalize();
  mug.position.copy(hand).addScaledVector(along, .2).add(new Vector3(0, -.08, .16));   // in front of the fist
  mug.scale.setScalar(1.15 / SIZE);
  root.updateMatrixWorld(true);
  fist.attach(mug);
  upper.bone.quaternion.copy(upper.rest); lower.bone.quaternion.copy(lower.rest);
}

const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const q = new Quaternion();
const lay = (j: Joint, axis: Vector3, angle: number, onRest = true) =>
  (onRest ? j.bone.quaternion.copy(j.rest) : j.bone.quaternion).multiply(q.setFromAxisAngle(axis, angle));

let openedAt = 0;
export function updatePatrons(t: number, doorAngle: number) {
  if (!doorAngle) { openedAt = t; return; }          // shut: nobody sees them; a replay starts over
  const since = t - openedAt;
  people.forEach(({ seat, torso, neck, head, arm }, i) => {
    const seen = smooth((since - seat.notices) / .7), own = i * 2.1;
    lay(torso, X, Math.sin(t * 1.5 + own) * .025);                                   // breath
    lay(neck, Y, (1 - seen) * (seat.gaze === undefined ? .35 * Math.sin(t * .5 + own) + .25 * (seat.x > 0 ? 1 : -1) : seat.gaze + .05 * Math.sin(t * .5 + own)) - seen * seat.turn * .8);
    // eyes down on the mug, then up; the nod is a dip a moment later
    const nod = seat.act === 'nod' || seat.act === 'wipe' ? Math.sin(Math.PI * smooth((since - seat.notices - .8) / .8)) * .3 : 0;
    lay(head, X, (1 - seen) * .22 + nod + Math.sin(t * .9 + own) * .02);
    lay(head, Z, Math.sin(t * .37 + own) * .04, false);
    if (seat.act === 'toast' || seat.act === 'wave') {
      const up = smooth((since - seat.notices - .35) / .6);
      arm.upper.bone.quaternion.slerpQuaternions(arm.upper.rest, arm.raised[0], up);
      arm.lower.bone.quaternion.slerpQuaternions(arm.lower.rest, arm.raised[1], up);
      if (seat.act === 'wave') lay(arm.lower, Z, Math.sin(t * 9) * .35 * up, false);
    } else if (seat.act === 'wipe') {
      lay(arm.upper, Y, Math.sin(t * 4.2) * .22 * (1 - seen));                         // the cloth goes round until he looks up
    }
  });
}
