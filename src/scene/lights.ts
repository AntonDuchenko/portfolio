import { AmbientLight, Color, DirectionalLight, HemisphereLight, LinearSRGBColorSpace, PointLight, Vector3 } from 'three';
import { camera } from '../camera/camera';
import { cfg } from '../config';
import { jitter } from '../random';
import { state } from '../state';
import { look } from '../theme/themes';
import { fireTex, type GlowSprite, sprite } from './sprites';
import { scene } from './stage';

/* ── light units ─────────────────────────────────────────────────────
   Intensities in this codebase are written in the prototype's r128 "legacy" units and
   converted here (three ≥ 0.155 has physical units only):

   - ambient / hemisphere / directional: legacy multiplied by π in the shader → ×π, exact.
   - point: legacy irradiance was π·I·(1 − d/R)², nearly flat; physical is I/d²·window.
     With the textured kit assets the flat legacy falloff lit whole walls evenly and read
     as daylight, so point lights are physical (decay 2) and match the prototype at a
     reference distance dRef: brightness at dRef is the approved one, falloff is real.
   - colours: the prototype used hex values as linear numbers (no colour management).
     Light colours keep those linear values (legacyColor) so the light energy matches;
     surfaces use the kits' sRGB textures.
   ──────────────────────────────────────────────────────────────────── */
export const LEGACY = Math.PI;

const legacyColor = (hex: number) =>
  new Color().setRGB((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255, LinearSRGBColorSpace);

export class RescaledPointLight extends PointLight {
  readonly k: number;
  constructor(hex: number, range: number, dRef = 1.5) {
    super(legacyColor(hex), 0, range, 2);
    const q = dRef / range;
    this.k = Math.PI * dRef * dRef * (1 - q) ** 2 / (1 - q ** 4) ** 2;
  }
  /** intensity in prototype (r128 legacy) units */
  setLegacy(v: number) { this.intensity = v * this.k; }
}

/* ── global lights ───────────────────────────────────────────────── */
// The moon lights from the side it hangs on in the sky (ahead-right, sky.ts), only higher and
// further round: straight from the disc, 19° up, every tree would shade the whole path. It
// casts the scene's long shadows (shadowMaps.ts). It used to shine from behind the visitor,
// which lit everything flat; what is left of that is a dim fill from the same side.
const night = look.light ?? { moon: 0x8aa4e0, sky: 0x33477a, ambient: 0x18233d };
export const moon = new DirectionalLight(legacyColor(night.moon), 1.5 * LEGACY); moon.position.set(8, 11, -7);
const fill = new DirectionalLight(legacyColor(night.moon), 0); fill.position.set(-6, 9, 9);
const sky = new HemisphereLight(legacyColor(night.sky), legacyColor(0x0b0d10), .55 * LEGACY);
const ambient = new AmbientLight(legacyColor(night.ambient), .5 * LEGACY);
export const warmAmb = new AmbientLight(legacyColor(0x4a2e18), 0);          // inside the tavern
export const torch = new RescaledPointLight(0xff8c33, 24, 2); torch.setLegacy(2.8);

export const flame = sprite(fireTex, .78, .8, false);
flame.material.color.setRGB(1, .55, .22);          // fire-orange: untinted, its core burned to white

export function addGlobalLights() {
  scene.add(moon, fill, sky, ambient, warmAmb, torch, flame);
}

/** The torch in the visitor's hand: carried at camera-space (−0.34, +0.34, −1.15) with a
 *  small sway; on `fly` it stays at the threshold (state.torchLeft). Dims inside. */
const HAND = new Vector3(-.34, .34, -1.15), hand = new Vector3();
// the flame's glow is drawn low at the left edge of view, where a carried torch would show;
// at the light's own spot (up-left) it hung in the sky next to the moon and the roof
const GLOW = new Vector3(-.62, -.46, -1), glow = new Vector3();
export function updateTorch(t: number, inside: number) {
  const flick = .86 + .09 * Math.sin(t * 14.3) + .06 * Math.sin(t * 6.1) + .05 * Math.sin(t * 23.7) + .04 * jitter();
  if (state.torchLeft) torch.position.copy(state.torchLeft);
  else {
    hand.copy(HAND).applyQuaternion(camera.quaternion).add(camera.position);
    torch.position.set(hand.x + Math.sin(t * 8.3) * .02, hand.y + Math.sin(t * 11.7) * .018, hand.z);
  }
  if (state.torchLeft) flame.position.copy(torch.position);
  else flame.position.copy(glow.copy(GLOW).applyQuaternion(camera.quaternion).add(camera.position));
  torch.setLegacy(2.8 * flick * (1 - inside * .7));
  // a hint of the carried flame at the edge of view, not a lamp in the frame
  flame.material.opacity = (.25 + .15 * flick) * (1 - inside * .6);
  // 1 m from the eye: at .76 the glow covered a quarter of the frame
  flame.scale.set(.42 * flick, .55 * flick, 1);
}

/** moon slider and the `inside` fade both go through here; the cold night fill goes with
 *  the moon (inside it greyed the lantern-lit hall) */
export function setMoon(k: number) {
  moon.intensity = 1.2 * cfg.moon * k * LEGACY;
  fill.intensity = .3 * cfg.moon * k * LEGACY;
  sky.intensity = .45 * cfg.moon * k * LEGACY;
  ambient.intensity = .5 * k * LEGACY;
}

/* ── everything that flickers ────────────────────────────────────── */
export interface Fire {
  light: RescaledPointLight | null;
  sp: GlowSprite;
  phase: number;
  power?: number;
  outside?: boolean;
  /** its light casts shadows (shadowMaps.ts) */
  shadow?: boolean;
}
export const fires: Fire[] = [];

// tavern fires come up as we enter, street lanterns stay as they are
export function updateFires(t: number, inside: number) {
  for (const f of fires) {
    const f2 = .82 + .11 * Math.sin(t * 9.3 + f.phase) + .07 * Math.sin(t * 16.7 + f.phase) + .03 * jitter();
    const gain = f.outside ? 1 : (cfg.hall * Math.max(inside, .12));
    if (f.light) f.light.setLegacy((f.power || 1.4) * f2 * gain);
    f.sp.material.opacity = Math.min(1, (.5 + .3 * f2) * (f.outside ? 1 : Math.max(inside, .15) * 1.6));
    const b = f.sp.userData.base;
    f.sp.scale.set(b * f2, b * 1.25 * f2, 1);
  }
}
