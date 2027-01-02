import { type Bone, type Group, Mesh, MeshStandardMaterial, type Object3D, Quaternion, SkinnedMesh, Vector3 } from 'three';
import { camera } from '../camera/camera';
import { D, FLOOR_Y } from '../config';
import { loadExtra } from '../loaders/gltf';
import { has, parts } from './assets';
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

type Act = 'toast' | 'wave' | 'nod' | 'wipe' | 'tap';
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
  /** sits on the ceiling (hall.ts): x is turned over with it */
  up?: boolean;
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
// On St Valentine's and at Easter two of them share the far end of the right front table. His face clears
// the door's leaf 2.75 s in. A phone held upright shows of that table only her: there they sit at the
// one behind it, and the wizard, whose hat stood on her head, takes his usual place in front.
const UPRIGHT = camera.aspect < 1;
// On 1 April that one is on the ceiling (hall.ts).
export const COUPLE_D = UPRIGHT && !look.upsideDown ? 9.35 : 4.95;
type Changes = Partial<Record<string, Partial<Seat>>>;
const TOGETHER: Changes = UPRIGHT ? { wizard: { x: 2, d: 4.98, turn: -.25, lift: SEAT_LIFT } } : {};
/** St Valentine's: theirs are the shadows in the window beside the door (windows.ts), and they have
 *  eyes only for each other */
const PAIR: Changes = {
  ...TOGETHER,
  redhead: { x: 1.42, d: COUPLE_D, turn: .6, gaze: 0, act: 'nod', notices: 3.6 },
  hunter: { x: 2.26, d: COUPLE_D, turn: -.85, gaze: -.4, notices: 3.2 }
};
/** Easter: they tap eggs, end to end, and whose cracks has lost (a game known since the Middle Ages,
 *  played all over Europe). She holds hers still, he strikes. */
const TAPPING: Changes = {
  ...TOGETHER,
  redhead: { x: 1.52, d: COUPLE_D, turn: .85, gaze: 0, act: 'tap', notices: 4.1 },
  hunter: { x: 2.3, d: COUPLE_D, turn: -.6, gaze: -.4, act: 'tap', notices: 3.9 }
};
/** 1 April: she sits at the table on the ceiling and waves, the hare keeps the bar (hare.ts) and the keeper is a guest */
const TOPSY_TURVY: Changes = {
  redhead: { x: -2.02, turn: .2, up: true },
  keeper: { x: -2, d: 4.75, turn: .3, act: 'toast', notices: 1.3, lift: undefined }   // on a stool like the rest
};
/** where the two eggs meet: over the table's end, below their faces, in the room's space */
const MEET = new Vector3(1.85, FLOOR_Y + .99, D(COUPLE_D));
/** m: an egg's length; from the wrist to the middle of the fist; from there to the egg's end, which looks
 *  out sideways, whichever way the arm comes. Both arms get there (.5 m from the shoulder): farther off
 *  the egg hung before the fist */
const EGG_H = .13, PALM = .09, OUT = .155;

/** a bone and the pose it was built with */
interface Joint { bone: Bone; rest: Quaternion }
interface Person {
  seat: Seat; root: Object3D;
  torso: Joint; neck: Joint; head: Joint;
  /** the right arm: at rest (on the table; an egg in it, drawn back), and raised */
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
  let raised: [Quaternion, Quaternion] = [upper.quaternion.clone(), lower.quaternion.clone()];
  // both hands lie on the table (the keeper's right one is on the counter)
  aim(root, upper, lower, [-.3, -.75, .6]); aim(root, lower, fist, [.45, -.1, .9]);
  if (seat.act !== 'wipe') {
    aim(root, bone('UpperArmL'), bone('LowerArmL'), [.35, -.75, .55]); aim(root, bone('LowerArmL'), bone('FistL'), [-.6, -.1, .8]);
  }
  if (seat.act === 'tap') raised = tapArm(seat, root, [upper, lower, fist]);
  return { seat, root, torso: joint('Torso'), neck: joint('Neck'), head: joint('Head'), arm: { upper: joint('UpperArmR'), lower: joint('LowerArmR'), raised } };
}

/** where a bone is, in the person's own space */
const within = (root: Object3D, bone: Bone) => root.worldToLocal(bone.getWorldPosition(new Vector3()));

