import { CatmullRomCurve3, Color, DoubleSide, Group, MathUtils, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { camera } from '../camera/camera';
import { GATE_Z } from '../config';
import { Q } from '../quality';
import { look } from '../theme/themes';
import { animalPart, litAsCoat, plumage, poseIndex, wet } from './animals';
import { BROOK, deckY } from './brookShape';
import { byLantern, clockStands, sill, updateClock } from './clock';
import { castsNone } from './shadowMaps';
import { scene } from './stage';

/* The owl on the bridge. Three owls are heard on the walk and none was ever seen: the first
   hoot is hers now (audio/scene.ts; with her mate there, his, and she answers). She sits on the handrail's crown post, her head following
   the visitor, blinking; when they come close she drops off the rail and flies ahead of them
   up the path, over the tavern's roof and away. The path is the one way without a tree: crowns
   keep 1.2 m off its line at the ground and more higher up (forest.ts `CLEAR`), her wings reach .6. Silently, as owls do. Her body, feather by feather, and
   the wings' poses come from Blender (scripts/assets/owl.py). On 1 April she lives in a cuckoo clock (clock.ts). */

const PERCH = new Vector3(-.95, deckY(0) + .98, BROOK.z);   // the post's top (brook.ts `bridge`)
/* St Valentine's: her mate on the post across the deck. Eagle owls are told apart by size (she is
   the larger one), by the tufts (his stand upright, hers lie back) and by the voice: he calls
   low, she answers higher, a duet (audio/scene.ts). She is a shade darker, too. They look at each
   other until the visitor is near, and he follows her into the air, beside her all the way. */
const ACROSS = new Vector3(-PERCH.x, PERCH.y, PERCH.z), LATE = .45, BESIDE = .7;   // s; m
const NOTICED = [14, 11] as const;                  // m to the visitor: from the other's eyes to theirs
/* 1 April: out of the clock with the call and back in, out again when the visitor is PEEKS m away; startled, she
   flies out towards them and wheels over the track, sooner than off the rail: this way she comes nearer first. */
const STAYS = 2.2, POPS = .45, BANK = 1.1;           // s; s; rad at most
// m; nearer than that the clock is past an upright screen's edge
const [PEEKS, WHEELS] = camera.aspect < 1 ? [[14.6, 13.4], 10.8] as const : [[12.4, 11.2], 7.4] as const;
const CLEARS = .3, SPEEDS_UP = 1.8;                  // s: off the sill with her wings shut, past the doors; slow round the turn, then away
/** how much of the lantern by the clock is on her */
const lanternNear = { value: 0 };
const HEAD_AT = new Vector3(0, .425, .028);         // the neck's joint, as in owl.py
const FACING = .55;                                 // rad: she sits a little across the path
const STARTLED = 6.6;                               // m between her and the visitor when she leaves
const CROUCH = .22, FLIGHT = 6.4, UNFOLDS = .42;    // s
const TURNS = .5;                                   // s: about, from the visitor to the way out, as she crouches and drops
const FLAT = 1.3;                                   // rad: how far the body tips forward in the air
const HOOT = 1.6;                                   // s: bowing with the call
/** s after his call that she answers */
export const ANSWERS = 2.3;
/** in the clock: small enough for its door */
const CUCKOO: Looks = { size: .9, tufts: 0, tone: 1 };
/** size, the tufts (1 upright, below 0 laid back), the plumage's brightness */
interface Looks { size: number; tufts: number; tone: number }
const HERS: Looks = { size: 1.06, tufts: -.5, tone: .84 }, HIS: Looks = { size: .88, tufts: 1, tone: 1.2 };

interface Owl {
  perch: Vector3; facing: number; size: number;
  /** in the clock: its lantern is on her, and her way out has turns to lean into */
  housed: boolean;
  /** s after the first one that she leaves */
  late: number;
  /** s: when it last called */
  calledAt: number;
  root: Group; head: Group; blink: number[]; wings: number[]; path: CatmullRomCurve3;
}
const owls: Owl[] = [];
let pose: Record<string, number> = {};
/** s since they were startled; negative: on their perches */
let away = -1;

/** `housed`: by the clock, and its lantern on her */
function feathered(tone: number, housed: boolean): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: plumage(), color: new Color(0xdde2ea).multiplyScalar(tone), vertexColors: true, roughness: 1, side: DoubleSide, alphaTest: .4, alphaToCoverage: Q.tier === 'high' });
  m.onBeforeCompile = sh => {
    sh.fragmentShader = litAsCoat(sh.fragmentShader).replace('#include <color_fragment>', '#include <color_fragment>\ncoatThin = .4;');
    if (housed) byLantern(sh, lanternNear);
  };
  m.customProgramCacheKey = () => housed ? 'plumage by the lantern' : 'plumage';   // by its source alone the pair shared one shader
  return m;
}

