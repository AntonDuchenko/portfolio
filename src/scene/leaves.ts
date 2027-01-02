import {
  CanvasTexture, Color, DoubleSide, DynamicDrawUsage, InstancedMesh, MeshBasicMaterial, MeshStandardMaterial, Object3D,
  PlaneGeometry
} from 'three';
import { camera } from '../camera/camera';
import { GATE_Z, TAV_END, TAV_HW, WING } from '../config';
import { Q } from '../quality';
import { rand } from '../random';
import { look } from '../theme/themes';
import { castsNone } from './shadowMaps';
import { scene } from './stage';
import { pathX, surfaceY } from './terrain';

/* Falling leaves, petals or snow (the theme's `falling` and `fall`): small leaf cards drifting down
   around the walk, swaying and tumbling, in the season's leaf colours, petals smaller and slower — or snowflakes, soft
   round cards turned to the camera, falling straighter and a little faster. They live in a band that moves
   with the camera (26 m ahead to 2 m behind), so a few dozen fill the whole walk. One draw
   call; the motion is a function of time and each leaf's own constants, like the fireflies'. On 1 April they
   rise, and that has to be seen: more of them, larger and lighter, over the track, not in the trees. */

const BAND = 28, HIGH = 7, DOWN = look.upsideDown ? -1 : 1, RISING = { times: 2.5, wide: .05, light: .5, aside: 5, faster: 1.5 } as const;

function flakeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d')!, g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, '#fff'); g.addColorStop(.45, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  return new CanvasTexture(c);
}

function leafTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff';
  x.beginPath(); x.moveTo(32, 4);                    // a pointed oval leaf with a stem
  x.bezierCurveTo(54, 16, 56, 40, 32, 58); x.bezierCurveTo(8, 40, 10, 16, 32, 4); x.fill();
  x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(32, 8); x.lineTo(32, 62); x.stroke();
  return new CanvasTexture(c);
}

/** a cherry's: broad, notched at its tip, rose towards the stalk */
function petalTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!, g = x.createLinearGradient(0, 4, 0, 60);
  g.addColorStop(0, '#fff'); g.addColorStop(.6, '#e8dcdc'); g.addColorStop(1, '#a87880');
  x.fillStyle = g;
  x.beginPath(); x.moveTo(32, 60);
  x.bezierCurveTo(6, 46, 2, 14, 25, 5); x.lineTo(32, 13); x.lineTo(39, 5); x.bezierCurveTo(62, 14, 58, 46, 32, 60); x.fill();
  return new CanvasTexture(c);
}

interface Leaf { x: number; z: number; y: number; fall: number; sway: number; spin: number; ph: number; size: number }
let mesh: InstancedMesh | null = null, snow = false;
const leaves: Leaf[] = [], o = new Object3D();

export function buildLeaves() {
  const rising = look.upsideDown ? RISING : null, n = Math.round((look.falling ?? 0) * Q.forest * (rising?.times ?? 1));
  snow = look.fall === 'snow';
  if (!n || (!snow && !look.leaves)) return;
  const petals = look.fall === 'petals';
  const mat = snow
    ? new MeshBasicMaterial({ map: flakeTexture(), transparent: true, depthWrite: false, color: new Color().setRGB(.55, .6, .7) })
    : new MeshStandardMaterial({ map: petals ? petalTexture() : leafTexture(), alphaTest: .5, side: DoubleSide, roughness: 1 });
  const wide = snow ? .06 : petals ? rising?.wide ?? .028 : .11, aside = rising?.aside ?? 9;
  mesh = new InstancedMesh(new PlaneGeometry(wide, wide), mat, n);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false; castsNone(mesh);
  const cols = (look.leaves ?? []).map(c => new Color(c).multiplyScalar(petals ? rising?.light ?? .3 : .5));   // night: half the day colour; white outshone the moon
  for (let i = 0; i < n; i++) {
    leaves.push({
      x: rand(-aside, aside), z: rand(0, BAND), y: rand(0, HIGH), fall: snow ? rand(.55, .95) : rand(.35, .7) * (petals ? .7 : 1) * (rising?.faster ?? 1),
      sway: rand(.4, 1), spin: rand(1, 3), ph: rand(0, 6.28), size: snow ? rand(.6, 1.4) : 1
    });
    if (!snow) mesh.setColorAt(i, cols[i % cols.length]);
  }
  scene.add(mesh);
}

/** under a roof: the hall (the band follows the camera in, and flakes drifted between the
 *  tables) or the side wing */
const roofed = (x: number, z: number) => (Math.abs(x) < TAV_HW + .1 && z < GATE_Z + .1 && z > TAV_END)
  || (x > WING.x0 - .1 && x < WING.x1 + .1 && z < WING.z0 + .1 && z > WING.z1 - .1);
// closer than this to the eye a flake or a leaf is a blurred blob filling a corner of the
// frame (snow: a bright orb): it shrinks away instead
const NEAR = 1.4;

export function updateLeaves(t: number, camZ: number, inside: number) {
  if (!mesh) return;
  mesh.visible = inside < .99;
  const eye = camera.position;
  leaves.forEach((l, i) => {
    const z = camZ + 2 - ((camZ + 2 - l.z) % BAND + BAND) % BAND;     // wraps ahead of the camera
    const drop = (l.y - t * l.fall * DOWN) % HIGH, h = drop < 0 ? drop + HIGH : drop;
    const x = pathX(z) + l.x + Math.sin(t * l.sway + l.ph) * (snow ? .25 : .5);
    const ground = z > GATE_Z ? surfaceY(x, z) : 0;
    o.position.set(x, ground + .05 + h, z);
    if (snow) o.quaternion.copy(camera.quaternion);  // flakes face the camera
    else o.rotation.set(Math.sin(t * l.spin + l.ph) * 1.2, t * l.spin * .7 + l.ph, Math.cos(t * l.spin * .8 + l.ph));
    const near = Math.min(1, o.position.distanceTo(eye) / NEAR);
    o.scale.setScalar(roofed(x, z) ? 0 : l.size * (h < .1 ? h * 10 : 1) * near * near);   // melt into the ground instead of popping
    o.updateMatrix(); mesh!.setMatrixAt(i, o.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
}
