/** Seconds a shake lasts. */
const SHAKE_SECONDS = 0.3;
/** The largest shake, in world units. */
const MOST = 0.03;

/** A small camera shake on hard hits, dying away quickly. */
export function createShake() {
  let strength = 0;
  let start = -Infinity;
  const remaining = (time: number) => {
    const t = (time - start) / SHAKE_SECONDS;
    return t >= 0 && t < 1 ? strength * (1 - t) ** 2 : 0;
  };
  return {
    /** Starts a shake of `amount` (0-1), unless a stronger one is already going. */
    kick(amount: number, time: number) {
      if (amount > remaining(time)) {
        strength = Math.min(amount, 1);
        start = time;
      }
    },
    /** The camera's offset now, sideways and up, in world units. */
    offset(time: number): [number, number] {
      const size = remaining(time) * MOST;
      if (size === 0) return [0, 0];
      const t = time - start;
      return [size * Math.sin(t * 61), size * Math.sin(t * 47 + 1.3)];
    },
    active: (time: number) => remaining(time) > 0,
    clear() {
      strength = 0;
    },
  };
}

export type Shake = ReturnType<typeof createShake>;
