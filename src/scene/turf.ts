import { BufferAttribute, BufferGeometry, DoubleSide, InstancedMesh, type Matrix4, MeshStandardMaterial, Object3D } from 'three';
import { GATE_Z, TAV_END, TAV_HW, WING } from '../config';
import { Q } from '../quality';
import { look } from '../theme/themes';
import { hash } from './evergreen';
import { matte } from './foliage';
import { castsNone } from './shadowMaps';
import { THAW_GLSL } from './snow';
import { scene } from './stage';
import { pathX, surfaceY } from './terrain';
import { windy } from './wind';

/* Turf: short grass covering the ground on both sides of the track. The ground was a bare
   smooth sheet with a tuft here and there — the kit's clumps stood on it like on a carpet.
   Tufts of thin curved blades, thick by the track and thinning out where the mist takes them,
   in the ground's own dark green so they read as its surface, lighter towards the tips. Laid in
   patches along the walk, only the near ones drawn (3 draw calls). None under snow; where it melts
   (the theme's `thaw`), in the open patches only. No draw from the layout's random stream (a hash of the index). */

const MELTING = !!look.snow && !!look.thaw;
const BLADES = 13, HEIGHT = .2;                       // per tuft; m, before each tuft's scale
const NEAR = 1.25, FAR = 11;                         // m from the track's centre: the ragged edge … the mist
const PATCH = 14, SEEN = 34, FULL = 24;              // m: laid in patches along the walk; how far they are drawn; how far full-grown
const PER_METRE = 85;                                // tufts per metre of walk (high tier)

const laid: { mesh: InstancedMesh; near: number; far: number }[] = [];

/** one tuft: each blade a quad and a tip, bent outwards */
function tuft(): BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (let b = 0; b < BLADES; b++) {
    const a = b / BLADES * Math.PI * 2 + hash(b) * .8, out = [Math.cos(a), Math.sin(a)] as const, w = .0045 + .003 * hash(b + 20);
    const h = HEIGHT * (.55 + .6 * hash(b + 10)), lean = h * (.2 + .9 * hash(b + 30)), r = .01 + .07 * hash(b + 40);
    const at = (u: number, s: number) => {              // u along the blade, s across it
      const k = r + lean * u * u, half = w * (1 - u) * s;
      pos.push(out[0] * k - out[1] * half, h * u * (1 - .15 * u), out[1] * k + out[0] * half);
    };
    const i = pos.length / 3;
    at(0, -1); at(0, 1); at(.55, -1); at(.55, 1); at(1, 0);
    idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2, i + 2, i + 3, i + 4);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  // lit like the ground they cover, not each blade by its own side (that read as black spikes)
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.map((_, i) => i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}

const built = (x: number, z: number) =>
  (Math.abs(x) < TAV_HW + .15 && z < GATE_Z + .1 && z > TAV_END - .1) || (x > 0 && x < WING.x1 + .15 && z < WING.z0 + .1 && z > WING.z1 - .1);

/** `clear`: false where nothing grows (in the brook) */
export function buildTurf(startZ: number, clear: (x: number, z: number) => boolean) {
  if (look.snow && !MELTING) return;
  const from = startZ + 6, to = GATE_Z - 5, n = Math.round((from - to) * PER_METRE * (Q.tier === 'high' ? 1 : .3));
  const [r, g, b] = look.turf ?? [.036, .052, .028];
  const m = new MeshStandardMaterial({ roughness: 1, side: DoubleSide });
  m.color.setRGB(r, g, b);
  m.customProgramCacheKey = () => 'turf';
  m.onBeforeCompile = sh => {
    sh.vertexShader = `varying float vTurf;\n${MELTING ? THAW_GLSL : ''}\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvTurf = position.y / ${HEIGHT.toFixed(3)};
// a patch does not appear, its grass comes up as the visitor nears
transformed *= 1. - smoothstep(${FULL.toFixed(1)}, ${SEEN.toFixed(1)}, distance((modelMatrix * instanceMatrix[3]).xz, cameraPosition.xz));${MELTING ? '\ntransformed *= 1. - smoothstep(-.12, .01, snowDepth((modelMatrix * instanceMatrix[3]).xz));' : ''}`);
    sh.fragmentShader = 'varying float vTurf;\n' + matte(sh.fragmentShader)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(.4, 2.3, clamp(vTurf, 0., 1.));')
      // both faces of a blade are lit from above (three turns the back face's normal over)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);');
  };
  windy(m, HEIGHT, { reach: .035 });
  const o = new Object3D(), patches: Matrix4[][] = Array.from({ length: Math.ceil((from - to) / PATCH) }, () => []);
  for (let i = 0; i < n; i++) {
    const z = to + (from - to) * hash(i * 5 + .3), side = hash(i * 5 + 1.3) < .5 ? -1 : 1, u = hash(i * 5 + 2.3);
    const x = (z > GATE_Z + 1 ? pathX(z) : 0) + side * (NEAR + (FAR - NEAR) * u ** 1.9);
    if (built(x, z) || !clear(x, z)) continue;
    const s = .6 + .8 * hash(i * 5 + 3.3);
    o.position.set(x, surfaceY(x, z) - .008, z); o.rotation.y = hash(i * 5 + 4.3) * 6.28; o.scale.set(s, s * (.75 + .5 * u), s);
    o.updateMatrix(); patches[Math.floor((from - z) / PATCH)].push(o.matrix.clone());
  }
  const blades = tuft();
  patches.forEach((list, i) => {
    if (!list.length) return;
    const mesh = new InstancedMesh(blades, m, list.length);
    list.forEach((at, j) => mesh.setMatrixAt(j, at));
    mesh.computeBoundingSphere();
    scene.add(castsNone(mesh)); laid.push({ mesh, near: from - i * PATCH, far: from - (i + 1) * PATCH });
  });
}

/** only the patches one can see: not behind the camera, nor where a blade is thinner than a pixel */
export function updateTurf(camZ: number) {
  for (const p of laid) p.mesh.visible = p.far < camZ && p.near > camZ - SEEN;
}
