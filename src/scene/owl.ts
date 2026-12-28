import { CatmullRomCurve3, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3 } from 'three';
import { camera } from '../camera/camera';
import { BROOK, deckY } from './brookShape';
import { castsNone } from './shadowMaps';
import { type Blob, blobs, type Triple } from './shapes';
import { scene } from './stage';

/* The owl on the bridge. Three owls are heard on the walk and none was ever seen: the first
   hoot is hers now (audio/scene.ts). She sits on the handrail's crown post, her head following
   the visitor, blinking; when they come close she drops off the rail and flies ahead of them
   up the path and away over the trees. Silently, as owls do. */

const PERCH = new Vector3(-.95, deckY(0) + .98, BROOK.z);   // the post's top (brook.ts `bridge`)
const FACING = .55;                                 // rad: she sits a little across the path
const STARTLED = 6.6;                               // m between her and the visitor when she leaves
const CROUCH = .22, FLIGHT = 3.8;                   // s
const PITCH = .3;                                   // rad: the wings' angle to the air, their tops show from behind
const HOOT = 1.6;                                   // s: bowing with the call

const BROWN: Triple = [.13, .085, .05], DARK: Triple = [.055, .035, .022], PALE: Triple = [.34, .26, .17], HORN: Triple = [.05, .045, .04];
const pair = (make: (s: number) => Blob): Blob[] => [make(-1), make(1)];

const BODY: Blob[] = [
  { r: [.13, .2, .12], at: [0, .22, 0], colour: BROWN, speckle: .6 },
  { r: [.1, .16, .06], at: [0, .21, .072], colour: PALE, speckle: .55 },
  ...[-.3, 0, .3].map((a, i): Blob => ({                                                    // tail: a small fan
    r: [.035, .13, .01], at: [Math.sin(a) * .11, .06, -.12 - i % 2 * .006], turn: [.45, 0, a], colour: i % 2 ? BROWN : DARK, speckle: .4 })),
  ...pair(s => ({ r: [.028, .02, .045], at: [s * .055, .012, .05], colour: HORN }))         // feet, 8 mm into the post
];
const HEAD: Blob[] = [
  { r: [.125, .11, .11], at: [0, .06, 0], colour: BROWN, speckle: .6 },
  ...pair(s => ({ r: [.058, .066, .022], at: [s * .05, .062, .092], turn: [0, s * .25, 0], colour: PALE })),
  { r: [.014, .032, .022], at: [0, .035, .118], colour: HORN },                             // beak
  ...pair(s => ({ r: [.02, .06, .02], at: [s * .075, .165, .01], turn: [0, 0, -s * .35], colour: DARK }))
];
const EYES: Blob[] = [
  ...pair(s => ({ r: [.027, .027, .014], at: [s * .048, 0, .11], colour: [.95, .5, .08] })),
  ...pair(s => ({ r: [.013, .013, .008], at: [s * .049, 0, .121], colour: [.005, .005, .005] }))
];
// from the shoulder out along x: the arm, and nine flight feathers fanned behind it
const WING: Blob[] = [
  { r: [.19, .02, .085], at: [.16, 0, 0], colour: BROWN, speckle: .6 },
  ...Array.from({ length: 9 }, (_, i): Blob => {
    const k = i / 8, a = 1.45 * (1 - k) - .1;         // from straight back at the body to straight out at the tip
    return { r: [.15, .006, .034], at: [.06 + .27 * k + Math.cos(a) * .1, -.004 * (i % 2), -.02 - Math.sin(a) * .11], turn: [0, a, 0], colour: i % 2 ? BROWN : DARK, speckle: .45 };
  })
];

interface Owl { root: Group; head: Mesh; eyes: Mesh; wings: Mesh[]; path: CatmullRomCurve3 }
let owl: Owl | null = null;
/** s since she was startled; negative: on her perch */
let away = -1, calledAt = -HOOT;

