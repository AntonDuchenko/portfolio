import type { Material, MeshStandardMaterial } from 'three';
import { snowy } from './snow';
import { windy } from './wind';

/* Foliage materials for leaf-card models (bushes, broadleaf crowns). Lit by their own
   normals, the cards facing away from the moon went black and the plants read as paper
   cut-outs; lit as if every leaf faced up (85 %), they shade like one leafy mass and keep
   the texture's detail. Darker towards the roots (the model's own height, 0 at its ground
   line → `fade` m): with the light from above the base was as bright as the crown and the
   plant sat on the ground like a cut-out laid over it. Matte: facing up, a gloss caught the
   moon as a grey haze. `recolor` is GLSL run on diffuseColor after the texture. */

/** `k`: how far the leaf's own normal is turned up, 0…1 */
export const litFromAbove = (k: number) =>
  `#include <normal_fragment_maps>\nnormal = normalize(mix(normal, (viewMatrix * vec4(0., 1., 0., 0.)).xyz, ${k.toFixed(2)}));`;
export const LIT_FROM_ABOVE = litFromAbove(.85);

/** GLSL: the kit's day greens drained for the night, as the eye sees them by moonlight (the
 *  building's own grade: grade.ts) — at full strength the reeds glowed yellow */
export const MOONLIT_GREENS = `{
  float grey = dot(diffuseColor.rgb, vec3(.3, .62, .08));
  diffuseColor.rgb = mix(vec3(grey), diffuseColor.rgb, .38);
}`;

/** Leaves have no gloss: with the moon ahead of the visitor even a rough surface's highlight
 *  grazes it, and the autumn crowns and the grass went white at the tips. Run on the fragment
 *  shader. */
export const matte = (fragment: string) =>
  fragment.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.);');

/** how deep the moon's shadow falls on leaves, 0…1: they let light through (shadowMaps.ts
 *  reads it). At 1 the shaded half of a gold crown was brown. */
const LEAF_SHADE = .5;

/** `wind`: the model's height and its tip's swing, m (wind.ts) */
export function foliage(m: Material, recolor = '', fade = .8, wind: [number, number] = [1.2, .04]) {
  const g = (m as MeshStandardMaterial).clone();
  g.roughness = 1;
  g.metalness = 0;
  g.userData.shade = LEAF_SHADE;
  g.customProgramCacheKey = () => `foliage${fade}${recolor}`;   // the default key is the hook's source, alike for all
  g.onBeforeCompile = sh => {
    sh.vertexShader = 'varying float vFoliageY;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFoliageY = position.y;');
    sh.fragmentShader = 'varying float vFoliageY;\n' + matte(sh.fragmentShader)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + recolor
        + `\ndiffuseColor.rgb *= mix(.3, 1., smoothstep(-.05, ${fade.toFixed(2)}, vFoliageY));`)
      .replace('#include <normal_fragment_maps>', LIT_FROM_ABOVE);
  };
  snowy(g);                                          // winter: snow on the crowns
  windy(g, ...wind);
  return g;
}

/** GLSL: the texture's brightness (red-weighted: works for green and red leaf textures)
 *  times a linear colour */
export const tinted = (r: number, g: number, b: number) =>
  `diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(.75, .2, .05))) * vec3(${r}, ${g}, ${b});`;

/** GLSL: the texture's value (its brightest channel) times a linear colour — a new hue on
 *  any texture's pattern (the red-weighted brightness above left green ferns and violet
 *  flowers nearly black) */
export const repainted = (r: number, g: number, b: number) =>
  `diffuseColor.rgb = vec3(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b))) * vec3(${r}, ${g}, ${b});`;
