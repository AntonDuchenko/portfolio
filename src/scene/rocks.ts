import type { MeshStandardMaterial } from 'three';
import { look } from '../theme/themes';
import { kitMaterial, type Part, parts } from './assets';
import { snowy } from './snow';

/* The stones: field rocks, the boulders at the path's edge, pebbles. Sculpted in Blender
   (scripts/assets/stones.py), their cracks and pits baked into the colour and the normals; what
   makes two of one model differ is the shader's: a tone of its own, patches of rust, and moss on
   what faces up (none under snow). One material for all of them. */

const NOISE = /* glsl */`
varying vec3 vRock;
float rh(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float rn(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(rh(i), rh(i + vec3(1, 0, 0)), f.x), mix(rh(i + vec3(0, 1, 0)), rh(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(rh(i + vec3(0, 0, 1)), rh(i + vec3(1, 0, 1)), f.x), mix(rh(i + vec3(0, 1, 1)), rh(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

const COLOUR = /* glsl */`
{
  float big = rn(vRock * 2.3);
  diffuseColor.rgb *= .6 + .7 * big;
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
  stone = kitMaterial('forest', 'stone') as MeshStandardMaterial;   // GLTFLoader makes no other kind
  stone.color.setRGB(.21, .23, .25);                  // × its picture, linear: night grey, a touch under the ground's value
  stone.customProgramCacheKey = () => 'stone';
  stone.onBeforeCompile = sh => {
    // world-sized patches, different on every stone
    sh.vertexShader = 'varying vec3 vRock;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
vRock = position;
#ifdef USE_INSTANCING
vRock = position * length(instanceMatrix[0].xyz) + fract(instanceMatrix[3].xyz * .37) * 9.;
#endif`);
    sh.fragmentShader = NOISE + '\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + COLOUR)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (look.snow ? '' : MOSS));
  };
  snowy(stone, .4);
  return stone;
}

export function stoneParts(kind: 'rock' | 'edge_rock' | 'edge_slab' | 'pebble'): Part[] {
  const material = stoneMaterial();
  return parts('forest', kind).map(p => ({ ...p, material }));
}