export function buildOwl() {
  const feathers = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const root = new Group(), head = new Mesh(blobs(HEAD), feathers), wing = blobs(WING);
  // lit from within: two points of amber are what one sees first
  const eyes = new Mesh(blobs(EYES), new MeshBasicMaterial({ vertexColors: true }));
  head.position.y = .37; eyes.position.y = .07; head.add(eyes);
  const wings = [1, -1].map(s => { const w = new Mesh(wing, feathers); w.position.set(s * .105, .34, -.01); return w; });
  root.add(new Mesh(blobs(BODY), feathers), head, ...wings);
  root.traverse(castsNone);                        // she leaves: a baked shadow would stay on the rail
  const { x, y, z } = PERCH;
  const path = new CatmullRomCurve3([PERCH, new Vector3(x + .45, y - .1, z - 2.6), new Vector3(.7, y + .9, z - 8), new Vector3(3, y + 3.4, z - 16), new Vector3(7.5, y + 7.5, z - 25)]);
  owl = { root, head, eyes, wings, path };
  scene.add(root);
}

/** the first call of the walk is hers: true if she was there to make it */
export function owlCalls(t: number): boolean {
  if (!owl || away >= 0) return false;
  calledAt = t; return true;
}

const at = new Vector3(), ahead = new Vector3();
export function updateOwl(t: number, dt: number, camZ: number) {
  if (!owl) return;
  const { root, head, eyes, wings, path } = owl;
  if (camZ > PERCH.z + STARTLED) away = -1;           // also a replay: she is back on the rail
  else away = away < 0 ? 0 : away + dt;
  const u = (away - CROUCH) / FLIGHT;
  root.visible = u < 1;
  if (!root.visible) return;

  const flying = u > 0;
  // off the rail slowly, then away; the body tips forward and the wings open as she drops
  const s = flying ? Math.pow(u, 1.2) : 0, open = flying ? Math.min(1, u * FLIGHT / .28) : 0, tip = open * 1.15;
  path.getPoint(s, at); root.position.copy(at);
  if (flying) path.getPoint(Math.min(1, s + .02), ahead).sub(at);
  root.rotation.set(0, flying ? Math.atan2(ahead.x, ahead.z) : FACING, 0);
  // calling, she bows and swells; about to leave, she crouches
  const call = Math.min(1, Math.max(0, (t - calledAt) / HOOT)), bow = Math.sin(Math.PI * call) * (.8 + .2 * Math.sin(call * 40));
  const crouch = away >= 0 && !flying ? Math.sin(Math.PI * .5 * away / CROUCH) : 0;
  root.scale.set(1 + bow * .08, 1 - crouch * .14, 1 + bow * .08);
  root.rotateX(tip + bow * .25 + crouch * .2);

  // flat, slow beats with a glide between them
  const beat = Math.sin(away * 13) * (.35 + .65 * Math.max(0, Math.sin(away * 2.1 + .6)));
  wings.forEach((w, i) => {
    const side = i ? -1 : 1, down = -1.5 * (1 - open) + open * (.12 + .75 * beat);
    // folded: hanging down along her side, its flat against the body
    w.rotation.set(-(tip - PITCH) * open, i ? Math.PI : 0, down); w.scale.set(.78 + .5 * open, 1, (i ? -1 : 1) * (1 + .25 * open));
    w.position.x = side * (.115 - .02 * open);
  });

  // the head stays on the visitor, as an owl's does, with a small tilt now and then
  const look = flying ? 0 : Math.atan2(camera.position.x - PERCH.x, camera.position.z - PERCH.z) - FACING;
  head.rotation.set(-tip * .8 + (flying ? 0 : -.05), look, flying ? 0 : Math.max(0, Math.sin(t * .7) - .6) * .9);
  eyes.scale.y = !flying && (t % 3.3 < .13 || t % 7.9 < .13) ? .08 : 1;
}
