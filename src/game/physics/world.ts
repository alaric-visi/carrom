import { COIN_RADIUS, STRIKER_RADIUS } from '../constants';
import { STRIKER_ID } from '../layout';
import { COIN_MASS, DEFAULT_TUNING, type Tuning } from '../tuning';
import type { Vec2 } from '../types';

export interface Body {
  readonly id: string;
  readonly kind: 'coin' | 'striker';
  readonly radius: number;
  /** Changes only when the striker's mass is retuned. */
  mass: number;
  x: number;
  z: number;
  /** Position at the start of the latest step, for smooth drawing between steps. */
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  pocketed: boolean;
}

/**
 * The physics world. Plain mutable data: stepping it changes it in place, and
 * the renderer reads it every frame without going through React.
 */
export interface World {
  readonly bodies: Body[];
  /** Simulated time waiting to be stepped, in seconds. */
  accumulator: number;
  /** True from a strike until every piece has stopped. */
  moving: boolean;
  tuning: Tuning;
}

export type PhysicsEvent =
  /** Two pieces hit. `speed` is how fast they were closing, in units per second. */
  | { readonly type: 'collision'; readonly a: string; readonly b: string; readonly speed: number }
  /** A piece bounced off a cushion at `speed` units per second. */
  | { readonly type: 'cushion'; readonly id: string; readonly speed: number }
  /** A piece hit a pocket's jaw too fast and bounced back out. */
  | { readonly type: 'rattle'; readonly id: string; readonly speed: number }
  | { readonly type: 'pocketed'; readonly id: string }
  /** Every piece has stopped. Sent once per shot. */
  | { readonly type: 'settled' };

export interface PieceStart extends Vec2 {
  readonly id: string;
}

const makeBody = (id: string, kind: Body['kind'], { x, z }: Vec2, tuning: Tuning): Body => ({
  id,
  kind,
  radius: kind === 'striker' ? STRIKER_RADIUS : COIN_RADIUS,
  mass: kind === 'striker' ? tuning.strikerMass : COIN_MASS,
  x,
  z,
  prevX: x,
  prevZ: z,
  vx: 0,
  vz: 0,
  pocketed: false,
});

export function createWorld(
  coins: readonly PieceStart[],
  striker: Vec2,
  tuning: Tuning = DEFAULT_TUNING,
): World {
  return {
    bodies: [
      ...coins.map((coin) => makeBody(coin.id, 'coin', coin, tuning)),
      makeBody(STRIKER_ID, 'striker', striker, tuning),
    ],
    accumulator: 0,
    moving: false,
    tuning,
  };
}

/** An independent copy, for trying out shots without touching the real board. */
export const cloneWorld = (world: World): World => ({
  bodies: world.bodies.map((body) => ({ ...body })),
  accumulator: 0,
  moving: world.moving,
  tuning: world.tuning,
});

/** Changes how the world feels from the next step on. */
export function retune(world: World, tuning: Tuning): void {
  world.tuning = tuning;
  getBody(world, STRIKER_ID).mass = tuning.strikerMass;
}

export function getBody(world: World, id: string): Body {
  const body = world.bodies.find((candidate) => candidate.id === id);
  if (!body) throw new Error(`No piece with id ${id}`);
  return body;
}

/** Puts a piece at rest at (x, z), back on the board if it was pocketed. */
export function placeBody(body: Body, { x, z }: Vec2): void {
  body.x = body.prevX = x;
  body.z = body.prevZ = z;
  body.vx = body.vz = 0;
  body.pocketed = false;
}

/** Sends the striker off at the given velocity, starting a shot. */
export function strike(world: World, velocity: Vec2): void {
  const striker = getBody(world, STRIKER_ID);
  striker.vx = velocity.x;
  striker.vz = velocity.z;
  world.accumulator = 0;
  world.moving = true;
}

/** Coins still on the board, as discs, for placement checks. */
export const coinsOnBoard = (world: World) =>
  world.bodies.filter((body) => body.kind === 'coin' && !body.pocketed);

/**
 * Where to draw a piece: between its last two stepped positions, `alpha`
 * (0-1) of the way through the current step. Hides the step rate on
 * high-refresh screens.
 */
export const drawPosition = (body: Body, alpha: number): Vec2 => ({
  x: body.prevX + (body.x - body.prevX) * alpha,
  z: body.prevZ + (body.z - body.prevZ) * alpha,
});
