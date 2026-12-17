import type { Vec2 } from '../game/types';

/** Points every `spacing` units along a path of straight segments, starting one spacing in. */
export function alongPath(path: readonly Vec2[], spacing: number): Vec2[] {
  const points: Vec2[] = [];
  // Distance since the last dot. The first dot goes one spacing in, not on the start.
  let carried = 0;
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1];
    const to = path[i];
    if (!from || !to) continue;
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    let at = spacing - carried;
    while (at <= length + 1e-9) {
      const t = length === 0 ? 0 : at / length;
      points.push({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t });
      at += spacing;
    }
    carried = length - (at - spacing);
  }
  return points;
}
