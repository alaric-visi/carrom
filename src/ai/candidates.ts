import { COIN_RADIUS, POCKETS, STRIKER_MAX_X, STRIKER_RADIUS } from '../game/constants';
import { QUEEN_ID, baselineZ, coinType } from '../game/layout';
import { coinsOnBoard, type Body, type World } from '../game/physics/world';
import { isStrikerClear } from '../game/placement';
import { colorOf, type BoardState } from '../game/rules/board';
import type { Vec2 } from '../game/types';
import type { AiLevel } from './levels';
import type { AiShot } from './trial';

/** Cuts thinner than this (the cosine between the striker's path and the coin's) rarely work. */
const THINNEST_CUT = 0.35;
/** Random shots go up the board, within this angle either side of straight, in radians. */
const RANDOM_SPREAD = 1.4;

const unit = (x: number, z: number): Vec2 => {
  const length = Math.hypot(x, z) || 1;
  return { x: x / length, z: z / length };
};

/** Coins worth aiming at: your own colour (any colour before colours are decided) and the queen. */
function targets(world: World, board: BoardState): Body[] {
  const own = colorOf(board.player1Color, board.turn);
  return coinsOnBoard(world).filter(
    (coin) => coin.id === QUEEN_ID || own === null || coinType(coin.id) === own,
  );
}

/** Evenly spaced striker spots along the baseline. */
const spreadSpots = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    count === 1 ? 0 : -STRIKER_MAX_X + (2 * STRIKER_MAX_X * i) / (count - 1),
  );

/**
 * The shots worth trying: for each target coin and pocket, the striker aimed
 * at the "ghost" spot that knocks the coin straight at the pocket, from a few
 * places on the baseline, including the one that lines everything up. Then
 * some random shots, which turn up bank shots and safe plays.
 */
export function candidateShots(
  world: World,
  board: BoardState,
  level: AiLevel,
  random: () => number,
): AiShot[] {
  const z = baselineZ(board.turn);
  const coins = coinsOnBoard(world);
  const clear = (x: number) => Math.abs(x) <= STRIKER_MAX_X && isStrikerClear(x, z, coins);
  const aimed: { shot: AiShot; promise: number }[] = [];

  for (const coin of targets(world, board)) {
    for (const [px, pz] of POCKETS) {
      const toPocket = unit(px - coin.x, pz - coin.z);
      const reach = STRIKER_RADIUS + COIN_RADIUS;
      const ghost = { x: coin.x - toPocket.x * reach, z: coin.z - toPocket.z * reach };
      // Where the line from the pocket through the coin meets the baseline.
      const back = (ghost.z - z) / toPocket.z;
      const straight = back > 0 ? [ghost.x - toPocket.x * back] : [];

      for (const x of [...straight, ...spreadSpots(level.placements)]) {
        if (!clear(x)) continue;
        const direction = unit(ghost.x - x, ghost.z - z);
        const cut = direction.x * toPocket.x + direction.z * toPocket.z;
        if (cut < THINNEST_CUT) continue;
        // Full-on, short shots are likelier to work, so they are tried first.
        const travel = Math.hypot(ghost.x - x, ghost.z - z) + Math.hypot(px - coin.x, pz - coin.z);
        const promise = cut / (1 + travel);
        for (const power of level.powers) aimed.push({ shot: { x, direction, power }, promise });
      }
    }
  }

  aimed.sort((a, b) => b.promise - a.promise);
  const shots = aimed.map(({ shot }) => shot);

  const upBoard = Math.sign(-z);
  for (let i = 0; i < level.randomShots; i++) {
    const x = (random() * 2 - 1) * STRIKER_MAX_X;
    if (!clear(x)) continue;
    const angle = (random() * 2 - 1) * RANDOM_SPREAD;
    shots.push({
      x,
      direction: { x: Math.sin(angle), z: upBoard * Math.cos(angle) },
      power: 0.3 + random() * 0.7,
    });
  }
  return shots;
}
