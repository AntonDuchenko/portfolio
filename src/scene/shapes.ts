import { BufferAttribute, type BufferGeometry, Euler, IcosahedronGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash } from './evergreen';

/* Small animals out of smooth ellipsoids, one mesh with the colours in its vertices (the kits
   have none). Seen at night, from a few metres and mostly in motion: the outline does it. */

export type Triple = readonly [number, number, number];
export interface Blob {
  /** half-sizes and centre, m */
  r: Triple; at: Triple;
  /** Euler, rad */
  turn?: Triple;
  /** linear RGB */
  colour: Triple;
  /** how far the colour wanders from vertex to vertex, 0…1: feathers, fur */
  speckle?: number;
}

export function blobs(list: readonly Blob[]): BufferGeometry {
  const parts = list.map(({ r, at, turn = [0, 0, 0], colour, speckle = 0 }) => {
    const ball = new IcosahedronGeometry(1, Math.max(...r) > .05 ? 3 : 1);
    ball.deleteAttribute('uv');
    const g = mergeVertices(ball), n = g.attributes.position.count;
    g.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...r)));
    g.setAttribute('color', new BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => colour[i % 3] * (1 + speckle * (hash(i / 3 | 0) * 2 - 1))), 3));
    return g;
  });
  return mergeGeometries(parts);
}
