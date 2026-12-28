import { type BufferGeometry, IcosahedronGeometry, MeshStandardMaterial, Vector3 } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Q } from '../quality';
import { look } from '../theme/themes';
import type { Part } from './assets';
import { hash } from './evergreen';
import { snowy } from './snow';

/* The stones: field rocks, the boulders at the path's edge, pebbles. Made here, not loaded —
   the kits' stones are 34–244 flat triangles, and beside the path every facet showed.

   A worn boulder is a ball cut by a few planes whose edges time has rounded off: for each
   direction the radius is a *soft* minimum over the ball and the cutting planes (broad faces,
   no sharp edges), with a little noise on top. Vertex normals are smooth. The shape is then
   fitted into the box of the kit model it replaces, so nothing that is laid with it moves.

   Their surface is the shader's: mottled grey, dark in the hollows, fine relief in the light,
   and moss on what faces up (none under snow). One material for all of them. */

type Box = readonly [min: readonly [number, number, number], max: readonly [number, number, number]];
interface Shape { box: Box; detail: number; cuts: number; seed: number }

// boxes: the kit models' bounds (Rock_Medium_2, Pebble_Round_1; KayKit Rock_3_A, Rock_3_E)
const SHAPES = {
  rock: { box: [[-1.714, -.051, -1.159], [1.335, 1.848, 1.32]], detail: 4, cuts: 9, seed: 11 },
  edge_rock: { box: [[-.53, -.465, -.415], [.427, .394, .393]], detail: 5, cuts: 8, seed: 23 },
  edge_slab: { box: [[-.556, -.592, -.583], [.589, .696, .598]], detail: 5, cuts: 11, seed: 37 },
  pebble: { box: [[-.22, -.007, -.16], [.263, .088, .195]], detail: 2, cuts: 4, seed: 53 }
} as const satisfies Record<string, Shape>;
type StoneKind = keyof typeof SHAPES;

/** how sharply the cuts meet: higher — crisper edges */
const EDGE = 9;

/** the rock's radius along a unit direction: the soft minimum of the ball and its cuts */
function radius(d: Vector3, cuts: readonly { n: Vector3; at: number }[]) {
  let sum = Math.exp(-EDGE);                          // the ball, radius 1
  for (const { n, at } of cuts) { const c = d.dot(n); if (c > .05) sum += Math.exp(-EDGE * at / c); }
  return -Math.log(sum) / EDGE;
}

function stoneGeometry({ box: [min, max], detail, cuts, seed }: Shape): BufferGeometry {
  const planes = Array.from({ length: cuts }, (_, i) => {
    const k = seed * 100 + i * 3, y = hash(k) * 2 - 1, a = hash(k + 1) * Math.PI * 2, r = Math.sqrt(1 - y * y);
    return { n: new Vector3(Math.cos(a) * r, y, Math.sin(a) * r), at: .55 + .35 * hash(k + 2) };
  });
  const ball = new IcosahedronGeometry(1, detail);
  ball.deleteAttribute('uv'); ball.deleteAttribute('normal');   // so the seams weld and the normals come out smooth
  const g = mergeVertices(ball), pos = g.attributes.position, d = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    const bumps = .03 * Math.sin(d.x * 5.1 + seed) * Math.sin(d.y * 4.3 + 1.7) + .025 * Math.sin(d.z * 7.7 + d.x * 3.1);
    d.multiplyScalar(radius(d, planes) + bumps);
    pos.setXYZ(i, d.x, d.y, d.z);
  }
  g.computeBoundingBox();
  const b = g.boundingBox!, size = b.getSize(new Vector3());
  g.translate(-b.min.x, -b.min.y, -b.min.z)
    .scale((max[0] - min[0]) / size.x, (max[1] - min[1]) / size.y, (max[2] - min[2]) / size.z)
    .translate(...min);
  g.computeVertexNormals();
  return g;
}

const NOISE = /* glsl */`
varying vec3 vRock;
float rh(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float rn(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(rh(i), rh(i + vec3(1, 0, 0)), f.x), mix(rh(i + vec3(0, 1, 0)), rh(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(rh(i + vec3(0, 0, 1)), rh(i + vec3(1, 0, 1)), f.x), mix(rh(i + vec3(0, 1, 1)), rh(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float relief(vec3 p) { return rn(p * 5.) * .55 + rn(p * 13.) * .3 + rn(p * 31.) * .15; }`;

// the relief's slope in the rock's own space turns the normal: seen in the light, not in the outline
const BUMP = /* glsl */`
{
  float e = .012, h = relief(vRock);
  vec3 slope = (vec3(relief(vRock + vec3(e, 0., 0.)), relief(vRock + vec3(0., e, 0.)), relief(vRock + vec3(0., 0., e))) - h) / e;
  slope = mat3(viewMatrix) * slope;
  normal = normalize(normal - .055 * (slope - normal * dot(slope, normal)));
}`;

const COLOUR = /* glsl */`
{
  float big = rn(vRock * 2.3), fine = relief(vRock);
  diffuseColor.rgb *= (.55 + .55 * big) * (.45 + 1.05 * fine);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 1.02, .84), smoothstep(.55, .8, rn(vRock * 1.4 + 9.)));
}`;

const MOSS = /* glsl */`
{
  float up = inverseTransformDirection(normal, viewMatrix).y;
  float moss = smoothstep(.45, .85, up + (rn(vRock * 6.) - .5) * .7) * smoothstep(.35, .6, rn(vRock * 1.9 + 4.));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03, .046, .02) * (.6 + .8 * rn(vRock * 40.)), moss * .8);
}`;

let stone: MeshStandardMaterial | null = null;
function stoneMaterial() {
  if (stone) return stone;
  stone = new MeshStandardMaterial({ roughness: .94, metalness: 0 });
  stone.name = 'stone';
  stone.color.setRGB(.058, .063, .067);                // linear: night grey, a touch under the ground's value
  const bump = Q.tier === 'high' ? BUMP : '';        // four more reliefs a pixel: not on a phone
  stone.customProgramCacheKey = () => 'stone' + Q.tier;
  stone.onBeforeCompile = sh => {
    // world-sized grain, different on every stone
    sh.vertexShader = 'varying vec3 vRock;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
vRock = position;
#ifdef USE_INSTANCING
vRock = position * length(instanceMatrix[0].xyz) + fract(instanceMatrix[3].xyz * .37) * 9.;
#endif`);
    sh.fragmentShader = NOISE + '\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + COLOUR)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + bump + (look.snow ? '' : MOSS));
  };
  snowy(stone, .4);
  return stone;
}

/** a stone as a one-part model, like `parts()` gives for the kits' */
export function stoneParts(kind: StoneKind): Part[] {
  return [{ geometry: stoneGeometry(SHAPES[kind]), material: stoneMaterial() }];
}
