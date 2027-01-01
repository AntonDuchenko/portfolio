import type { Material, MeshStandardMaterial } from 'three';
import { litAsCoat } from './animals';
import { LEAVES, snowy } from './snow';
import { type Sway, windy } from './wind';

/* Foliage materials for leaf-card models (bushes, broadleaf crowns). Lit by their own
   normals, the cards facing away from the moon went black and the plants read as paper
   cut-outs; turned a third of the way up, they shade like one leafy mass and keep
   the texture's detail. Darker towards the roots (the model's own height, 0 at its ground
   line → `fade` m): with the light from above the base was as bright as the crown and the
   plant sat on the ground like a cut-out laid over it. Matte: facing up, a gloss caught the
   moon as a grey haze. `recolor` is GLSL run on diffuseColor after the texture. */

/** `k`: how far the leaf's own normal is turned up, 0…1 */
export const litFromAbove = (k: number) =>
  `#include <normal_fragment_maps>\nnormal = normalize(mix(normal, (viewMatrix * vec4(0., 1., 0., 0.)).xyz, ${k.toFixed(2)}));`;
export const LIT_FROM_ABOVE = litFromAbove(.65);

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

/** a card's back is its front's light seen through it, dimmer: turned from the sky and lit as a
 *  surface of its own it was a black patch in the crown */
const UNDERSIDE = .7;

/** Needles and thin leaves let light through: it wraps round the crown, and against the moon the
 *  tips glow. Cut-outs are kept from thinning out with distance: averaged down, a needle's alpha falls
 *  under the test, and the far crowns turned to combs. A card seen edge-on fades out: it drew a bright
 *  line through the crown, or smeared its leaves into stripes (`edgeOn`: from which sine of the angle on
 *  it is whole; 0: no card, a leaf modelled as it is). Run on the fragment shader. */
export const leafy = (fragment: string, edgeOn = .22) => matte(litAsCoat(fragment))
  .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
if (!gl_FrontFacing) {
  normal = -normal; diffuseColor.rgb *= ${UNDERSIDE.toFixed(2)};
  #ifdef USE_NORMALMAP_TANGENTSPACE
  tbn[2] = normal;
  #endif
}`)
  .replace('#include <color_fragment>', '#include <color_fragment>\ncoatThin = .55;')
  .replace('#include <alphatest_fragment>', /* glsl */`
#if defined( USE_MAP ) && defined( USE_ALPHATEST )
{
  vec2 texel = vMapUv * vec2(textureSize(map, 0)), across = dFdx(texel), along = dFdy(texel);
  diffuseColor.a *= 1. + .25 * max(0., .5 * log2(max(dot(across, across), dot(along, along))));${edgeOn ? `
  vec3 card = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  diffuseColor.a *= smoothstep(${(edgeOn / 5).toFixed(3)}, ${edgeOn.toFixed(2)}, abs(dot(card, normalize(vViewPosition))));` : ''}
}
#endif
#include <alphatest_fragment>`);

/** how deep the moon's shadow falls on leaves, 0…1: they let light through (shadowMaps.ts
 *  reads it). At 1 the shaded half of a gold crown was brown. */
const LEAF_SHADE = .5;

/** edgeOn for blossom: pale, a card's smeared petals show as bright stripes at a wider angle than leaves do */
export const BLOSSOM_EDGE = .7;

/** `wind`: the model's height, m, and how it sways (wind.ts); `edgeOn`: see leafy */
export function foliage(m: Material, recolor = '', fade = .35, wind: [number, Sway] = [1.2, { reach: .04 }], edgeOn = .42) {
  const g = (m as MeshStandardMaterial).clone();
  g.roughness = 1;
  g.metalness = 0;
  g.userData.shade = LEAF_SHADE;
  g.customProgramCacheKey = () => `foliage${fade}${edgeOn}${recolor}`;   // the default key is the hook's source, alike for all
  g.onBeforeCompile = sh => {
    sh.vertexShader = 'varying float vFoliageY;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFoliageY = position.y;');
    sh.fragmentShader = 'varying float vFoliageY;\n' + leafy(sh.fragmentShader, edgeOn)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + recolor
        + `\ndiffuseColor.rgb *= mix(.45, 1., smoothstep(-.05, ${fade.toFixed(2)}, vFoliageY));`)
      .replace('#include <normal_fragment_maps>', litFromAbove(.35));
  };
  snowy(g, .5, false, LEAVES);                       // winter: snow on the crowns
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
