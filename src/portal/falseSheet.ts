import { BufferAttribute, CanvasTexture, DoubleSide, Group, Mesh, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderer } from 'three';
import { camera } from '../camera/camera';
import { POST_W, POSTER_Z, SHEET_H, SHEET_Y } from '../config';
import { look } from '../theme/themes';
import { el } from '../ui/dom';
import { asset } from '../version';
import { BENDS, hangAt, stirs, strips, TEARS } from './curl';

/* 1 April (the theme's `upsideDown`): the hare has tacked its own WANTED over the real one. The real one is
   DOM, above the scene's canvas, so this one is drawn on a canvas of its own above both, in the same camera.
   The draught from the door tears it off (curl.ts) in time for the real name to be read before the page
   opens. It goes by the clock of the door and the flight, so a replay needs no reset. */

const COLS = 24, ROWS = 44, STRIPS = 48;
const PX = 1024;                                    // the drawing's width
const WORDS: Partial<Record<string, string>> = { top: 'hare or there', title: 'WANTED', name: 'The Hare', role: 'full-stack digger',
  bounty: 'known for repeatedly taking carrots all the way home' };
/** where the wind takes it, m/s²: aside, up, past the visitor; how fast it turns as it goes, rad/s² */
const WIND = { x: -6.5, y: 4, z: 3 } as const, TWIRL = 2.2;

interface Paper {
  geometry: PlaneGeometry; map: CanvasTexture;
  /** its middle; from there to the loose corner along BENDS; its points, flat */
  x: number; y: number; corner: number; rest: Float32Array;
}
interface Sheet { canvas: HTMLCanvasElement; renderer: WebGLRenderer; stage: Scene; paper: Paper; shadow: Mesh; flying: Group }
let sheet: Sheet | null = null, before = 0;

