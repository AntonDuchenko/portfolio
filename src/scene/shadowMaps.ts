import {
  InstancedMesh, type Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, PCFShadowMap, type PointLight, ShaderChunk, Vector3
} from 'three';
import { camera } from '../camera/camera';
import { TAV_END } from '../config';
import { Q } from '../quality';
import { fires, moon } from './lights';
import { renderer, scene } from './stage';

/* Cast shadows, baked. Nothing that casts one goes anywhere: the forest is laid once (the walk
   is shorter than the distance at which trees are recycled), the house stands still, and the
   plants' and the sign's sway and the guests' arms are too little to miss. What does leave its
   place is `castsNone`. So every map is drawn once, behind the entry gate,
   and a frame only pays for reading it:

   - the moon: one map stretched over the whole route, from behind the start to behind the
     tavern, ±REACH either side. Its long side runs along the walk (the shadow camera's "up").
   - the lanterns and the hearth (high tier only): a cube map each, drawn without the forest
     (six faces of 700k triangles a lamp otherwise). The near plane skips the lamp's own cage.

   Should the forest ever recycle a tree (a much longer narration), `rebakeMoon` redraws the
   moon's map on the next frame. */

const REACH = 24;                                    // m either side of the path: past it the mist hides the ground
const TALLEST = 16;                                  // m, the highest thing that casts (trees reach 15)
const LAMP_NEAR = .32;                               // m: the lantern's cage is within .26 of its light

/** takes shadows but casts none: it lies on the ground, or it moves away (animals, the door's
 *  leaves) and a baked shadow would stay behind */
export function castsNone(o: Object3D) { o.userData.castsNone = true; return o; }

/* The forest (every instanced mesh) keeps out of the lamps' maps both ways: it is not drawn
   into them, and its shaders leave out their lookups. They are out of the lamps' reach, but
   five more varyings on a million vertices were a third of the walk's frame. */
const LAMP_CHUNKS = ['shadowmap_pars_vertex', 'shadowmap_vertex', 'shadowmap_pars_fragment', 'lights_fragment_begin'] as const;
const moonOnly = new WeakSet<Material>();
function moonShadowsOnly(m: Material) {
  if (moonOnly.has(m)) return;
  moonOnly.add(m);
  const before = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m);
  const shade = (m.userData as { shade?: number }).shade ?? 1;   // leaves let some of the light through (foliage.ts)
  m.customProgramCacheKey = () => key() + `|moonOnly${shade}`;
  m.onBeforeCompile = (sh, r) => {
    before(sh, r);
    for (const name of LAMP_CHUNKS) {
      const include = `#include <${name}>`, chunk = ShaderChunk[name].replaceAll('NUM_POINT_LIGHT_SHADOWS', '0')
        .replaceAll('directionalLightShadow.shadowIntensity', `(directionalLightShadow.shadowIntensity * ${shade.toFixed(2)})`);
      sh.vertexShader = sh.vertexShader.replace(include, chunk);
      sh.fragmentShader = sh.fragmentShader.replace(include, chunk);
    }
  };
  m.needsUpdate = true;
}

const casters: { mesh: Mesh; forest: boolean }[] = [];

function collect() {
  scene.traverse(o => {
    if (!(o instanceof Mesh) || !(o.material instanceof MeshStandardMaterial) || o.material.transparent) return;
    o.receiveShadow = true;
    if (o instanceof InstancedMesh) moonShadowsOnly(o.material);
    if (!o.userData.castsNone) casters.push({ mesh: o, forest: o instanceof InstancedMesh });
  });
}

function moonMap(startZ: number) {
  const s = moon.shadow, from = startZ + 12, to = TAV_END - 4, mid = new Vector3(0, 0, (from + to) / 2);
  const dir = moon.position.clone().sub(moon.target.position).normalize(), half = (from - to) / 2;
  moon.target.position.copy(mid); moon.position.copy(mid).addScaledVector(dir, 90);
  scene.add(moon.target);
  // seen from the moon the route is foreshortened along the walk and shifted by the height
  const along = half * Math.hypot(dir.x, dir.y) + TALLEST * Math.abs(dir.z);
  const across = REACH + TALLEST * Math.abs(dir.x);
  s.camera.up.set(0, 0, -1);
  s.camera.left = -across; s.camera.right = across; s.camera.top = along; s.camera.bottom = -along;
  s.camera.near = 1; s.camera.far = 180;
  s.mapSize.set(Q.moonMap[0], Q.moonMap[1]);
  s.radius = 1.2; s.bias = -.0006; s.normalBias = .05;
  moon.castShadow = true;
}

function lampMap(l: PointLight) {
  const s = l.shadow;
  s.mapSize.set(512, 512); s.camera.near = LAMP_NEAR;
  s.radius = 5; s.bias = -.002; s.normalBias = .03;
  l.castShadow = true;
}

/** Once everything stands (and is batched), before the first frame. `inside`: the hall's
 *  furniture, hidden while the door is shut, but the hearth's map needs it. */
export function buildShadowMaps(startZ: number, inside: Object3D) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  collect();
  moonMap(startZ);
  const lamps = Q.lampShadows ? fires.filter(f => f.shadow && f.light).map(f => f.light!) : [];
  lamps.forEach(lampMap);
  const lights = [moon, ...lamps];
  for (const l of lights) l.shadow.autoUpdate = false;
  bake(lamps, inside);
  // a lost context (a phone gone to another app, a driver reset) comes back with the maps empty
  renderer.domElement.addEventListener('webglcontextrestored', () => { bake(lamps, inside); });
}

function bake(lamps: readonly PointLight[], inside: Object3D) {
  if (lamps.length) {
    inside.visible = true;                           // the frame loop puts it back (hall.ts `revealHall`)
    for (const c of casters) c.mesh.castShadow = !c.forest;
    for (const l of lamps) l.shadow.needsUpdate = true;
    renderer.shadowMap.needsUpdate = true;
    // only the maps are wanted from this frame; the scene's own materials would read the
    // moon's map, which is not there yet
    scene.overrideMaterial = new MeshBasicMaterial();
    renderer.render(scene, camera);
    scene.overrideMaterial.dispose(); scene.overrideMaterial = null;
  }
  for (const c of casters) c.mesh.castShadow = true;
  rebakeMoon();
}

export function rebakeMoon() {
  if (!moon.castShadow) return;
  moon.shadow.needsUpdate = true;
  renderer.shadowMap.needsUpdate = true;
}

/** the next frame draws the moon's map */
export const moonStale = () => moon.castShadow && moon.shadow.needsUpdate;
