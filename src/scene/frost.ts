import { BufferAttribute, type BufferGeometry, ConeGeometry, type Group, Mesh, MeshStandardMaterial, type Object3D, Raycaster, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GATE_Z, JETTY, TAV_END, TAV_HW, TAV_LEN, WING } from '../config';
import { Q } from '../quality';
import { look } from '../theme/themes';
import { hash } from './evergreen';
import { castsNone } from './shadowMaps';
import { SNOW } from './snow';
import { scene } from './stage';
import { groundLit, pathX, surfaceY } from './terrain';
import { dry } from './brookShape';

/* Winter's frost (the theme's `snow`): icicles along the eaves, snow banks along the track
   and drifts against the walls. Snow lay on everything that faces up, yet nothing hung
   from the roofs and the snow met the track flat, as if painted on.

   Icicles: thin cones on the main roof's side eaves (the front 9 m, which the path sees)
   and the side wing's front eave, mostly short with a few long ones and gaps between —
   one merged mesh in the facade's group (one draw call). Each is hung by a ray on the tile
   above it: the tiles' edge is wavy, and the bounds' lowest point is the beam under it, not
   the edge — hung from the bounds, the whole row floated 35 cm below the tiles.
   Banks and drifts: low flattened mounds sunk into the ground, in the snow's colour and
   lit by the windows' and lanterns' painted light like the ground under them
   (terrain.ts `groundLit`) — one more draw call. No draw from the layout's random stream. */

// just inside the tiles' edge (x ±4.125; 2.757 in front of the wing roof's centre): every ray meets a tile there
const EAVE = 4.01, FRONT_END = 7.829;               // FRONT_END: of the roof model (× the jetty stretch)
const WING_EAVE = { z: 2.6, x0: 2.95, x1: 7.7 };
const LANTERN_X = WING.x0 + 2.05;                   // the wing's door lantern (tavern.ts): its arm reaches the eave

const up = new Raycaster(), UP = new Vector3(0, 1, 0);
/** the height of `roof`'s underside over (x, z), facade coordinates */
function underside(roof: Object3D, x: number, z: number): number | undefined {
  up.set(new Vector3(x, 0, GATE_Z + z), UP);
  return up.intersectObject(roof, true)[0]?.point.y;
}

/** a row of icicles along x (or z) under the eave of `roof` (its model's name), tips down, tops 2 cm into the tiles */
function row(out: BufferGeometry[], roof: string, seed: number, from: number, to: number, at: (u: number) => [number, number], skip = (_u: number) => false) {
  const tiles = scene.getObjectByName(roof);
  if (!tiles) { console.warn(`frost: no ${roof}`); return; }
  tiles.updateWorldMatrix(true, true);
  for (let u = from, i = 0; u < to; u += .07 + .05 * hash(seed + i), i++) {
    const k = seed * 1000 + i;
    if (hash(k) < .22 || skip(u)) continue;                      // gaps along the eave
    const len = .07 + .46 * hash(k + 1) ** 2.5, r = .014 + .03 * hash(k + 2) * (.4 + len * 1.4);
    const [x, z] = at(u), y = underside(tiles, x, z);
    if (y === undefined) continue;
    out.push(new ConeGeometry(r, len, 5, 1).rotateX(Math.PI).translate(x, y + .02 - len / 2, z));
  }
}

function icicles(front: Group) {
  const gs: BufferGeometry[] = [];
  const sz = (TAV_LEN + JETTY) / TAV_LEN, centre = -TAV_LEN / 2 + JETTY / 2;
  const front0 = centre + FRONT_END * sz;                           // facade coordinates
  for (const s of [-1, 1]) row(gs, 'Roof_RoundTiles_6x14', s + 2, front0 - 9, front0 - .05, z => [s * EAVE, z]);
  const zc = (WING.z0 + WING.z1) / 2 - GATE_Z;
  row(gs, 'Roof_RoundTiles_4x4', 7, WING_EAVE.x0 + .1, WING_EAVE.x1 - .05, x => [x, zc + WING_EAVE.z],
    x => Math.abs(x - LANTERN_X) < .25);
  const ice = new MeshStandardMaterial({ color: 0x9fb4d0, roughness: .2, metalness: 0 });
  ice.emissive.setRGB(.01, .015, .025);                             // a cold sheen where the moon misses them
  front.add(new Mesh(mergeGeometries(gs), ice));
}

/** a low mound: an ellipsoid sunk into the ground so only its gentle top shows */
function mound(x: number, z: number, rx: number, ry: number, rz: number, turn: number) {
  const g = new SphereGeometry(1, 14, 8).scale(rx, ry, rz).rotateY(turn).translate(x, surfaceY(x, z) - ry * .5, z);
  // thinning out to nothing where it meets the ground: a solid one drew a hard line along the track
  const p = g.attributes.position, c = new Float32Array(p.count * 4).fill(1);
  for (let i = 0; i < p.count; i++) c[i * 4 + 3] = (p.getY(i) - surfaceY(p.getX(i), p.getZ(i))) / (ry * .4);
  return g.setAttribute('color', new BufferAttribute(c, 4));
}

function banks(startZ: number) {
  const gs: BufferGeometry[] = [], step = .6 / Q.forest;
  // along the track: the snow pushed aside by the cart, from the walk's start to the yard
  for (let z = startZ + 6, i = 0; z > GATE_Z + 10; z -= step + .3 * hash(i), i++) {
    const turn = Math.atan(pathX(z - .5) - pathX(z + .5));
    for (const s of [-1, 1]) {
      const k = i * 2 + (s + 1) / 2;
      if (!dry(pathX(z) + s * 1.5, z, .6)) continue;               // no bank across the brook (the bridge)
      if (look.thaw && Math.sin(z * .9 + s * 2) + Math.sin(z * .37) < look.thaw) continue;   // melted through: a stretch here and there
      // long, low and overlapping, so they run together into one bank (shorter ones read
      // as a row of snowballs)
      gs.push(mound(pathX(z) + s * (1.5 + .18 * hash(k + 11)), z + (hash(k + 13) - .5) * .3,
        .38 + .12 * hash(k + 17), .05 + .04 * hash(k + 19), .95 + .4 * hash(k + 23), turn));
    }
  }
  // against the walls the wind piles it: the hall's left side and the wing's outer side
  for (let z = GATE_Z - 1.4, i = 0; z > TAV_END + 1; z -= 1.15, i++)
    gs.push(mound(-TAV_HW - .2, z, .42 + .1 * hash(i + 40), .2 + .08 * hash(i + 41), .75, 0));
  for (let z = WING.z0 - .3, i = 0; z > WING.z1; z -= 1.1, i++)
    gs.push(mound(WING.x1 + .22, z, .4, .18 + .07 * hash(i + 60), .7, 0));
  const snow = new MeshStandardMaterial({ roughness: 1, vertexColors: true, transparent: true, depthWrite: false });
  snow.color.copy(SNOW);
  groundLit(snow);
  const mesh = castsNone(new Mesh(mergeGeometries(gs), snow));
  mesh.renderOrder = -1;                              // the ground's: under the contact shadows and the mist
  scene.add(mesh);
}

export function buildFrost(front: Group, startZ: number) {
  if (!look.snow) return;
  icicles(front);
  banks(startZ);
}
