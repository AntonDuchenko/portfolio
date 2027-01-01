import { Color, type Material } from 'three';
import { GATE_Z, JETTY, STOREY, TAV_END, TAV_HW } from '../config';
import { Q } from '../quality';
import { look } from '../theme/themes';
import { LINGERS_GLSL } from './footprints';

/* Snow on whatever faces up (the theme's `snow`, winter): pine boughs, rocks, roofs, bushes.
   Laid over a material's own shader edits (foliage, recolour), never instead of them: the
   world-space normal decides how much of the surface is white — from a 30° slope up to
   flat. The normal is read before foliage bends it upwards, so bushes keep their sides.

   `outdoors`: for the kit materials the facade shares with the hall (barrels, crates, the
   cart, beams, the sign): the world position decides too — no snow inside the hall's
   walls, nor under the jetty (to 20 cm past its edge), whose deck keeps the door, the
   sills, the bench and the garland dry. */

const THAW = look.thaw ?? 0;
// linear, moonlit: blue-white, not paper-white; melting, it is greyer and warmer
export const SNOW = THAW ? new Color().setRGB(.265, .27, .285) : new Color().setRGB(.26, .29, .36);

/** `snowLeft(w)`: where melting snow still lies on the ground at w (x, z), 0…1 — in patches, whole
 *  ones in the hollows of a slow noise, ragged at their edges. For the theme's `thaw` only. */
export const THAW_GLSL = /* glsl */`
float meltHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float meltNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(meltHash(i), meltHash(i + vec2(1, 0)), f.x), mix(meltHash(i + vec2(0, 1)), meltHash(i + vec2(1, 1)), f.x), f.y);
}
${LINGERS_GLSL}
float snowDepth(vec2 w) { return meltNoise(w * .21 + 2.) * .6 + meltNoise(w * .8 + 5.) * .28 + meltNoise(w * 3.3) * .1 + meltNoise(w * 12.) * .03 + lingers(w) - ${THAW.toFixed(2)}; }
float snowLeft(vec2 w) { return smoothstep(-.012, .024, snowDepth(w)); }`;

const OUTDOORS = /* glsl */`
varying vec3 vSnowW;
float snowOutdoors(vec3 p) {
  bool hall = abs(p.x) < ${TAV_HW.toFixed(2)} && p.z < ${GATE_Z.toFixed(2)} && p.z > ${TAV_END.toFixed(2)};
  bool jetty = abs(p.x) < ${(TAV_HW + .2).toFixed(2)} && p.z < ${(GATE_Z + JETTY + .35).toFixed(2)} && p.y < ${(STOREY - .1).toFixed(2)};
  return hall || jetty ? 0. : 1.;
}`;
// after project_vertex: `transformed` is the model-space position (instancing applied here)
const WORLD_POS = /* glsl */`
{
  vec4 snowW = vec4(transformed, 1.);
  #ifdef USE_INSTANCING
  snowW = instanceMatrix * snowW;
  #endif
  vSnowW = (modelMatrix * snowW).xyz;
}`;

/** Snow on a card of the forest's sheet lies in lumps: on its twigs and leaves, not in the dark
 *  between them (`grain`: the picture's green there and here, linear), and dimmer inside the crown,
 *  whose shade is in the vertices' colour. Laid evenly it turned the cards to white paper. */
export interface Grain { from: number; to: number; heaped: boolean }
export const LEAVES: Grain = { from: .16, to: .5, heaped: false };
/** A spruce's paw carries one heap: snow bridges the gaps between the twigs and only their ends stick
 *  out of it. Laid twig by twig it was a black and white net, which boiled as the visitor walked and
 *  hid the tree's tiers. */
export const NEEDLES: Grain = { from: .02, to: .1, heaped: true };
const HEAP_LOD = Q.tier === 'high' ? 4 : 3;   // 3 cm of a twig, the widest gap snow bridges: 16 texels of the 2048 px sheet, 8 of the low tier's
const LUMPS = ({ from, to, heaped }: Grain) => /* glsl */`
  float lump = smoothstep(${from.toFixed(3)}, ${to.toFixed(3)}, texture2D(map, vMapUv, 2.).g);${heaped ? `
  lump = mix(lump * .6, .75 + .35 * smoothstep(.3, .8, textureLod(map, vMapUv, ${(HEAP_LOD + .5).toFixed(1)}).a), smoothstep(0., .5, heap));
  normal = normalize(mix(normal, normalize(vNormal), heap * .85));` : ''}
  float lit = mix(.3, 1., vColor.g) * mix(.55, 1.1, lump);`;
/** before the alpha test: how thick the heap lies here, and the gaps under it closed */
const HEAP = (amount: number, outdoors: boolean) => /* glsl */`
float heap = smoothstep(${(.17 + THAW * .3).toFixed(2)}, ${(.4 + THAW * .3).toFixed(2)}, textureLod(map, vMapUv, ${HEAP_LOD.toFixed(1)}).a)
  * smoothstep(${(.1 + THAW * .7).toFixed(2)}, ${(.5 + THAW * .7).toFixed(2)}, inverseTransformDirection(normalize(vNormal), viewMatrix).y) * ${amount.toFixed(2)}${outdoors ? ' * snowOutdoors(vSnowW)' : ''};
diffuseColor.a = max(diffuseColor.a, heap);
#include <alphatest_fragment>`;

const GLSL = (amount: number, from: number, outdoors: boolean, grain?: Grain) => `
{${grain ? LUMPS(grain) : ''}
  float snowUp = inverseTransformDirection(normal, viewMatrix).y;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${SNOW.r.toFixed(3)}, ${SNOW.g.toFixed(3)}, ${SNOW.b.toFixed(3)})${grain ? ' * lit' : ''},
    smoothstep(${from.toFixed(2)}, ${(from + .35).toFixed(2)}, snowUp) * ${amount.toFixed(2)}${outdoors ? ' * snowOutdoors(vSnowW)' : ''}${grain ? ' * lump' : ''} * float(gl_FrontFacing));
}`;

const MELTED = .8;                                    // a full thaw leaves the slopes this much (of the cosine) barer
const done = new WeakSet<Material>();
/** `from`: the cosine of the steepest slope that holds snow (0.5 = 60°; roofs hold it
 *  steeper — their tiles are cut in steps); `grain`: a card of the forest's sheet */
export function snowy(m: Material, from = .5, outdoors = false, grain?: Grain): void {
  const amount = look.snow ?? 0;
  if (!amount || done.has(m)) return;
  done.add(m);
  from += THAW * MELTED;
  const before = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => key() + `|snow${amount}${from}${outdoors ? 'out' : ''}${grain ? 'grain' + String(grain.heaped) : ''}`;
  m.onBeforeCompile = (sh, r) => {
    before(sh, r);
    if (outdoors) {
      sh.vertexShader = 'varying vec3 vSnowW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + WORLD_POS);
      sh.fragmentShader = OUTDOORS + '\n' + sh.fragmentShader;
    }
    if (grain?.heaped) sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', HEAP(amount, outdoors));
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + GLSL(amount, from, outdoors, grain));
  };
  m.needsUpdate = true;
}
