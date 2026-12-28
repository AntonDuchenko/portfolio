import { BoxGeometry, type Material, Mesh, type MeshStandardMaterial, Vector3 } from 'three';
import { kitMaterial } from './assets';

/* Boxes for the few pieces the kits don't have (door lintel filler, sill, notice post,
   hearth), wearing the kits' own materials so they match. UVs are projected from
   positions: tiling materials repeat every TILE metres, trim-sheet wood uses one plank
   strip of T_WoodTrim with the grain along the box's long axis. */

type Surface =
  | { mat: 'MI_Plaster' | 'MI_UnevenBrick' | 'MI_Brick'; tile: number }
  | { mat: 'MI_WoodTrim'; strip: 'light' | 'dark' };

// rows of the trim sheet (v from the top, glTF convention)
const STRIPS = { light: [.02, .29], dark: [.32, .59] } as const;

const cache = new Map<string, Material>();
function surfaceMaterial(s: Surface) {
  const key = s.mat;
  if (!cache.has(key)) cache.set(key, kitMaterial('village', s.mat));
  return cache.get(key)! as MeshStandardMaterial;
}

/* Timber is worn round at its edges, like the kit's own beams (scripts/assets/bevel.py): a
   bare box has knife edges that catch no light. Each side is a 3 × 3 grid whose outer ring
   bends over the edge. Stone and plaster keep square ones: their boxes meet flush, and a
   rounded edge would open a groove at every joint. */
const ROUND = .014, THIN = .22;                       // m; at most this share of the thinnest side
function roundedBox(size: readonly number[], r: number) {
  const g = new BoxGeometry(size[0], size[1], size[2], 3, 3, 3), pos = g.attributes.position;
  const faces = g.attributes.normal.clone(), p = new Vector3(), n = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    for (let k = 0; k < 3; k++) {
      const half = size[k] / 2, v = pos.getComponent(i, k), inner = Math.sign(v) * (half - r);
      // the grid's inner lines move out to where the bend starts
      p.setComponent(k, inner); n.setComponent(k, Math.abs(v) > half - 1e-5 ? Math.sign(v) : 0);
    }
    n.normalize(); p.addScaledVector(n, r);
    pos.setXYZ(i, p.x, p.y, p.z); g.attributes.normal.setXYZ(i, n.x, n.y, n.z);
  }
  return { g, faces };
}
function squareBox(size: readonly number[]) {
  const g = new BoxGeometry(size[0], size[1], size[2]);
  return { g, faces: g.attributes.normal };
}

export function kitBox(w: number, h: number, d: number, s: Surface, x: number, y: number, z: number) {
  const size = [w, h, d], long = size.indexOf(Math.max(...size));
  // `nrm`: the side each vertex belongs to (its lit normal turns over the edge)
  const { g, faces: nrm } = s.mat === 'MI_WoodTrim' ? roundedBox(size, Math.min(ROUND, THIN * Math.min(...size))) : squareBox(size);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const n = [Math.abs(nrm.getX(i)), Math.abs(nrm.getY(i)), Math.abs(nrm.getZ(i))];
    const axis = n.indexOf(Math.max(...n));                 // face normal axis
    const [a, b] = [0, 1, 2].filter(k => k !== axis);       // face plane axes
    if ('tile' in s) {
      uv.setXY(i, p[a] / s.tile, -p[b] / s.tile);
    } else {
      const along = long !== axis ? long : a, across = [a, b].find(k => k !== along)!;
      const [v0, v1] = STRIPS[s.strip];
      const f = size[across] ? p[across] / size[across] + .5 : .5;
      uv.setXY(i, p[along] / 1.5, v0 + (v1 - v0) * f);
    }
  }
  const m = new Mesh(g, surfaceMaterial(s));
  m.position.set(x, y, z);
  return m;
}
