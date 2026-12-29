import {
  BoxGeometry, type BufferGeometry, Color, Float32BufferAttribute, Matrix4, Mesh,
  MeshStandardMaterial, type Object3D, Quaternion, SphereGeometry, TorusGeometry, Vector3
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kitMaterial, parts } from './assets';
import { leafy, LIT_FROM_ABOVE } from './foliage';
import { NEEDLES, snowy } from './snow';

/* Evergreen decorations: fir sprigs (the window boxes in winter, the Christmas wreaths and
   garlands) and the small painted pieces that go with them (berries, bows, parcels).

   A sprig is two crossed cards of the spruces' own bough (their sheet), alpha-cut and lit from
   above like the bushes (foliage.ts): a ring of them reads as one bushy mass, where the
   first wreath — a smooth torus — read as a plastic ring. Everything here wears one of two
   materials (fir, painted with vertex colours), so mergeStatic turns a whole set of
   decorations into two draw calls. Snow only outdoors (snow.ts): these sit in the hall too.
   No draw from the layout's random stream: a sprig's variation is a hash of its index. */

/** a stable pseudo-random number in [0, 1) for an index */
export const hash = (i: number) => { const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };

let firMat: MeshStandardMaterial | null = null;
/** the fir sprigs' material: the spruces' needles, night green; the lanterns warm it where they reach */
export function fir() {
  if (firMat) return firMat;
  firMat = kitMaterial('forest', 'Leaves_Pine').clone() as MeshStandardMaterial;   // GLTFLoader makes no other kind
  firMat.color.setRGB(.9, 1, .9);
  firMat.customProgramCacheKey = () => 'fir';
  firMat.onBeforeCompile = sh => { sh.fragmentShader = leafy(sh.fragmentShader).replace('#include <normal_fragment_maps>', LIT_FROM_ABOVE); };
  snowy(firMat, .5, true, NEEDLES);
  return firMat;
}

let paintMat: MeshStandardMaterial | null = null;
/** berries, bows, parcels: one material, the colour is in the vertices */
export function painted() {
  if (paintMat) return paintMat;
  paintMat = new MeshStandardMaterial({ vertexColors: true, roughness: .55 });
  snowy(paintMat, .5, true);
  return paintMat;
}

/** a geometry in one colour (sRGB hex), ready to merge with the other painted pieces */
export function paint(g: BufferGeometry, hex: number) {
  const c = new Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new Float32BufferAttribute(a, 3));
  return g;
}

const UP = new Vector3(0, 1, 0);
let twig: BufferGeometry | null = null;
/** One sprig: two crossed cards of a spruce bough's end (scripts/assets/flora.py), `len` long from
 *  `base` along `dir`, turned `roll` about it */
export function sprig(base: Vector3, dir: Vector3, len: number, roll: number): BufferGeometry {
  twig ??= parts('forest', 'sprig')[0].geometry;
  const q = new Quaternion().setFromUnitVectors(UP, dir.clone().normalize())
    .multiply(new Quaternion().setFromAxisAngle(UP, roll));
  return twig.clone().applyMatrix4(new Matrix4().compose(base, q, new Vector3(len, len, len)));
}

/** a mesh of sprigs (one geometry) */
export const sprigs = (gs: BufferGeometry[]) => new Mesh(mergeGeometries(gs), fir());
/** a mesh of painted pieces (one geometry) */
export const pieces = (gs: BufferGeometry[]) => new Mesh(mergeGeometries(gs), painted());

export const RED = 0x8e1414, GOLD = 0xc99a3a;

/** a cluster of three berries around `at` */
export function berries(at: Vector3, k: number, r = .02): BufferGeometry[] {
  return [0, 1, 2].map(j => {
    const a = j * 2.1 + k;
    return paint(new SphereGeometry(r, 6, 4).translate(at.x + Math.cos(a) * r * 1.3, at.y + Math.sin(a) * r * 1.3, at.z), 0x9a0f12);
  });
}

/** a ribbon bow centred on `at`, facing +z turned `ry` about y: two loops, a knot, two tails */
export function bow(at: Vector3, size: number, hex = RED, ry = 0): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    out.push(paint(new TorusGeometry(.05, .014, 5, 12).scale(1, .62, .5).rotateZ(s * .5)
      .translate(s * .05, .012, 0), hex));
    out.push(paint(new BoxGeometry(.026, .1, .006).rotateZ(s * .35).translate(s * .028, -.055, 0), hex));
  }
  out.push(paint(new SphereGeometry(.02, 6, 4), hex));
  return out.map(g => g.scale(size, size, size).rotateY(ry).translate(at.x, at.y, at.z));
}

export interface Parcel {
  x: number; ground: number; z: number;
  size: [number, number, number];
  /** the paper and the ribbon, sRGB */
  hex: number; ribbon: number;
  ry: number;
}
/** a wrapped parcel standing on `ground` at (x, z): the box, a ribbon both ways, a bow on top */
export function parcel({ x, ground, z, size, hex, ribbon, ry }: Parcel) {
  const [w, h, d] = size, turn = new Matrix4().makeRotationY(ry);
  const out = [
    paint(new BoxGeometry(w, h, d), hex),
    paint(new BoxGeometry(w + .008, h + .008, .035), ribbon),
    paint(new BoxGeometry(.035, h + .008, d + .008), ribbon),
    ...bow(new Vector3(0, h / 2 + .03, 0), .7, ribbon, .6)
  ];
  return out.map(g => g.applyMatrix4(turn).translate(x, ground + h / 2 - .01, z));   // 1 cm into the ground (hard rule 1)
}

export interface WindowBox {
  /** its centre, its soil's height and its length */
  x: number; top: number; z: number; w: number;
  berries: boolean;
  seed: number;
}
/** Window boxes (the theme's `boxes`): fir sprigs fanning up and out of the soil — the
 *  flowers' place in winter — with berries among them if asked. Sprig ends 2 cm into the
 *  soil (hard rule 3). */
export function evergreenBox(parent: Object3D, { x, top, z, w, berries: withBerries, seed }: WindowBox) {
  const gs: BufferGeometry[] = [], red: BufferGeometry[] = [];
  const n = 28;
  for (let i = 0; i < n; i++) {
    const k = seed * 100 + i, u = (i + .5) / n - .5;
    const base = new Vector3(x + u * (w - .12), top - .02, z + (hash(k) - .5) * .14);
    // fan out along the box and up, the front ones leaning out over its edge (+z)
    const dir = new Vector3(u * 1.3 + (hash(k + 7) - .5) * .6, .75 + .6 * hash(k + 3), (hash(k + 5) - .25) * .9);
    gs.push(sprig(base, dir, .3 + .16 * hash(k + 11), hash(k + 13) * 3));
    if (withBerries && i % 3 === 1) red.push(...berries(base.clone().add(dir.normalize().multiplyScalar(.16)), k));
  }
  parent.add(sprigs(gs));
  if (red.length) parent.add(pieces(red));
}
