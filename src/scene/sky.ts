import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { camera } from '../camera/camera';
import { look } from '../theme/themes';
import { fog, scene } from './stage';

/* The night sky: one sphere around the camera, drawn first and at the far plane, so every
   tree and roof stands in front of it and the moon hides behind branches (the old moon
   was a soft additive sprite, a warm blob rather than a moon).
   - gradient: the fog colour at the horizon (the ground fades into it seamlessly) up to a
     dark zenith;
   - stars: one hashed point per lit cell of a 3D grid on the view direction, twinkling;
   - moon: a crisp disc with soft maria and a cool halo, in a fixed direction ahead-right of
     the walk (it moves with the camera, as a moon does);
   - now and then a shooting star;
   - on 1 April the moon is a wheel of cheese with a slice cut ("the moon is made of a greene
     cheese", Heywood 1546: what only a fool can be made to believe);
   - the theme's glow low in the sky behind the tavern (St Valentine's: the first light).
   One draw call. */

// ahead and to the right: the carried torch glows top-left, the two must not overlap
export const MOON_DIR = new Vector3(60, 62, -170).normalize();

const vertexShader = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;                                  // the sphere is centred on the camera
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;                             // depth 1: behind everything
}`;

const MOON = /* glsl */`
    float maria = smoothstep(.45, .75, noise(q * .09 + 3.) * .7 + noise(q * .22) * .3);
    col = mix(col, uMoon * (1. - .28 * maria), disc * uNight);`;

/** x, y and radius of its holes, in the wheel's radii */
const HOLES: readonly (readonly [number, number, number])[] = [
  [-.42, .34, .17], [.16, .55, .1], [-.1, -.12, .2], [-.55, -.32, .12], [.12, -.62, .14], [.02, .2, .07], [-.3, -.66, .08]
];
const CHEESE = /* glsl */`
    // one slice is cut and drawn out a little, upwards: with a slice only missing, it was Pac-Man
    vec2 w = q / 26., out1 = vec2(-.42, .907); vec3 hole;
    float cut = smoothstep(-.02, .02, dot(w, out1) - .93 * length(w)), pit = 0., lit = 0.;
    if (cut > .5) w -= out1 * .17;
    float cheesy = (cut > .5 ? smoothstep(-.02, .02, dot(w, out1) - .93 * length(w)) : 1. - cut) * (1. - smoothstep(.985, 1.015, length(w)));
    ${HOLES.map(h => `hole = vec3(${h.map(v => v.toFixed(2)).join(', ')});
    pit = max(pit, 1. - smoothstep(.85, 1., length(w - hole.xy) / hole.z));
    lit = max(lit, smoothstep(.55, 1., length(w - hole.xy - vec2(-.02, .03)) / hole.z) * (1. - smoothstep(.85, 1., length(w - hole.xy) / hole.z)));`).join('\n    ')}
    vec3 cheese = vec3(2., 1.42, .5) * (1. - .68 * pit + .3 * lit) * (1. - .45 * smoothstep(.88, .93, length(w)));
    col = mix(col, cheese, disc * uNight * cheesy);`;

const fragmentShader = /* glsl */`
uniform vec3 uHorizon, uZenith, uMoonDir, uMoon, uGlow;
uniform float uTime, uNight;
varying vec3 vDir;
float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, smoothstep(-.02, .5, h));
  col += uGlow * exp(-max(h, 0.) * 6.) * pow(max(0., -d.z), 3.) * uNight;
  // stars: fade out towards the misty horizon
  vec3 g = d * 230., cell = floor(g), f = fract(g) - .5;
  float r = hash(cell);
  if (r > .982) {
    float k = (r - .982) / .018;
    float tw = .55 + .45 * sin(uTime * (.8 + 2.4 * k) + r * 61.);
    col += vec3(.7, .8, 1.) * smoothstep(.26, .02, length(f)) * (.35 + 1.4 * k * k) * tw
      * smoothstep(.06, .35, h) * uNight;
  }
  // now and then a shooting star: in about half of the 11 s periods, a streak 0.9 s long
  // across the forward sky, heading down at an angle, brightest at its head
  float period = floor(uTime / 11.), tt = uTime - period * 11.;
  if (tt < .9 && hash2(vec2(period, 3.)) < .55) {
    float az = (hash2(vec2(period, 1.)) - .5) * 2.2, el = .42 + .45 * hash2(vec2(period, 2.));
    vec3 s0 = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
    vec3 v = normalize(cross(s0, vec3(0., 1., 0.)) * (hash2(vec2(period, 4.)) < .5 ? 1. : -1.) - vec3(0., .55, 0.));
    float u = tt / .9;
    vec3 head = normalize(s0 + v * u * .3), tail = normalize(s0 + v * max(u - .22, 0.) * .3), ab = head - tail;
    float along = clamp(dot(d - tail, ab) / max(dot(ab, ab), 1e-6), 0., 1.);
    float off = length(d - tail - ab * along);
    col += vec3(.85, .92, 1.) * (1. - smoothstep(.0004, .0022, off)) * along * sin(u * 3.14159) * 1.6 * uNight
      * smoothstep(.08, .3, h);
  }
  // the moon: halo first, then the disc over it
  float c = dot(d, uMoonDir);
  col += uMoon * (pow(max(c, 0.), 1400.) * .22 + pow(max(c, 0.), 90.) * .045) * uNight;
  float disc = smoothstep(.99952, .99962, c);
  if (disc > 0.) {
    vec3 t1 = normalize(cross(uMoonDir, vec3(0, 1, 0))), t2 = cross(t1, uMoonDir);
    vec2 q = vec2(dot(d, t1), dot(d, t2)) * 1100.;        // ±31 across the disc${look.upsideDown ? CHEESE : MOON}
  }
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const uHorizon = { value: new Color() }, uTime = { value: 0 }, uNight = { value: 1 };
const material = new ShaderMaterial({
  uniforms: {
    uHorizon, uTime, uNight,
    uZenith: { value: new Color().setRGB(...(look.light?.zenith ?? [.0035, .006, .016])) },
    uMoonDir: { value: MOON_DIR },
    uMoon: { value: new Color().setRGB(...(look.light?.disc ?? [1.7, 1.8, 2.1])) },
    uGlow: { value: new Color().setRGB(...(look.light?.glow ?? [0, 0, 0])) }
  },
  vertexShader, fragmentShader, side: BackSide, depthWrite: false, fog: false
});

const dome = new Mesh(new SphereGeometry(300, 32, 16), material);
dome.renderOrder = -1;                              // first among the opaque objects
dome.frustumCulled = false;

export function buildSky() { scene.add(dome); }

/** Follows the camera; the horizon tracks the fog colour (it warms as we go inside). */
export function updateSky(t: number, inside: number) {
  dome.position.copy(camera.position);
  uHorizon.value.copy(fog.color);
  uTime.value = t;
  uNight.value = 1 - inside;
}
