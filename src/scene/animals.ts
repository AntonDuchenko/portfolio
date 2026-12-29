import { BufferAttribute, type BufferGeometry, Mesh, type MeshStandardMaterial, type Object3D, type Texture, Vector3 } from 'three';
import { loadGLTF } from '../loaders/gltf';
import { asset } from '../version';

/* The hare's and the owl's bodies (sculpted in Blender: scripts/assets/hare.py, owl.py) and what
   their coats share: how light falls on fur and feathers. Every pose is a morph target. */

let models: Object3D | null = null;

/** No animals are no reason to keep a visitor at the gate: without the file nobody is out. */
export async function loadAnimals() {
  try { models = (await loadGLTF(asset('models/animals.glb'))).scene; } catch (err: unknown) { console.warn('animals:', err); }
}

/** A part by its name in Blender, in metres (the file stores it quantized, and the fur's length
 *  is in metres), or null when the file did not load. */
export function animalPart(name: string): BufferGeometry | null {
  const mesh = models?.getObjectByName(name);
  if (!mesh) return null;
  if (!(mesh instanceof Mesh)) throw new Error(`animals.glb: ${name} is not a mesh`);
  const g = mesh.geometry as BufferGeometry, v = new Vector3();
  const metres = (a: BufferGeometry['attributes'][string], offset: Vector3) => {
    const out = new BufferAttribute(new Float32Array(a.count * 3), 3);
    for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).multiply(mesh.scale).add(offset); out.setXYZ(i, v.x, v.y, v.z); }
    return out;
  };
  g.setAttribute('position', metres(g.attributes.position, mesh.position));
  const none = new Vector3();
  if (g.morphAttributes.position) g.morphAttributes.position = g.morphAttributes.position.map(a => metres(a, none));
  g.computeBoundingSphere();
  mesh.scale.setScalar(1); mesh.position.set(0, 0, 0);
  return g;
}

/** the sheet the owl's feathers are cut from */
export function plumage(): Texture | null {
  const mesh = models?.getObjectByName('owl_body');
  return mesh instanceof Mesh ? (mesh.material as MeshStandardMaterial).map : null;   // GLTFLoader makes no other material
}

/** which morph target is which pose */
export function poseIndex(name: string): Record<string, number> {
  const mesh = models?.getObjectByName(name);
  return mesh instanceof Mesh ? mesh.morphTargetDictionary ?? {} : {};
}

/* Hair and barbs are thin and let light through: it wraps round the body instead of stopping at
   the edge, and against the moon the outline glows. `THIN` (0…1, defined by the material's own
   chunk) is how much of the light a point lets through. */
const COAT_LIGHT = /* glsl */`
void RE_Direct_Coat(const in IncidentLight light, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 nc, const in PhysicalMaterial m, inout ReflectedLight r) {
  float wrap = max(0., (dot(n, light.direction) + .4) / 1.4);
  float edge = 1. - abs(dot(n, v)), through = pow(max(0., -dot(v, light.direction)), 3.);
  r.directDiffuse += light.color * BRDF_Lambert(m.diffuseColor) * (wrap * wrap + coatThin * edge * edge * (.35 + 2.2 * through));
}
#undef RE_Direct
#define RE_Direct RE_Direct_Coat`;

/** Run on the shader of a coat's material; its colour chunk must set `coatThin`. */
export function litAsCoat(fragment: string): string {
  return fragment.replace('#include <common>', '#include <common>\nfloat coatThin = 0.;')
    .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + COAT_LIGHT);
}

/** an eye: wet, so it holds a point of the moon */
export function wet(m: MeshStandardMaterial): MeshStandardMaterial { m.roughness = .16; m.metalness = 0; return m; }
