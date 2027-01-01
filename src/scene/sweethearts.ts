import {
  type BufferGeometry, CatmullRomCurve3, DoubleSide, type Group, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry,
  Quaternion, TubeGeometry, Vector3
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { D, FLOOR_Y, GATE_Z, JETTY } from '../config';
import { look } from '../theme/themes';
import { BRIDGE, BROOK, deckY } from './brookShape';
import { berries, hash, paint, pieces, sprig, sprigs } from './evergreen';
import { COUPLE_D } from './patrons';
import { castsNone } from './shadowMaps';
import { addShadow } from './shadows';
import { scene } from './stage';
import { prop } from './tavern';
import { groundLit, pathX, surfaceY } from './terrain';

/* St Valentine's (the theme's `sweethearts`): two came before the visitor. Their footprints meet at
   the bridge (footprints.ts); here is what they left behind — a rose on the planks where they met,
   petals from there to the door, ever more of them — a heart of fir and berries on the gable, and
   a rose on their table in the hall (they sit there: patrons.ts). Winter is ending: snowdrops by
   the track.

   Everything that lies or grows on the ground is one mesh of vertex-coloured petals, leaves and
   stems: one draw call; the rose in the hall is one more, the heart merges with the facade. No draw
   from the layout's random stream. */

const ROSE = 0x8c0d1a, ROSE_DEEP = 0x5c0610, GREEN = 0x3d5a2c, SNOWDROP = 0xd6dacb;
const Y = new Vector3(0, 1, 0);

/** a petal `len` long from the origin along +y, `w` wide, its face to +z: cupped by `cup` of its
 *  width, its tip curled back by `curl` of its length */
function petal(len: number, w: number, cup: number, curl: number, hex: number): BufferGeometry {
  const g = new PlaneGeometry(2, 1, 2, 3).translate(0, .5, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getY(i), half = w / 2 * (.22 + .78 * Math.sin(Math.PI * Math.min(1, .08 + .8 * v)));
    // the middle of the tip drawn in: a rose's petal, not a tongue
    p.setXYZ(i, u * half, len * (v - (v === 1 && u === 0 ? .1 : 0)), cup * w * u * u - curl * len * v * v * v);
  }
  g.computeVertexNormals();
  return paint(g, hex);
}

const placed = (g: BufferGeometry, at: Vector3, turn: Quaternion, s = 1) => g.applyMatrix4(new Matrix4().compose(at, turn, new Vector3(s, s, s)));
/** yaw about y, then a lean away from y towards where it faces */
const turned = (yaw: number, lean: number) => new Quaternion().setFromAxisAngle(Y, yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), lean));

/** a rose standing on the origin, `stem` m tall: petals round a tight heart, opening outwards */
function rose(stem: number, size = 1): BufferGeometry[] {
  const top = new Vector3(.012, stem, 0), line = new CatmullRomCurve3([new Vector3(), new Vector3(-.01, stem * .5, .006), top]);
  const out = [paint(new TubeGeometry(line, 5, .0042 * size, 5), GREEN)];
  for (let i = 0; i < 17; i++) {
    const open = i / 16, len = (.036 + .016 * open) * size;
    out.push(placed(petal(len, (.03 + .03 * open) * size, -.3, .05 + .4 * open * open, i % 3 ? ROSE : ROSE_DEEP),
      top.clone().add(new Vector3(Math.sin(i * 2.4), 0, Math.cos(i * 2.4)).multiplyScalar((.002 + .012 * open) * size)), turned(i * 2.4, .05 + .85 * open ** 1.4)));
  }
  for (let i = 0; i < 5; i++) out.push(placed(petal(.03 * size, .01 * size, .2, .2, GREEN), top, turned(i * 1.257, 1.5)));   // sepals
  for (const [v, yaw] of [[.42, .6], [.62, 3.4]] as const) for (const [dy, side] of [[0, 0], [-.012, 1.1], [-.012, -1.1]] as const)   // leaves in threes
    out.push(placed(petal(.05 * size, .032 * size, .15, .15, GREEN), line.getPoint(v).add(new Vector3(0, dy, 0)), turned(yaw + side, 1.05)));
  return out;
}

/** a clump of snowdrops at the origin: strap leaves, and bells hanging from bent stems */
function snowdrops(k: number): BufferGeometry[] {
  const out: BufferGeometry[] = [], n = 3 + Math.floor(hash(k) * 4);
  for (let i = 0; i < n; i++) {
    const q = k + i * 7.3, yaw = hash(q) * 6.28, h = .1 + .07 * hash(q + 1), r = .05 * hash(q + 2);
    const foot = new Vector3(Math.sin(yaw) * r, -.01, Math.cos(yaw) * r), away = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const bend = foot.clone().addScaledVector(away, .018).setY(h), hang = foot.clone().addScaledVector(away, .042).setY(h - .014);
    out.push(paint(new TubeGeometry(new CatmullRomCurve3([foot, foot.clone().lerp(bend, .6).setY(h * .7), bend, hang]), 5, .0022, 3), GREEN));
    for (let j = 0; j < 3; j++) out.push(placed(petal(.032, .02, -.3, -.1, SNOWDROP), hang, turned(yaw + j * 2.094, Math.PI - .42)));
    for (let j = 0; j < 2; j++) out.push(placed(petal(.09 + .05 * hash(q + 3 + j), .011, .3, .25, GREEN), foot, turned(yaw + 1.2 + j * 2.6, .28)));
  }
  return out;
}

