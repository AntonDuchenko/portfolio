import type { Material } from 'three';
import { sound } from '../theme/themes';
import { time } from './stage';

/* Wind in the plants: needles, leaves, bushes, ferns and grass sway, more towards their tips,
   each plant on its own phase (its root's place), with a faster flutter on top. A storm
   howled in winter while not a needle moved. The gusts follow the same slow curve as the
   wind one hears (audio/scene.ts: .55 + .45·sin(.13 t)·sin(.041 t)), on the run's clock,
   and the season's wind scales them (autumn ×1.3, winter ×1.2); on top of it they cross the
   forest as waves, 4 m/s, so one tree bows after another. Boughs and fronds nod and swing each on
   its own (whole crowns leaning like boards looked dead — review), leaves flutter. Vertex shader
   only: no draw call, nothing on the CPU. The hall's tree is a copy of the material, and stands
   still indoors. */

export interface Sway {
  /** how far the tip swings at a full gust, m */
  reach: number;
  /** how far a bough's end nods, m per m from the stem. Of instanced plants only: the holiday's tree
   *  keeps still under its bulbs, the ivy is on a wall */
  bough?: number;
  /** how far each leaf's own tip does, m, where every leaf is modelled (across an eighth of the sheet: flora_sheet.py) */
  leaf?: number;
}

// `turn` goes into the phases times a whole number: no seam where the angle jumps from π to -π
const BOUGHS = (nod: number) => /* glsl */`
  #ifdef USE_INSTANCING
  float turn = atan(position.z, position.x + 1e-4);
  transformed.y -= (sin(t * 1.8 + turn * 3. + position.y * 1.7 + root.x * 1.3) * .65 + sin(t * 3.1 + turn * 5. - position.y * 2.3 + root.z) * .35) * length(position.xz) * gust * ${nod.toFixed(4)};
  transformed.xz += vec2(-position.z, position.x) * sin(t * 1.25 + turn * 2. + position.y * 1.1 + root.z) * gust * ${(nod * .7).toFixed(4)};
  #endif`;
const LEAVES = (tip: number) => /* glsl */`
  transformed += objectNormal * sin(t * 5.3 + dot(position, vec3(31., 17., 23.))) * sin(t * .9 + root.x + position.x * 2.) * fract(vMapUv.x * 8.) * gust * ${tip.toFixed(4)};`;

const GLSL = (height: number, { reach, bough, leaf }: Sway, k: number) => /* glsl */`
{
  vec3 root = vec3(0.);
  #ifdef USE_INSTANCING
  root = instanceMatrix[3].xyz;
  #endif
  root = (modelMatrix * vec4(root, 1.)).xyz;
  float t = uWindTime, gust = (.55 + .45 * sin(t * .13) * sin(t * .041)) * (1. + .45 * sin(root.x * .21 - root.z * .17 - t * 1.1));
  float bend = clamp(position.y / ${height.toFixed(2)}, 0., 1.5); bend *= bend * gust * ${(reach * k).toFixed(3)};
  float flutter = sin(t * 7. + dot(position, vec3(3.1, 1.7, 2.3)) + root.x) * .12;
  transformed.x += (sin(t * 1.4 + root.x * .37 + root.z * .23) * .65 + sin(t * 2.9 + root.x * .9) * .25 + flutter) * bend;
  transformed.z += (sin(t * 1.1 + root.z * .31 + root.x * .17) * .45 + flutter * .8) * bend * .7;${bough ? BOUGHS(bough * k) : ''}${leaf ? LEAVES(leaf * k) : ''}
}`;

const STRENGTH = sound.wind ?? 1;
const done = new WeakSet<Material>();
/** `height`: the model's height, m, unscaled */
export function windy(m: Material, height: number, sway: Sway) {
  if (done.has(m)) return;
  done.add(m);
  const move = GLSL(height, sway, STRENGTH), before = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => key() + `|wind${height}|${JSON.stringify(sway)}`;
  m.onBeforeCompile = (sh, rr) => {
    before(sh, rr);
    sh.uniforms.uWindTime = time;
    sh.vertexShader = 'uniform float uWindTime;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + move);
  };
  m.needsUpdate = true;
}