/** glossy, and the amber a little lit from within: two points of it are what one sees first */
function amber(): MeshStandardMaterial {
  const m = wet(new MeshStandardMaterial({ vertexColors: true }));
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vColor.r * .8;');
  };
  return m;
}

export function buildOwl() {
  const [body, crown, balls, spread] = ['owl_body', 'owl_head', 'owl_eyes', 'owl_wings'].map(animalPart);
  if (!body || !crown || !balls || !spread) return;
  const iris = amber(), { upright } = poseIndex('owl_head');
  pose = poseIndex('owl_wings');
  const first = clockStands() ? { ...sill(), path: outOfTheClock, housed: true } : { perch: PERCH, facing: FACING, path: wayOut, housed: false };
  const perched = look.sweethearts ? [{ ...first, late: 0, ...HERS, ...(clockStands() && CUCKOO) }, { perch: ACROSS, facing: -FACING, path: wayOut, housed: false, late: LATE, ...HIS }]
    : [{ ...first, late: 0, size: 1, tufts: 0, tone: 1, ...(clockStands() && CUCKOO) }];
  for (const { tufts, tone, path, ...seat } of perched) {
    const plumes = feathered(tone, seat.housed), eyes = new Mesh(balls, iris), wings = new Mesh(spread, plumes), root = new Group(), head = new Group(), face = new Mesh(crown, plumes);
    if (face.morphTargetInfluences) face.morphTargetInfluences[upright] = tufts;
    head.position.copy(HEAD_AT); head.add(face, eyes);
    wings.frustumCulled = false;                   // its bounds are those of the folded pose
    root.name = 'owl'; root.add(new Mesh(body, plumes), wings, head);
    root.traverse(castsNone);                      // she leaves: a baked shadow would stay on the rail
    owls.push({ ...seat, calledAt: -Infinity, root, head, blink: eyes.morphTargetInfluences ?? [], wings: wings.morphTargetInfluences ?? [], path: path(seat.perch) });
    scene.add(root);
  }
}

/** over the path and the tavern's roof: the ridge is 11.1 m up, the chimney (x −1) 12.2; behind them
 *  she is out of sight. From the far post: the same, BESIDE m to the right. */
function wayOut(perch: Vector3) {
  const { x, y, z } = perch, dx = x > 0 ? BESIDE : 0;
  return new CatmullRomCurve3([perch, new Vector3(x > 0 ? x - .15 : x + .45, y - .1, z - 2.6),
    new Vector3(dx, y + .9, z - 8), new Vector3(dx + .25, y + 3.4, z - 17), new Vector3(dx + .1, y + 7.6, z - 29),
    new Vector3(dx + .8, 13.4, GATE_Z + 1), new Vector3(dx + 1.6, 13.4, GATE_Z - 8), new Vector3(dx + 2, 9, GATE_Z - 15)]);
}

/** out towards the visitor, about over the track, and on the same way, a little higher over the track */
function outOfTheClock({ x, y, z }: Vector3) {
  const way = new CatmullRomCurve3([new Vector3(x, y, z), new Vector3(x + .35, y - .05, z + .8), new Vector3(x + 1.1, y + .15, z + 1.2),
    new Vector3(x + 1.95, y + .5, z + .3), new Vector3(x + 2.15, y + .95, z - 2.4), new Vector3(.1, y + 1.5, z - 9),
    new Vector3(.25, y + 3.6, z - 20), new Vector3(.1, y + 7.6, z - 31), new Vector3(.8, 13.4, GATE_Z + 1), new Vector3(1.6, 13.4, GATE_Z - 8), new Vector3(2, 9, GATE_Z - 15)]);
  way.arcLengthDivisions = 1200;                      // 5 cm each: flown by the metre (moveOwl), and its turns are tight
  return way;
}

/** the first call of the walk is hers, or the pair's duet: how many were there to make it */
export function owlCalls(t: number): number {
  if (away >= 0) return 0;
  const [she, he] = owls;
  if (he) he.calledAt = t;
  if (she) she.calledAt = he ? t + ANSWERS : t;
  return owls.length;
}