/** two-sided: petals and leaves; the ground's painted light (windows, lanterns) falls on them too */
function petals(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: .75, side: DoubleSide });
  groundLit(m);
  return m;
}

const SCATTERED = 420;
/** rose petals on the path from the bridge to the door, ever thicker */
function trail(): BufferGeometry[] {
  const from = BROOK.z - BRIDGE.half - .6, to = GATE_Z + 1.1;
  return Array.from({ length: SCATTERED }, (_, i) => {
    const k = i * 5 + 900, z = from + (to - from) * hash(k) ** .55;
    const x = pathX(z) + (hash(k + 1) + hash(k + 2) - 1) * 1.5;
    const g = petal(.045 + .02 * hash(k + 3), .042 + .016 * hash(k + 4), .28, .25, hash(k + 1.5) < .7 ? ROSE : ROSE_DEEP);
    // on its back or its belly, one edge in the snow
    const flat = turned(hash(k + 2.5) * 6.28, Math.PI / 2 * (hash(k + 3.5) < .5 ? 1 : -1) + (hash(k + 4.5) - .5) * .5);
    return placed(g, new Vector3(x, surfaceY(x, z) + .012, z), flat);
  });
}

interface Clump { x: number; z: number; k: number }
/** where the snowdrops grow: in families in the track's verge. Settled before the forest and the
 *  stones are laid, which keep off them (`offTheSnowdrops`): bells hung on a boulder's face.
 *  `clear`: false where nothing may grow (the lantern posts, the hares, the water) */
export function snowdropClumps(startZ: number, clear: (x: number, z: number) => boolean): Clump[] {
  if (!look.sweethearts) return [];
  const out: Clump[] = [];
  for (let z = startZ - 3, i = 0; z > GATE_Z + 3; z -= 1.6 + 2.6 * hash(i * 3 + 300), i++) {
    const side = hash(i * 3 + 301) < .5 ? -1 : 1, cx = pathX(z) + side * (1.45 + 1.3 * hash(i * 3 + 302)), family = 2 + Math.floor(hash(i + 400) * 4);
    for (let j = 0; j < family; j++) {
      const k = i * 31 + j * 11 + 500, x = cx + (hash(k) - .5) * .7, zz = z + (hash(k + 1) - .5) * .7;
      if (clear(x, zz)) out.push({ x, z: zz, k });
    }
  }
  return out;
}
const STONE_ROOM = .6;                               // m: half the widest stone (0.5 m) and a hand
export const offTheSnowdrops = (clumps: readonly Clump[]) => (x: number, z: number): boolean => clumps.every(c => Math.hypot(x - c.x, z - c.z) > STONE_ROOM);

/** a heart R m from its middle to its sides, in the xy plane, as a point and the way along it */
function onHeart(a: number, R: number) {
  const at = (t: number) => new Vector3(Math.sin(t) ** 3 * 16, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t), 0).multiplyScalar(R / 16);
  return { p: at(a), along: at(a + .02).sub(at(a - .02)).normalize() };
}

/** on the gable's plaster: sprigs of fir in four rings, thick with berries. Its back on the wall. */
function heart(front: Group) {
  const R = .66, fir: BufferGeometry[] = [], red: BufferGeometry[] = [], at = new Vector3(0, GABLE_Y, JETTY);
  for (let ring = 0; ring < 4; ring++) for (let i = 0; i < 64; i++) {
    const k = 7000 + ring * 80 + i, { p, along } = onHeart((i + ring * .37) / 64 * Math.PI * 2, R + (ring - 1.5) * .06);
    const out = new Vector3(along.y, -along.x, 0);
    fir.push(sprig(p.add(at).add(new Vector3(0, 0, .05 + ring * .012)), along.addScaledVector(out, (ring - 1.5) * .35).add(new Vector3(0, 0, .15 + .25 * hash(k))), .17 + .06 * hash(k + 1), hash(k + 2) * 3));
  }
  for (let i = 0; i < 62; i++) {
    const { p } = onHeart(i / 62 * Math.PI * 2, R + (hash(i + 7400) - .5) * .13);
    red.push(...berries(p.add(at).add(new Vector3(0, 0, .16 + .02 * hash(i + 7500))), i, .032));
  }
  front.add(sprigs(fir), pieces(red));
}
const GABLE_Y = 7.35;                                // the middle of the gable's plaster panel

export function buildSweethearts(front: Group, inside: Group, clumps: readonly Clump[]): void {
  if (!look.sweethearts) return;
  heart(front);
  const skin = petals();

  // where they met: a rose on the planks, across the way; half an open bloom (2 cm) above them
  const s = 1.45, lying = new Quaternion().setFromAxisAngle(Y, -.35).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2 + .04));
  const dropped = mergeGeometries(rose(.42, 1.5).map(g => placed(g, new Vector3(-.16, deckY(s) + .085, BROOK.z + s), lying)));
  addShadow({ x: .05, z: BROOK.z + s, rx: .26, rz: .07, ry: -.35, k: .5, y: deckY(s) + .065 });
  scene.add(castsNone(new Mesh(mergeGeometries([dropped, ...trail(), ...clumps.flatMap(c => snowdrops(c.k).map(g => g.translate(c.x, surfaceY(c.x, c.z), c.z)))]), skin)));

  // on their table, in a mug at its far end, between the two of them and the visitor
  const x = 1.68, z = D(COUPLE_D - .6), top = FLOOR_Y + .81;
  prop('Mug', x, top, z, 2.2, inside);
  inside.add(new Mesh(mergeGeometries(rose(.3, 1.25).map(g => g.translate(x, top + .01, z))), skin));
}