/** turns the arm so that its wrist comes to `at` (the person's own space), the elbow low and out */
function reach(root: Object3D, [upper, lower, fist]: readonly [Bone, Bone, Bone], at: Vector3) {
  root.updateMatrixWorld(true);
  const shoulder = within(root, upper), elbow = within(root, lower), a = shoulder.distanceTo(elbow), b = elbow.distanceTo(within(root, fist));
  const way = at.clone().sub(shoulder), far = Math.min(way.length(), (a + b) * .98); way.normalize();
  const along = (a * a + far * far - b * b) / (2 * a * far), low = new Vector3(-.6, -1, 0);
  low.addScaledVector(way, -low.dot(way)).normalize();
  const bent = way.clone().multiplyScalar(along).addScaledVector(low, Math.sqrt(Math.max(0, 1 - along * along)));
  aim(root, upper, lower, bent.toArray());
  aim(root, lower, fist, way.multiplyScalar(far).addScaledVector(bent, -a).toArray());
}

/** the right arm of one who taps eggs: the egg in its fist, end to end with the other's, then drawn back */
function tapArm(seat: Seat, root: Object3D, arm: readonly [Bone, Bone, Bone]): [Quaternion, Quaternion] {
  const [upper, lower, fist] = arm, side = Math.sign(seat.x - MEET.x), strikes = side > 0;
  const to = (x: number, y: number) => root.worldToLocal(MEET.clone().add(new Vector3(side * x, y, 0)));
  /** brings the middle of the fist there: the wrist as far behind it as the forearm then points */
  const hold = (x: number, y: number) => {
    const along = new Vector3();
    for (let i = 0; i < 3; i++) {
      reach(root, arm, to(x, y).addScaledVector(along, -PALM / SIZE)); root.updateMatrixWorld(true);
      along.copy(within(root, fist)).sub(within(root, lower)).normalize();
    }
  };
  hold(OUT, 0);
  const raised: [Quaternion, Quaternion] = [upper.quaternion.clone(), lower.quaternion.clone()];
  const held = parts('easter', strikes ? 'held_0' : 'held_1')[0], egg = new Mesh(held.geometry, held.material);
  egg.position.copy(to(EGG_H, 0)); egg.quaternion.copy(root.quaternion).invert().multiply(new Quaternion().setFromAxisAngle(Z, side * Math.PI / 2)); egg.scale.setScalar(EGG_H / .1 / SIZE);   // the model's is 10 cm
  root.add(egg); root.updateMatrixWorld(true); fist.attach(egg);
  if (strikes) hold(OUT + .1, .04); else hold(OUT + .01, 0);
  return raised;
}

/** Seats everybody in the room. Returns what must stay out of its static batch. */
export function buildPatrons(inside: Group, ceiling: Group): Object3D[] {
  if (!models) return [];
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: .95 });
  const changes = look.upsideDown ? TOPSY_TURVY : look.sweethearts ? PAIR : look.eggs && has('easter') ? TAPPING : {}, seats = SEATS.map(s => ({ ...s, ...changes[s.who] }));
  for (const seat of seats) {
    const p = seatPerson(seat, material), room = seat.up ? ceiling : inside;
    room.add(p.root); people.push(p);
    if (!seat.up) addShadow({ x: seat.x, z: D(seat.d), rx: .42, k: .5, y: FLOOR_Y });
    if (seat.lift === undefined) prop('Stool', seat.x, FLOOR_Y, D(seat.d), seat.d, room).scale.y = .5;     // under them: the pack's legs are short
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

/** 0: the eggs apart, 1: end to end. On a wide screen the two are in the frame from 2.8 to 3.4 s after the
 *  door starts to open: a tap falls into it (2.9) and the next one just after; then they see the visitor */
const TAP = .62;                                     // s from tap to tap
const tap = (since: number) => { const s = since < 6 * TAP ? since % TAP : 0; return smooth((s - .24) / .16) - smooth((s - .46) / .16); };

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
    if (seat.act !== 'nod' && seat.act !== 'wipe') {
      const up = seat.act === 'tap' ? tap(since) : smooth((since - seat.notices - .35) / .6);
      arm.upper.bone.quaternion.slerpQuaternions(arm.upper.rest, arm.raised[0], up);
      arm.lower.bone.quaternion.slerpQuaternions(arm.lower.rest, arm.raised[1], up);
      if (seat.act === 'wave') lay(arm.lower, Z, Math.sin(t * 9) * .35 * up, false);
    } else if (seat.act === 'wipe') {
      lay(arm.upper, Y, Math.sin(t * 4.2) * .22 * (1 - seen));                         // the cloth goes round until he looks up
    }
  });
}
