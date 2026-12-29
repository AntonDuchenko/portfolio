import { CatmullRomCurve3, DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { camera } from '../camera/camera';
import { GATE_Z } from '../config';
import { Q } from '../quality';
import { animalPart, litAsCoat, plumage, poseIndex, wet } from './animals';
import { BROOK, deckY } from './brookShape';
import { castsNone } from './shadowMaps';
import { scene } from './stage';

/* The owl on the bridge. Three owls are heard on the walk and none was ever seen: the first
   hoot is hers now (audio/scene.ts). She sits on the handrail's crown post, her head following
   the visitor, blinking; when they come close she drops off the rail and flies ahead of them
   up the path, over the tavern's roof and away. The path is the one way without a tree: crowns
   keep 1.2 m off its line at the ground and more higher up (forest.ts `CLEAR`), her wings reach .6. Silently, as owls do. Her body, feather by feather, and
   the wings' poses come from Blender (scripts/assets/owl.py). */

const PERCH = new Vector3(-.95, deckY(0) + .98, BROOK.z);   // the post's top (brook.ts `bridge`)
const HEAD_AT = new Vector3(0, .425, .028);         // the neck's joint, as in owl.py
const FACING = .55;                                 // rad: she sits a little across the path
const STARTLED = 6.6;                               // m between her and the visitor when she leaves
const CROUCH = .22, FLIGHT = 6.4, UNFOLDS = .42;    // s
const FLAT = 1.3;                                   // rad: how far the body tips forward in the air
const HOOT = 1.6;                                   // s: bowing with the call

interface Owl { root: Group; head: Group; blink: number[]; wings: number[]; pose: Record<string, number>; path: CatmullRomCurve3 }
let owl: Owl | null = null;
/** s since she was startled; negative: on her perch */
let away = -1, calledAt = -HOOT;

function feathered(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: plumage(), color: 0xdde2ea, vertexColors: true, roughness: 1, side: DoubleSide, alphaTest: .4, alphaToCoverage: Q.tier === 'high' });
  m.onBeforeCompile = sh => {
    sh.fragmentShader = litAsCoat(sh.fragmentShader).replace('#include <color_fragment>', '#include <color_fragment>\ncoatThin = .4;');
  };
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
  const plumes = feathered(), eyes = new Mesh(balls, amber()), wings = new Mesh(spread, plumes);
  const root = new Group(), head = new Group();
  head.position.copy(HEAD_AT); head.add(new Mesh(crown, plumes), eyes);
  wings.frustumCulled = false;                     // its bounds are those of the folded pose
  root.name = 'owl'; root.add(new Mesh(body, plumes), wings, head);
  root.traverse(castsNone);                        // she leaves: a baked shadow would stay on the rail
  const { x, y, z } = PERCH;
  // the ridge is 11.1 m up, the chimney (x −1) 12.2; behind them she is out of sight
  const path = new CatmullRomCurve3([PERCH, new Vector3(x + .45, y - .1, z - 2.6), new Vector3(0, y + .9, z - 8), new Vector3(.25, y + 3.4, z - 17), new Vector3(.1, y + 7.6, z - 29),
    new Vector3(.8, 13.4, GATE_Z + 1), new Vector3(1.6, 13.4, GATE_Z - 8), new Vector3(2, 9, GATE_Z - 15)]);
  owl = { root, head, blink: eyes.morphTargetInfluences ?? [], wings: wings.morphTargetInfluences ?? [], pose: poseIndex('owl_wings'), path };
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
  const { root, head, blink, wings, pose, path } = owl;
  if (camZ > PERCH.z + STARTLED) away = -1;           // also a replay: she is back on the rail
  else away = away < 0 ? 0 : away + dt;
  const u = (away - CROUCH) / FLIGHT;
  root.visible = u < 1;
  if (!root.visible) return;

  const flying = u > 0;
  // off the rail slowly, then away; the body tips forward and the wings open as she drops
  const s = flying ? Math.pow(u, 1.2) : 0, open = flying ? Math.min(1, u * FLIGHT / UNFOLDS) : 0, tip = open * FLAT;
  path.getPoint(s, at); root.position.copy(at);
  if (flying) path.getPoint(Math.min(1, s + .02), ahead).sub(at);
  root.rotation.set(0, flying ? Math.atan2(ahead.x, ahead.z) : FACING, 0);
  // calling, she bows and swells; about to leave, she crouches
  const call = Math.min(1, Math.max(0, (t - calledAt) / HOOT)), bow = Math.sin(Math.PI * call) * (.8 + .2 * Math.sin(call * 40));
  const crouch = away >= 0 && !flying ? Math.sin(Math.PI * .5 * away / CROUCH) : 0;
  const breath = flying ? 0 : .006 * Math.sin(t * 2.3);
  root.scale.set(1 + bow * .08 + breath, 1 - crouch * .14, 1 + bow * .08 + breath);
  root.rotateX(tip + bow * .25 + crouch * .2);

  // flat, slow beats with a glide between them
  const beat = Math.sin(away * 13) * (.35 + .65 * Math.max(0, Math.sin(away * 2.1 + .6)));
  const spread = Math.max(0, open * 2 - 1);         // half open first, then to their full reach
  wings[pose.half] = Math.min(open * 2, 1) - spread;
  wings[pose.level] = spread * (1 - Math.abs(beat));
  wings[pose.up] = spread * Math.max(0, beat);
  wings[pose.down] = spread * Math.max(0, -beat);

  // the head stays on the visitor, as an owl's does, with a small tilt now and then
  const look = flying ? 0 : Math.atan2(camera.position.x - PERCH.x, camera.position.z - PERCH.z) - FACING;
  head.rotation.set(-tip * .8 - bow * .2, look, flying ? 0 : Math.max(0, Math.sin(t * .7) - .6) * .9);
  blink[0] = !flying && (t % 3.3 < .13 || t % 7.9 < .13) ? 1 : 0;
}