const at = new Vector3(), ahead = new Vector3(), beyond = new Vector3();
export function updateOwl(t: number, dt: number, camZ: number) {
  const [first] = owls;
  if (!first) { if (clockStands()) updateClock(t, 0); return; }   // nobody home: it still runs
  if (camZ > first.perch.z + (clockStands() ? WHEELS : STARTLED)) away = -1;   // also a replay: she is back on the rail
  else away = away < 0 ? 0 : away + dt;
  for (const owl of owls) moveOwl(owl, t, camZ);
  if (clockStands()) lookOut(first, t, camZ);
}

/** the clock's owl behind its doors or on the sill; gone, she leaves them open */
function lookOut({ root, perch, facing, calledAt }: Owl, t: number, camZ: number) {
  const since = t - calledAt, called = MathUtils.clamp(Math.min(since, STAYS - since) / POPS, 0, 1);
  const out = Math.max(called, MathUtils.smoothstep(perch.z - camZ, -PEEKS[0], -PEEKS[1])), back = updateClock(t, out);
  lanternNear.value = 1 - MathUtils.smoothstep(away, .8, 3);
  if (away >= 0) return;
  root.visible = out > 0;
  root.position.x -= Math.sin(facing) * back; root.position.z -= Math.cos(facing) * back;
}

function moveOwl({ perch, facing, size, late, calledAt, root, head, blink, wings, path, housed }: Owl, t: number, camZ: number) {
  const gone = away < late ? -1 : away - late, u = (gone - CROUCH) / FLIGHT;
  root.visible = u < 1;
  if (!root.visible) return;

  const flying = u > 0;
  // off the rail slowly, then away; the body tips forward and the wings open as she drops
  const s = flying ? Math.pow(u, housed ? SPEEDS_UP : 1.2) : 0, open = flying ? MathUtils.clamp((u * FLIGHT - (housed ? CLEARS : 0)) / UNFOLDS, 0, 1) : 0, tip = open * FLAT;
  if (housed) { path.getPointAt(s, at); path.getTangentAt(s, ahead); } else { path.getPoint(s, at); path.getPoint(Math.min(1, s + .02), ahead).sub(at); }
  root.position.copy(at);
  const about = MathUtils.smoothstep(gone, 0, TURNS), yaw = MathUtils.lerp(facing, Math.atan2(ahead.x, ahead.z), about);
  root.rotation.set(0, yaw, 0);
  if (housed && flying) {                             // into the turn
    path.getTangentAt(Math.min(1, s + .02), beyond);
    const turn = Math.atan2(beyond.x, beyond.z) - Math.atan2(ahead.x, ahead.z);
    root.rotateZ(-MathUtils.clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -BANK, BANK) * open);
  }
  // calling, she bows and swells; about to leave, she crouches
  const call = Math.min(1, Math.max(0, (t - calledAt) / HOOT)), bow = Math.sin(Math.PI * call) * (.8 + .2 * Math.sin(call * 40));
  const crouch = gone >= 0 && !flying ? Math.sin(Math.PI * .5 * gone / CROUCH) : 0;
  const breath = flying ? 0 : .006 * Math.sin(t * 2.3);
  root.scale.set(1 + bow * .08 + breath, 1 - crouch * .14, 1 + bow * .08 + breath).multiplyScalar(size);
  root.rotateX(tip + bow * .25 + crouch * .2);

  // flat, slow beats with a glide between them
  const beat = Math.sin(gone * 13) * (.35 + .65 * Math.max(0, Math.sin(gone * 2.1 + .6)));
  const spread = Math.max(0, open * 2 - 1);         // half open first, then to their full reach
  wings[pose.half] = Math.min(open * 2, 1) - spread;
  wings[pose.level] = spread * (1 - Math.abs(beat));
  wings[pose.up] = spread * Math.max(0, beat);
  wings[pose.down] = spread * Math.max(0, -beat);

  // the head stays on the visitor, as an owl's does, with a small tilt now and then
  const toVisitor = Math.atan2(camera.position.x - perch.x, camera.position.z - perch.z);
  const other = owls.find(o => o.perch !== perch)?.perch, toOther = other ? Math.atan2(other.x - perch.x, other.z - perch.z) : toVisitor;
  const turned = (MathUtils.lerp(toOther, toVisitor, MathUtils.smoothstep(NOTICED[0] - (camZ - perch.z), 0, NOTICED[0] - NOTICED[1])) - yaw) * (1 - about);
  head.rotation.set(-tip * .8 - bow * .2, turned, flying ? 0 : Math.max(0, Math.sin(t * .7) - .6) * .9);
  blink[0] = !flying && (t % 3.3 < .13 || t % 7.9 < .13) ? 1 : 0;
}
