import { POCKETS } from '../../game/constants';
import type { Vec2 } from '../../game/types';

/** Seconds a pocketed piece takes to drop out of sight. */
export const DROP_SECONDS = 0.45;
/** How far below the playing surface it falls before it's gone. */
const FALL = 0.18;
/** Seconds the pouch bulges for once the piece lands. */
const BULGE_SECONDS = 0.35;
/** The piece lands this far through its drop. */
const LANDS = 0.6;

interface Drop {
  readonly from: Vec2;
  readonly pocket: number;
  readonly start: number;
}

/** Where a falling piece is drawn: over the board, `fall` below its usual height, at `scale`. */
export interface DropPose {
  readonly x: number;
  readonly z: number;
  readonly fall: number;
  readonly scale: number;
}

const nearestPocket = ({ x, z }: Vec2) => {
  let best = 0;
  POCKETS.forEach(([px, pz], i) => {
    const [bx, bz] = POCKETS[best] ?? [0, 0];
    if (Math.hypot(px - x, pz - z) < Math.hypot(bx - x, bz - z)) best = i;
  });
  return best;
};

/** Pieces falling into pockets, and the pouches they land in. Times are in seconds. */
export function createDrops() {
  const drops = new Map<string, Drop>();
  return {
    start(id: string, from: Vec2, time: number) {
      drops.set(id, { from, pocket: nearestPocket(from), start: time });
    },
    clear() {
      drops.clear();
    },
    /** Where the piece is drawn as it falls, or null once it's out of sight (or never fell). */
    pose(id: string, time: number): DropPose | null {
      const drop = drops.get(id);
      if (!drop) return null;
      const t = Math.max(0, (time - drop.start) / DROP_SECONDS);
      if (t >= 1) return null;
      const [px, pz] = POCKETS[drop.pocket] ?? [drop.from.x, drop.from.z];
      const slide = 1 - (1 - Math.min(t / 0.5, 1)) ** 2;
      return {
        x: drop.from.x + (px - drop.from.x) * slide,
        z: drop.from.z + (pz - drop.from.z) * slide,
        fall: FALL * t * t,
        scale: 1 - 0.25 * t,
      };
    },
    /** How far pouch `pocket` bulges with a landing piece, from 0 to 1. */
    bulge(pocket: number, time: number): number {
      let most = 0;
      for (const drop of drops.values()) {
        if (drop.pocket !== pocket) continue;
        const s = (time - drop.start - LANDS * DROP_SECONDS) / BULGE_SECONDS;
        if (s >= 0 && s <= 1) most = Math.max(most, Math.sin(Math.PI * s));
      }
      return most;
    },
    /** Whether anything is still falling or bulging, so frames are still needed. */
    active(time: number): boolean {
      const lasts = LANDS * DROP_SECONDS + BULGE_SECONDS;
      return [...drops.values()].some((drop) => time - drop.start < Math.max(lasts, DROP_SECONDS));
    },
  };
}

export type Drops = ReturnType<typeof createDrops>;
