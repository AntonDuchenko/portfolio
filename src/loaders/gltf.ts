import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Object3D } from 'three';
import { asset } from '../version';

/* Loader for the models built by scripts/assets/build.mjs: meshopt-compressed only.
   No Draco — its decoder added ~1.3 MB of wasm to the build and nothing used it. */

export function loadGLTF(url: string) {
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
}

const GRACE_MS = 6000;                               // past the models the scene cannot do without
/** Who is out tonight is no reason to keep a visitor at the gate: null when the file fails, or when
 *  it is still not there GRACE_MS after the `needed` ones (a stalled request neither comes nor
 *  fails, and kept the gate shut for good). Not a fixed time: on a slow line all of them are late. */
export async function loadExtra(file: string, needed: Promise<unknown>): Promise<Object3D | null> {
  const late = needed.then(() => new Promise<never>((_, reject) => { setTimeout(() => { reject(new Error('too slow')); }, GRACE_MS); }));
  try {
    return (await Promise.race([loadGLTF(asset(file)), late])).scene;
  } catch (err: unknown) {
    console.warn(`${file}:`, err);
    return null;
  }
}
