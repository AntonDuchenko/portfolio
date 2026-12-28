import { BufferAttribute, BufferGeometry, CanvasTexture, Mesh, MeshBasicMaterial } from 'three';
import { scene } from './stage';
import { surfaceY } from './terrain';

/* Contact shadows: a soft dark patch on the ground under whatever stands on it — trees,
   rocks, bushes, the lantern posts, the yard's barrels and cart, the foot of the walls, the
   hall's tables and benches. The cast shadows (shadowMaps.ts) come from the moon and the
   lamps only; this is the dark right at the foot of a thing, where the sky does not reach
   either. Without it things sat on the ground like cut-outs laid over it.

   One mesh for all of them (one draw call): each patch is an ellipse on a small grid, laid
   over the rendered ground or flat on a floor, with its own depth of shade. The walk's trees are recycled ahead of the camera, and their patches with them
   (`moveShadow`). */

export interface Patch {
  x: number; z: number;
  /** half-sizes, m (rz defaults to rx) and the turn about y */
  rx: number; rz?: number; ry?: number;
  /** how dark at the centre, 0…1 */
  k: number;
  /** a floor's height; omitted: on the terrain */
  y?: number;
}

const patches: Patch[] = [];
/** each patch's first vertex in the mesh, and the cells across it */
const laid: { first: number; n: number }[] = [];
let mesh: Mesh | null = null;

function shadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,.8)'); g.addColorStop(.6, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new CanvasTexture(c);
}

/** reserves a patch (before `buildShadows`); returns its index for `moveShadow` */
export function addShadow(p: Patch): number {
  if (mesh) throw new Error('shadows: added after the mesh was built');
  patches.push(p); return patches.length - 1;
}

/** cells across a patch: a wide one has the ground's bends to follow */
const cells = (p: Patch) => p.y === undefined && Math.max(p.rx, p.rz ?? 0) > WIDE ? 6 : 2;
const WIDE = .7;                                     // m
const LIFT = .02;                                    // m, and the polygon offset (hard rule 1)

/** lays patch `i` over the ground: every vertex stands on the rendered surface. (A flat patch
 *  tilted to it dived under the bends, and on snow its edge showed as black teeth.) */
function write(positions: BufferAttribute, i: number) {
  const p = patches[i], rz = p.rz ?? p.rx, ry = p.ry ?? 0, c = Math.cos(ry), s = Math.sin(ry), { first, n } = laid[i];
  for (let v = 0; v < (n + 1) ** 2; v++) {
    const a = (v % (n + 1) / n * 2 - 1) * p.rx, b = (Math.floor(v / (n + 1)) / n * 2 - 1) * rz;
    const x = p.x + a * c + b * s, z = p.z - a * s + b * c;
    positions.setXYZ(first + v, x, (p.y ?? surfaceY(x, z)) + LIFT, z);
  }
}

/** a recycled tree's patch follows it (radius 0 hides it) */
export function moveShadow(i: number, x: number, z: number, r: number) {
  const p = patches[i];
  p.x = x; p.z = z; p.rx = r; p.rz = r;
  if (!mesh) return;
  const positions = mesh.geometry.getAttribute('position') as BufferAttribute, { first, n } = laid[i];
  write(positions, i);
  positions.addUpdateRange(first * 3, (n + 1) ** 2 * 3); positions.needsUpdate = true;   // this patch only
}

/** once everything has added its patches */
export function buildShadows() {
  const mat = new MeshBasicMaterial({
    map: shadowTexture(), transparent: true, depthWrite: false, vertexColors: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  });
  // the shade per patch rides in the vertex colour's red channel, as a factor on alpha
  mat.customProgramCacheKey = () => 'contactShadow';
  mat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>',
      'diffuseColor.a *= vColor.r;\ndiffuseColor.rgb = vec3(0.);');
  };
  const uv: number[] = [], shade: number[] = [], index: number[] = [];
  for (const p of patches) {
    // a walk tree is reserved at radius 0 and gets its size later (forest.ts)
    const n = p.rx ? cells(p) : 6, first = shade.length / 3;
    laid.push({ first, n });
    for (let v = 0; v < (n + 1) ** 2; v++) { uv.push(v % (n + 1) / n, Math.floor(v / (n + 1)) / n); shade.push(p.k, p.k, p.k); }
    for (let c = 0; c < n * n; c++) {
      const a = first + c + Math.floor(c / n), b = a + n + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new BufferGeometry(), positions = new BufferAttribute(new Float32Array(shade.length), 3);
  g.setAttribute('position', positions).setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
    .setAttribute('color', new BufferAttribute(new Float32Array(shade), 3)).setIndex(index);
  patches.forEach((_, i) => { write(positions, i); });
  const m = new Mesh(g, mat);
  m.renderOrder = 1;                                 // after the ground, before the leaves' cut-outs blend
  m.frustumCulled = false;                           // spread along the whole walk and into the hall
  scene.add(m); mesh = m;
}
