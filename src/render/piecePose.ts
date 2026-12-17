import { Matrix4 } from 'three';
import { drawPosition, type Body } from '../game/physics/world';
import { drops } from './effects';

export const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/**
 * Where to draw a piece resting at height `restY`: where the physics has it,
 * falling into a pocket just after it's pocketed, or nowhere (null).
 */
export function piecePose(
  body: Body,
  alpha: number,
  restY: number,
  time: number,
): { x: number; y: number; z: number; scale: number } | null {
  if (!body.pocketed) return { ...drawPosition(body, alpha), y: restY, scale: 1 };
  const drop = drops.pose(body.id, time);
  return drop && { x: drop.x, y: restY - drop.fall, z: drop.z, scale: drop.scale };
}

/** Sets `matrix` to a piece's pose, or hides it. */
export function poseMatrix(matrix: Matrix4, pose: ReturnType<typeof piecePose>): Matrix4 {
  if (!pose) return matrix.copy(HIDDEN);
  return matrix.makeScale(pose.scale, pose.scale, pose.scale).setPosition(pose.x, pose.y, pose.z);
}
