import { type Bone, type Object3D, Quaternion, Vector3 } from 'three';

const from = new Vector3(), to = new Vector3(), turnBy = new Quaternion(), parentQ = new Quaternion(), boneQ = new Quaternion();

/** turns a bone so that its child lies in the direction `dir` (the person's own axes: z ahead) */
export function aim(root: Object3D, bone: Bone, child: Bone, dir: readonly [number, number, number]) {
  root.updateMatrixWorld(true);
  from.setFromMatrixPosition(bone.matrixWorld); to.setFromMatrixPosition(child.matrixWorld);
  to.sub(from).normalize(); from.set(...dir).transformDirection(root.matrixWorld);
  turnBy.setFromUnitVectors(to, from);
  bone.getWorldQuaternion(boneQ).premultiply(turnBy);
  bone.quaternion.copy(bone.parent!.getWorldQuaternion(parentQ).invert().multiply(boneQ));
}
