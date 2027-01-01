import { CatmullRomCurve3, Vector3 } from 'three';
import { GATE_Z } from '../config';
import { look } from '../theme/themes';
import { BRIDGE, BROOK } from './brookShape';

/* Footprints in the snow (the theme's `sweethearts`): one pair of boots goes ahead of the visitor
   from the start of the walk; at the bridge a smaller pair comes out of the forest on the right,
   and from there the two walk side by side to the door.

   Pressed into the snow and the mud by the shader that paints them (terrain.ts), so there is no
   draw call and nothing to z-fight; none on the bridge, whose planks the thaw has bared. Along the
   path the steps are a formula of the position; the way out of the forest is a curve, its steps
   worked out here. */

const STRIDE = { first: .62, second: .54 };          // m from one foot to the other
const SIZE = { first: 1, second: .82 };              // × a boot 0.3 m long
const APART = .1;                                    // m each foot stands off its walker's line
/** the second walker's way from the trees to the path, [x, z] */
const OUT_OF_THE_WOODS: readonly (readonly [number, number])[] =
  [[14, -82.4], [11, -83.6], [8.4, -84.9], [6, -86], [3.6, -86.5], [1.5, -86.8], [.55, -87.3], [.3, -88]];
const JOINS = OUT_OF_THE_WOODS[OUT_OF_THE_WOODS.length - 1][1];

interface Step { x: number; z: number; /** the way it points: a unit vector */ dx: number; dz: number }
function stepsOutOfTheWoods(): Step[] {
  const curve = new CatmullRomCurve3(OUT_OF_THE_WOODS.map(([x, z]) => new Vector3(x, 0, z)));
  const n = Math.round(curve.getLength() / STRIDE.second);
  return Array.from({ length: n }, (_, i) => {
    const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n), side = i % 2 ? APART : -APART;
    return { x: p.x - t.z * side, z: p.z + t.x * side, dx: t.x, dz: t.z };
  });
}
const woods = look.sweethearts ? stepsOutOfTheWoods() : [];

const TRAIL_ROOM = .6;                               // m
/** false on the way out of the forest, for what is strewn along the path */
export const offTheTrail = (x: number, z: number): boolean => woods.every(s => Math.hypot(x - s.x, z - s.z) > TRAIL_ROOM);

const f = (v: number) => v.toFixed(3);
const xs = woods.map(s => s.x), zs = woods.map(s => s.z), REACH = .3;   // m: a print's half length and a margin

/** `treadsAlong(p, px)`: how deep the snow is pressed at p (x from the path's middle, z), 0…1;
 *  `px`: metres a pixel covers in x and z — a print smaller than that melts into its average
 *  instead of shimmering. Each walker's left and right feet are two rows of prints. */
export const TREADS_GLSL = look.sweethearts ? /* glsl */`
float soleHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// a boot: the ball and the heel; d from its middle, +y towards the toe
float sole(vec2 d, float size, vec2 px) {
  vec2 ball = vec2(.054, .105) * size, heel = vec2(.045, .07) * size, soft = px * .5;
  float b = length((d - vec2(0., .052 * size)) / (ball + soft)), h = length((d + vec2(0., .09 * size)) / (heel + soft));
  float both = -log(exp(-3. * b) + exp(-3. * h)) / 3.;   // run together in a waist: apart they were two dots
  vec2 kept = ball / (ball + soft);
  return (1. - smoothstep(.7, .98, both)) * kept.x * kept.y;
}
// from: where the walk starts; the prints are whole ones, there and at the door
float walker(vec2 p, vec2 px, float off, float stride, float size, float from) {
  float deep = 0.;
  for (int k = 0; k < 2; k++) {
    float half2 = float(k) * .5, side = k == 0 ? -1. : 1.;
    float i = floor(p.y / (2. * stride) + half2), cz = (i + .5 - half2) * 2. * stride;
    if (cz > from || cz < ${f(GATE_Z + 1.2)}) continue;
    float h = soleHash(vec2(i, side + size * 9.)), h2 = soleHash(vec2(i + 40., side));
    vec2 d = vec2(p.x - off - side * ${f(APART)} - (h - .5) * .05, cz - p.y + (h2 - .5) * .08);
    float a = -side * .1 + (h2 - .5) * .22;            // toes a little out, never twice the same
    deep = max(deep, sole(vec2(d.x + a * d.y, d.y - a * d.x), size, px) * (.8 + .2 * h));
  }
  return deep;
}
float treadsAlong(vec2 p, vec2 px) {
  if (abs(p.x) > .8 || p.y < ${f(GATE_Z + 1)}) return 0.;   // the path's end
  // alone in the middle of the track; he makes room on the bridge
  float deep = walker(p, px, mix(-.32, -.15, smoothstep(${f(BROOK.z - BRIDGE.half)}, ${f(BROOK.z + BRIDGE.half)}, p.y)), ${f(STRIDE.first)}, ${f(SIZE.first)}, 1e3);
  return max(deep, walker(p, px, .3, ${f(STRIDE.second)}, ${f(SIZE.second)}, ${f(JOINS)}));
}` : '';

/** `lingers(w)`: more snow (snow.ts `snowDepth`) along the second walker's way, or their prints were
 *  dark on dark grass and nobody saw where the two met */
export const LINGERS_GLSL = look.sweethearts ? /* glsl */`
float offTheLine(vec2 p, vec2 a, vec2 b) { vec2 l = b - a; return length(p - a - l * clamp(dot(p - a, l) / dot(l, l), 0., 1.)); }
float lingers(vec2 w) {
  float off = 9.;
  ${OUT_OF_THE_WOODS.slice(1).map((to, i) => `off = min(off, offTheLine(w, vec2(${OUT_OF_THE_WOODS[i].map(f).join(',')}), vec2(${to.map(f).join(',')})));`).join('\n  ')}
  return .4 * (1. - smoothstep(.5, 2., off));
}` : 'float lingers(vec2 w) { return 0.; }';

/** `treadsFromTheWoods(w, px)`: the same for the second walker's way to the path, w in the world */
export const WOODS_GLSL = look.sweethearts ? /* glsl */`
const vec4 WOODS[${woods.length}] = vec4[${woods.length}](${woods.map(s => `vec4(${[s.x, s.z, s.dx, s.dz].map(f).join(',')})`).join(', ')});
float treadsFromTheWoods(vec2 w, vec2 px) {
  if (w.x < ${f(Math.min(...xs) - REACH)} || w.x > ${f(Math.max(...xs) + REACH)} || w.y < ${f(Math.min(...zs) - REACH)} || w.y > ${f(Math.max(...zs) + REACH)}) return 0.;
  float deep = 0.;
  for (int i = 0; i < ${woods.length}; i++) {
    vec2 d = w - WOODS[i].xy, to = WOODS[i].zw;
    if (dot(d, d) > ${f(REACH * REACH)}) continue;
    vec2 across = vec2(-to.y, to.x);
    deep = max(deep, sole(vec2(dot(d, across), dot(d, to)), ${f(SIZE.second)}, abs(across) * px.x + abs(to) * px.y));
  }
  return deep;
}` : '';
