import {
  Box3, BufferAttribute, type BufferGeometry, InstancedMesh, type Material, Matrix4, Mesh, type Object3D
} from 'three';
import { asset } from '../version';
import { loadExtra, loadGLTF } from '../loaders/gltf';
import { Q } from '../quality';
import { look } from '../theme/themes';

/* Kit models, built by scripts/assets/build.mjs: one .glb per kit, each model is a root
   node named by its key (see scripts/assets/manifest.json for tris and bounds). */

const KITS = ['forest', 'village', 'props'] as const;
/** what a theme brings of its own (scripts/assets/{spring,clock}.mjs) */
type ThemeKit = 'spring' | 'easter' | 'clock';
type Kit = typeof KITS[number] | ThemeKit;

const roots: Partial<Record<Kit, Object3D>> = {};

export async function loadKits() {
  const loaded = await Promise.all(KITS.map(k => loadGLTF(asset(`${Q.models}${k}.glb`))));
  KITS.forEach((k, i) => { loaded[i].scene.updateMatrixWorld(true); roots[k] = loaded[i].scene; });
}

/** The theme's own models, once the kits are there. The scene can do without them: a file that did
 *  not come leaves the trees, the eggs or the clock out (`has`). */
export async function loadThemeKits(needed: Promise<unknown>): Promise<void> {
  const wanted: ThemeKit[] = [...(look.blossom || look.eggs ? ['spring'] as const : []), ...(look.eggs ? ['easter'] as const : []), ...(look.upsideDown ? ['clock'] as const : [])];
  const loaded = await Promise.all(wanted.map(k => loadExtra(`${Q.models}${k}.glb`, needed)));
  await needed;                                      // the forest may come later than these
  wanted.forEach((k, i) => {
    const root = loaded[i];
    if (!root || (k === 'easter' && !roots.spring)) return;   // Easter's tree wears spring's blossom
    root.updateMatrixWorld(true); roots[k] = root;
    // these pictures travel in another file
    root.traverse(o => {
      if (!(o instanceof Mesh)) return;
      const { name } = o.material as Material;
      if (name.startsWith('Bark_')) o.material = kitMaterial('forest', name);
      else if (k === 'easter' && name === 'Leaves_Blossom') o.material = kitMaterial('spring', name);
    });
  });
}
export const has = (kit: ThemeKit): boolean => roots[kit] !== undefined;

function source(kit: Kit, name: string) {
  const o = roots[kit]?.getObjectByName(name);
  if (!o) throw new Error(`model ${kit}/${name} not found`);
  return o;
}

/** A fresh copy of a model (geometry and materials shared with the kit). */
export function model(kit: Kit, name: string): Object3D {
  const o = source(kit, name).clone(true);
  o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
  return o;
}

export interface Part { geometry: BufferGeometry; material: Material }

/** a plant's: the forest's, or spring's own */
export const plantParts = (name: string): Part[] => parts(roots.spring?.getObjectByName(name) ? 'spring' : 'forest', name);

/** The model's meshes with their transforms (relative to the model root) baked in. */
export function parts(kit: Kit, name: string): Part[] {
  const root = source(kit, name), inv = new Matrix4().copy(root.matrixWorld).invert(), out: Part[] = [];
  root.traverse(o => {
    if (!(o instanceof Mesh)) return;
    const geometry = dequantized(o.geometry as BufferGeometry)
      .applyMatrix4(new Matrix4().multiplyMatrices(inv, o.matrixWorld));
    out.push({ geometry, material: o.material as Material });
  });
  return out;
}

// meshopt stores positions/normals as normalized Int16/Int8 and puts the dequantization
// into the node transform. Baking a transform into such an attribute clamps it to
// [-1, 1] — convert to float first.
function dequantized(src: BufferGeometry) {
  const g = src.clone();
  for (const name of ['position', 'normal']) {
    const a = g.getAttribute(name);
    if (!a || a.array instanceof Float32Array) continue;
    const f = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); }
    g.setAttribute(name, new BufferAttribute(f, 3));
  }
  return g;
}

export function bounds(ps: Part[]) {
  const b = new Box3();
  for (const p of ps) { p.geometry.computeBoundingBox(); b.union(p.geometry.boundingBox!); }
  return b;
}

/** One InstancedMesh per part — a model with bark + leaves is two draw calls. */
export function instanced(ps: Part[], count: number) {
  return ps.map(p => new InstancedMesh(p.geometry, p.material, count));
}

/** every material of a kit, once each */
export function kitMaterials(kit: Kit): Material[] {
  const found = new Set<Material>();
  roots[kit]?.traverse(o => {
    if (o instanceof Mesh) for (const m of (Array.isArray(o.material) ? o.material : [o.material]) as Material[]) found.add(m);
  });
  return [...found];
}

/** A kit material by name (shared, not a copy). */
export function kitMaterial(kit: Kit, name: string): Material {
  let found: Material | undefined;
  roots[kit]?.traverse(o => {
    if (found || !(o instanceof Mesh)) return;
    const ms = (Array.isArray(o.material) ? o.material : [o.material]) as Material[];
    found = ms.find(m => m.name === name);
  });
  if (!found) throw new Error(`material ${kit}/${name} not found`);
  return found;
}
