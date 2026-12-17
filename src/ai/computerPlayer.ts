import { MAX_PULL } from '../game/constants';
import { STRIKER_ID } from '../game/layout';
import { cloneWorld, getBody } from '../game/physics/world';
import { gameStore } from '../state/gameStore';
import { isComputer } from '../state/settings';
import type { GameStore } from '../state/types';
import { createAiClient, type AiClient } from './aiClient';
import type { AiShot } from './trial';

/** The computer seems to think for at least this long, so its turn doesn't feel abrupt. */
const MIN_THINKING_MS = 700;
/** Time between the small moves that slide the striker and draw it back. */
const MOVE_MS = 35;
const MOVES = 12;
/** Pause at full draw before letting go, so the player can see the aim. */
const HOLD_MS = 350;

type Store = typeof gameStore;

/**
 * Plays the computer's turns: when it's to shoot, asks the AI for a shot,
 * then slides the striker, draws it back and lets go, as a person would.
 * Anything that ends the turn early (New Game, say) cancels it. Returns a
 * function that stops it.
 */
export function startComputerPlayer(
  store: Store = gameStore,
  client: AiClient = createAiClient(),
  onShoot: (power: number) => void = () => undefined,
): () => void {
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let playingTurn: string | null = null;

  const turnKey = (state: GameStore) => `${String(state.gameId)}:${String(state.turnId)}`;
  const later = (ms: number, action: () => void) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      // Only act if it's still the same turn.
      if (playingTurn === turnKey(store.getState())) action();
    }, ms);
    timers.add(timer);
  };
  const stop = () => {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    client.cancel();
  };

  const play = (shot: AiShot) => {
    const startX = getBody(store.getState().world, STRIKER_ID).x;
    for (let i = 1; i <= MOVES; i++) {
      later(i * MOVE_MS, () =>
        store.getState().slideStriker(startX + ((shot.x - startX) * i) / MOVES),
      );
    }
    const pullStart = (MOVES + 2) * MOVE_MS;
    for (let i = 1; i <= MOVES; i++) {
      const draw = (shot.power * MAX_PULL * i) / MOVES;
      later(pullStart + i * MOVE_MS, () =>
        store.getState().aim({ x: shot.direction.x * draw, z: shot.direction.z * draw }),
      );
    }
    later(pullStart + MOVES * MOVE_MS + HOLD_MS, () => {
      const power = store.getState().shoot();
      if (power > 0) onShoot(power);
    });
  };

  const onChange = (state: GameStore) => {
    if (state.paused) {
      // Paused: drop the turn in progress and plan it afresh on resuming.
      stop();
      playingTurn = null;
      return;
    }
    const key = turnKey(state);
    const computersTurn =
      state.phase.kind === 'placing' && isComputer(state.settings, state.board.turn);
    if (!computersTurn) {
      // A new turn, game or board that isn't the computer's: drop anything in progress.
      if (playingTurn !== null && playingTurn !== key) {
        stop();
        playingTurn = null;
      }
      return;
    }
    if (playingTurn === key) return;
    stop();
    playingTurn = key;
    const started = Date.now();
    void client
      .choose({
        world: cloneWorld(state.world),
        board: state.board,
        difficulty: state.settings.difficulty,
        seed: Math.floor(Math.random() * 2 ** 32),
      })
      .then((shot) => {
        if (!shot || playingTurn !== key) return;
        later(Math.max(0, MIN_THINKING_MS - (Date.now() - started)), () => {
          play(shot);
        });
      });
  };

  const unsubscribe = store.subscribe(onChange);
  onChange(store.getState());
  return () => {
    unsubscribe();
    stop();
    // An answer already on its way is then ignored too.
    playingTurn = null;
  };
}