const vertexShader = /* glsl */`
attribute float turn; varying vec2 vUv; varying float vTurn, vOff;
void main() { vUv = uv; vTurn = turn; vOff = position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const paperShader = /* glsl */`
uniform sampler2D map; varying vec2 vUv; varying float vTurn, vOff;
void main() {
  vec4 ink = texture2D(map, vUv);
  if (ink.a < .1) discard;
  // lit from the visitor's side and above; flat on the post it is as bright as the real one
  const vec3 lamp = vec3(.2, .42, .885); const vec3 across = vec3(${BENDS.x}, ${BENDS.y}, 0.);
  vec3 n = vec3(0., 0., 1.) * cos(vTurn) - across * sin(vTurn);
  float lit = dot(gl_FrontFacing ? n : -n, lamp) / lamp.z;
  // its back is bare and darker, the print shows through a little
  vec3 paper = gl_FrontFacing ? ink.rgb : vec3(.62, .41, .2) * (.8 + .35 * ink.g);
  gl_FragColor = vec4(paper * (.5 + .5 * clamp(lit, 0., 1.25)), 1.);
  #include <colorspace_fragment>
  gl_FragColor *= ink.a;
}`;
const shadowVertex = /* glsl */`
varying vec2 vUv; varying float vOff, vX;
void main() {
  vUv = uv; vOff = position.z;
  vec3 p = vec3(position.xy + vec2(-.16, -.42) * vOff, 0.); vX = p.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;
const shadowShader = /* glsl */`
varying vec2 vUv; varying float vOff, vX;
void main() {
  vec2 edge = min(vUv, 1. - vUv) * vec2(1., 1.9);     // the higher above the post, the softer and the fainter
  float a = smoothstep(.001, .012, vOff) * .5 * exp(-vOff * 2.2) * smoothstep(0., .01 + vOff * .5, min(edge.x, edge.y));
  if (a < .004 || abs(vX) > ${(POST_W / 2).toFixed(2)}) discard;
  gl_FragColor = vec4(vec3(.05, .025, .01) * a, a);
}`;

/** The real one over again, box by box, in the hare's words: its size and its type are read from the page
 *  (styles.css), so the two cannot part; its place, too, in the pane's heights: the padding makes it taller
 *  than the pane, downwards, and on a narrow screen it is off centre. */
function draw(face: HTMLImageElement): Paper | null {
  const c = document.createElement('canvas'), x = c.getContext('2d');
  if (!x) return null;
  el.portal.style.display = 'block';                // it is laid out only from the door on; nothing is painted here
  const { offsetWidth: w, offsetHeight: h, offsetLeft: left, offsetTop: top } = el.poster, { offsetWidth: pw, offsetHeight: ph } = el.pane, k = PX / w, cq = ph / 100, m = SHEET_H / ph;
  c.width = PX; c.height = Math.round(h * k); x.scale(k, k);
  const fill = (g: CanvasGradient, stops: [number, string][]) => { for (const [at, colour] of stops) g.addColorStop(at, colour); x.fillStyle = g; };
  fill(x.createLinearGradient(w * .36, 0, w * .64, h), [[0, '#e5d4ad'], [.6, '#cdb88c'], [1, '#bda478']]); x.fillRect(0, 0, w, h);
  for (const [cx, cy, rx, ry, a, b] of [[.75, .82, .7, .6, '#e4d3ac', '#d6c193'], [.3, .22, .6, .5, '#e8d9b4', '#dfcda3']] as const) {
    x.save(); x.translate(w * cx, h * cy); x.scale(w * rx, h * ry);
    fill(x.createRadialGradient(0, 0, 0, 0, 0, 1), [[0, a], [.48, b], [.72, `${b}00`]]); x.fillRect(-2, -2, 4, 4); x.restore();
  }
  x.save(); x.shadowColor = 'rgba(90,60,25,.6)'; x.shadowBlur = 6 * cq * k; x.lineWidth = 4 * cq; x.strokeStyle = '#8a6a3c'; x.strokeRect(-2 * cq, -2 * cq, w + 4 * cq, h + 4 * cq); x.restore();
  const edge = (getComputedStyle(el.poster).clipPath.match(/[\d.]+(?=%)/g) ?? []).map(v => +v / 100), cut = new Path2D(), tacks = new Path2D();
  for (let i = 0; i + 1 < edge.length; i += 2) cut.lineTo(w * (edge[i] ?? 0), h * (edge[i + 1] ?? 0));
  x.textAlign = 'center'; x.textBaseline = 'middle';
  for (const box of el.poster.querySelectorAll<HTMLElement>(':scope > *')) {
    const { offsetLeft: l, offsetTop: t, offsetWidth: bw, offsetHeight: bh } = box, css = getComputedStyle(box), words = WORDS[box.className];
    if (box.className === 'face') {
      fill(x.createLinearGradient(l, t, l + bw / 2, t + bh), [[0, '#e2d1a8'], [1, '#c9b285']]); x.fillRect(l, t, bw, bh);
      if (face.naturalWidth) x.drawImage(face, l, t, bw, bh);                  // missing: the notice goes without its face
      x.lineWidth = .5 * cq; x.strokeStyle = '#6b5330'; x.strokeRect(l + .25 * cq, t + .25 * cq, bw - .5 * cq, bh - .5 * cq);
    } else if (box.className === 'rule') { x.fillStyle = 'rgba(138,113,70,.6)'; x.fillRect(l, t, bw, bh); }
    // three holes, where the real one's tacks show through; the lower right corner is loose
    else if (box.className === 'tack') { if (l < w / 2 || t < h / 2) { tacks.moveTo(l + bw, t + bh / 2); tacks.arc(l + bw / 2, t + bh / 2, bw * .48, 0, 7); } }
    else if (words) {
      x.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`; x.letterSpacing = css.letterSpacing === 'normal' ? '0px' : css.letterSpacing; x.fillStyle = css.color;
      x.fillText(words, w / 2 + (parseFloat(css.letterSpacing) || 0) / 2, t + bh / 2, w * .9);
    }
  }
  x.globalCompositeOperation = 'destination-in'; x.fill(cut);
  x.globalCompositeOperation = 'destination-out'; x.fill(tacks);
  el.portal.style.display = '';
  const map = new CanvasTexture(c), geometry = new PlaneGeometry(w * m, h * m, COLS, ROWS); map.colorSpace = 'srgb'; map.anisotropy = 8;
  geometry.setAttribute('turn', new BufferAttribute(new Float32Array(geometry.getAttribute('position').count), 1));
  return { geometry, map, x: (left + w / 2 - pw / 2) * m, y: SHEET_Y + (ph / 2 - top - h / 2) * m, corner: w * m / 2 * BENDS.x - h * m / 2 * BENDS.y, rest: Float32Array.from(geometry.getAttribute('position').array) };
}

const WAIT_MS = 4000;

/** once, behind the gate */
export async function hangFalseSheet(): Promise<void> {
  if (!look.upsideDown) return;
  const face = new Image(); face.src = asset('portrait-hare.webp');
  // a font or the face that fails or stalls: the sheet hangs with what there is, and never appears before the visitor's eyes
  const late = new Promise(resolve => { setTimeout(resolve, WAIT_MS); });
  await Promise.race([late, Promise.allSettled([face.decode(), ...['700 90px "Cormorant Garamond"', '600 40px "Cormorant Garamond"', '20px "Cormorant Garamond"', '20px "Literata"'].map(f => document.fonts.load(f))])]);
  const canvas = document.createElement('canvas'), paper = draw(face);
  if (!paper) return;
  let renderer: WebGLRenderer;
  try { renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true }); }
  catch { return; }                                 // no second context: the real one hangs there alone
  canvas.id = 'falseSheet'; el.portal.append(canvas);
  const print = new ShaderMaterial({ vertexShader, fragmentShader: paperShader, uniforms: { map: { value: paper.map } }, side: DoubleSide, transparent: true, premultipliedAlpha: true });
  const front = new Mesh(paper.geometry, print), stage = new Scene(), flying = new Group();
  const shadow = new Mesh(paper.geometry, new ShaderMaterial({ vertexShader: shadowVertex, fragmentShader: shadowShader, side: DoubleSide, transparent: true, depthWrite: false, premultipliedAlpha: true }));
  front.frustumCulled = shadow.frustumCulled = false; shadow.renderOrder = -1;
  flying.add(front); stage.add(shadow, flying);
  const hung: Sheet = { canvas, renderer, stage, paper, shadow, flying };
  sheet = hung;
  addEventListener('resize', () => {                // the real one's shape and place follow the screen's: a phone turned on its side
    const again = draw(face);
    if (!again) return;
    hung.paper.geometry.dispose(); hung.paper.map.dispose();
    hung.paper = again; front.geometry = shadow.geometry = again.geometry; print.uniforms.map.value = again.map;
  });
  moveFalseSheet(0);                                // its shaders and its picture are ready before the door is
}

/** every frame the poster is in sight, `t` s after the door began to open; returns what of it is to be heard now (curl.ts `stirs`) */
export function moveFalseSheet(t: number): number {
  if (!sheet) return -1;
  const heard = stirs(before, t); before = t;
  const { canvas, renderer, stage, paper, shadow, flying } = sheet, { geometry, rest } = paper, hang = hangAt(t);
  canvas.style.display = hang ? '' : 'none';
  if (!hang) return heard;
  const points = strips(hang, t, STRIPS), pos = geometry.getAttribute('position'), turn = geometry.getAttribute('turn');
  const bend = paper.corner - hang.loose;
  for (let i = 0; i < pos.count; i++) {
    const x = rest[i * 3], y = rest[i * 3 + 1], s = x * BENDS.x + y * BENDS.y - bend;
    const k = Math.min(STRIPS - 1e-6, Math.max(0, s / hang.loose * STRIPS)), a = points[Math.floor(k)], b = points[Math.floor(k) + 1], f = k % 1;
    const moved = s > 0 ? a.along + (b.along - a.along) * f - s : 0;
    pos.setXYZ(i, x + BENDS.x * moved, y + BENDS.y * moved, a.off + (b.off - a.off) * f); turn.setX(i, a.turn + (b.turn - a.turn) * f);
  }
  pos.needsUpdate = turn.needsUpdate = true;
  const gone = Math.max(0, t - TEARS), far = gone * gone / 2;
  flying.position.set(paper.x + WIND.x * far, paper.y + WIND.y * far, POSTER_Z + WIND.z * far); flying.rotation.z = TWIRL * far;
  shadow.position.set(paper.x, paper.y, POSTER_Z); shadow.visible = gone < .25;
  const ratio = Math.min(2, devicePixelRatio);      // one sheet costs nothing: on a phone, sharp as the real one, not as the scene
  if (canvas.width !== Math.floor(innerWidth * ratio) || canvas.height !== Math.floor(innerHeight * ratio)) { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); }
  renderer.render(stage, camera);
  return heard;
}
