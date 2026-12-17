import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { MAX_PULL, STRIKER_MAX_X } from '../game/constants';
import { COIN_LAYOUT, STRIKER_ID } from '../game/layout';
import { advance } from '../game/physics/step';
import {
  cloneWorld,
  createWorld,
  getBody,
  placeBody,
  retune,
  strike,
  type PhysicsEvent,
  type World,
} from '../game/physics/world';
import type { Shot } from '../game/rules/resolveShot';
import { isShot, pullLength, shotPower, shotVelocity } from '../game/shot';
import { DEFAULT_TUNING, type Tuning } from '../game/tuning';
import type { Vec2 } from '../game/types';
import { DEFAULT_SETTINGS, isComputer, isOpponent, type GameSettings } from './settings';
import { setUpLesson, startBoard, startMatch, strikerIsClear } from './setup';
import { settleShot, type SettledShot } from './turn';
import type {
  BoardOverPhase,
  GameState,
  GameStore,
  Notice,
  PieceSnapshot,
  PlacingPhase,
} from './types';

/** A celebration replays the winning shot at this fraction of its speed... */
const SLOW_MOTION = 0.4;
/** ...and ends this many seconds after its last piece drops, rather than waiting for everything to stop. */
const CELEBRATION_HOLD = 1.2;

const PLACING: PlacingPhase = { kind: 'placing' };

/** Puts every piece where the server has it, at rest. */
function placePieces(world: World, pieces: readonly PieceSnapshot[]): void {
  world.moving = false;
  world.accumulator = 0;
  for (const piece of pieces) {
    const body = getBody(world, piece.id);
    placeBody(body, piece);
    body.pocketed = piece.pocketed;
  }
}

/** True while pieces are moving on screen: a shot or a replay, not paused. */
export const isMoving = (state: GameState): boolean =>
  !state.paused && (state.phase.kind === 'simulating' || state.phase.kind === 'replaying');

/**
 * Whether leaving now would throw away a game that has started: shots have
 * been taken, or boards played, and the match isn't over.
 */
export const gameInProgress = (state: GameState): boolean =>
  state.match.winner === null &&
  state.phase.kind !== 'boardOver' &&
  (state.shots > 0 || state.match.results.length > 0 || state.board.pocketed.length > 0);

function freshGame(
  gameId: number,
  settings: GameSettings,
  tuning: Tuning,
  random: () => number,
  celebrations: boolean,
): GameState {
  const match = startMatch(settings, random);
  const { board, world } = startBoard(match, tuning);
  return {
    gameId,
    turnId: 0,
    settings,
    match,
    board,
    phase: { kind: 'placing' },
    notice: { kind: 'break', player: board.turn, wonToss: match.settings.rules === 'standard' },
    world,
    strikerClear: true,
    shotPocketed: [],
    shots: 0,
    lastShot: null,
    tuning,
    paused: false,
    lesson: false,
    celebrations,
    awaitingResult: false,
  };
}

/** `random` decides the toss; tests pass a fixed one. */
export const createGameStore = (random: () => number = Math.random) =>
  createStore<GameStore>()((set, get) => {
    /** Applies the rules to a finished (or timed-out) shot and sets up what comes next. */
    const finishShot = (shot: Shot, timedOut: boolean) => {
      const { board, match, world, settings, turnId, shots } = get();
      const settled = settleShot(board, match, world, shot, settings.mode === 'practice');
      showSettled(settled, timedOut, shot.pocketed, {
        turnId: turnId + 1,
        shots: timedOut ? shots : shots + 1,
      });
    };

    /** Shows a settled shot: what happened, then the next shot or the board's end. */
    const showSettled = (
      settled: SettledShot,
      timedOut: boolean,
      pocketed: readonly string[],
      counts: { turnId: number; shots: number },
    ) => {
      const notice: Notice = { kind: 'outcome', outcome: settled.outcome, timedOut };
      const common = {
        ...counts,
        board: settled.board,
        match: settled.match,
        notice,
        shotPocketed: [],
        strikerClear: strikerIsClear(get().world),
        awaitingResult: false,
      };
      if (!settled.result) {
        set({ ...common, phase: PLACING });
        return;
      }
      const over: BoardOverPhase = { kind: 'boardOver', result: settled.result };
      const { lastShot, celebrations } = get();
      set({ ...common, phase: over });
      if (celebrations && lastShot && !timedOut) {
        startReplay(over, true, pocketed);
      }
    };

    /** Strikes the striker with `pull`, starting a shot. */
    const launch = (pull: Vec2) => {
      const { world } = get();
      const velocity = shotVelocity(pull, world.tuning.maxShotSpeed);
      const before = cloneWorld(world);
      strike(world, velocity);
      set({
        phase: { kind: 'simulating' },
        shotPocketed: [],
        lastShot: { before, velocity, pull },
        awaitingResult: false,
      });
      return shotPower(pull);
    };

    const online = () => get().settings.mode === 'online';

    /** Ids still to drop before a celebration can end, and how long to linger after. */
    let finale: { remaining: Set<string>; hold: number } | null = null;

    const startReplay = (
      after: PlacingPhase | BoardOverPhase,
      celebration: boolean,
      pocketed: readonly string[] = [],
    ) => {
      const { lastShot, world } = get();
      if (!lastShot) return;
      const rerun = cloneWorld(lastShot.before);
      strike(rerun, lastShot.velocity);
      finale = celebration ? { remaining: new Set(pocketed), hold: CELEBRATION_HOLD } : null;
      set({ world: rerun, phase: { kind: 'replaying', resume: world, after, celebration } });
    };

    const endReplay = () => {
      const { phase } = get();
      if (phase.kind !== 'replaying') return;
      finale = null;
      set({ world: phase.resume, phase: phase.after });
    };

    /** Whether a celebration has shown enough: its pieces have dropped and it has lingered a moment. */
    const finaleOver = (events: readonly PhysicsEvent[], seconds: number) => {
      if (!finale) return false;
      for (const event of events) if (event.type === 'pocketed') finale.remaining.delete(event.id);
      if (finale.remaining.size > 0) return false;
      finale.hold -= seconds;
      return finale.hold <= 0;
    };

    return {
      ...freshGame(0, DEFAULT_SETTINGS, DEFAULT_TUNING, random, true),

      newGame: (changes = {}) => {
        const { gameId, settings, tuning, celebrations } = get();
        finale = null;
        set(freshGame(gameId + 1, { ...settings, ...changes }, tuning, random, celebrations));
      },

      startLesson: () => {
        get().newGame({ mode: 'practice' });
        setUpLesson(get().world);
        set({ lesson: true, notice: null, strikerClear: strikerIsClear(get().world) });
      },

      nextBoard: () => {
        const { phase, match, tuning, turnId } = get();
        if (phase.kind !== 'boardOver' || match.winner || online()) return;
        const { board, world } = startBoard(match, tuning);
        set({
          board,
          world,
          phase: PLACING,
          notice: { kind: 'break', player: board.turn, wonToss: false },
          turnId: turnId + 1,
          strikerClear: true,
          shots: 0,
          lastShot: null,
          paused: false,
        });
      },

      slideStriker: (x) => {
        const { phase, world, paused } = get();
        if (phase.kind !== 'placing' || paused) return;
        const striker = getBody(world, STRIKER_ID);
        const clamped = Math.max(-STRIKER_MAX_X, Math.min(STRIKER_MAX_X, x));
        placeBody(striker, { x: clamped, z: striker.z });
        set({ strikerClear: strikerIsClear(world) });
      },

      aim: (pull) => {
        const { phase, strikerClear, paused } = get();
        if ((phase.kind !== 'placing' && phase.kind !== 'aiming') || !strikerClear || paused)
          return;
        const length = pullLength(pull);
        const scale = length > MAX_PULL ? MAX_PULL / length : 1;
        set({ phase: { kind: 'aiming', pull: { x: pull.x * scale, z: pull.z * scale } } });
      },

      cancelAim: () => {
        if (get().phase.kind === 'aiming') set({ phase: PLACING });
      },

      shoot: () => {
        const { phase, paused, settings, board } = get();
        // An online opponent's shots come from the server, through strikeFrom.
        if (phase.kind !== 'aiming' || paused || isOpponent(settings, board.turn)) return 0;
        if (!isShot(phase.pull)) {
          set({ phase: PLACING });
          return 0;
        }
        return launch(phase.pull);
      },

      simulate: (seconds) => {
        const { phase, world, paused } = get();
        if (paused || (phase.kind !== 'simulating' && phase.kind !== 'replaying')) return [];
        if (phase.kind === 'replaying') {
          const events = advance(world, phase.celebration ? seconds * SLOW_MOTION : seconds);
          const settled = events.some((event) => event.type === 'settled');
          if (finaleOver(events, seconds) || settled) endReplay();
          return events;
        }
        const events = advance(world, seconds);
        const settled = events.some((event) => event.type === 'settled');
        const pocketed = events.flatMap((event) => (event.type === 'pocketed' ? [event.id] : []));
        const shotPocketed = [...get().shotPocketed, ...pocketed];
        if (pocketed.length > 0) set({ shotPocketed });
        if (settled && online()) {
          // The server rules on the shot; its ruling is shown through settleFromServer.
          set({ awaitingResult: true });
        } else if (settled) {
          finishShot(
            {
              pocketed: shotPocketed.filter((id) => id !== STRIKER_ID),
              strikerPocketed: shotPocketed.includes(STRIKER_ID),
            },
            false,
          );
        }
        return events;
      },

      timeOut: () => {
        const { phase, settings, board, paused } = get();
        if ((phase.kind !== 'placing' && phase.kind !== 'aiming') || paused) return;
        // Online, the server keeps the time.
        if (settings.mode === 'practice' || settings.mode === 'online') return;
        if (isComputer(settings, board.turn)) return;
        finishShot({ pocketed: [], strikerPocketed: false }, true);
      },

      replay: () => {
        const { phase, settings, board, paused } = get();
        if (phase.kind !== 'placing' || paused || isComputer(settings, board.turn)) return;
        // Online, the opponent's next shot could arrive mid-replay.
        if (settings.mode === 'online') return;
        startReplay(PLACING, false);
      },

      skipReplay: endReplay,

      pause: () => {
        const { phase, paused } = get();
        if (paused || phase.kind === 'boardOver') return;
        set({ paused: true, phase: phase.kind === 'aiming' ? PLACING : phase });
      },

      resume: () => {
        if (get().paused) set({ paused: false });
      },

      setCelebrations: (on) => {
        set({ celebrations: on });
      },

      setTuning: (tuning) => {
        retune(get().world, tuning);
        set({ tuning });
      },

      showTable: (settings, table, notice, fresh) => {
        endReplay();
        finale = null;
        const { gameId, tuning, world: current } = get();
        const world = fresh ? createWorld(COIN_LAYOUT, { x: 0, z: 0 }, tuning) : current;
        placePieces(world, table.pieces);
        set({
          ...(fresh ? { gameId: gameId + 1, lastShot: null, lesson: false } : {}),
          settings,
          world,
          match: table.match,
          board: table.board,
          phase: table.result ? { kind: 'boardOver', result: table.result } : PLACING,
          notice,
          turnId: table.turn,
          shots: table.shots,
          strikerClear: strikerIsClear(world),
          shotPocketed: [],
          awaitingResult: false,
          paused: false,
        });
      },

      settleFromServer: (table, outcome, timedOut, pocketed) => {
        endReplay();
        placePieces(get().world, table.pieces);
        showSettled(
          { board: table.board, match: table.match, outcome, result: table.result },
          timedOut,
          pocketed,
          { turnId: table.turn, shots: table.shots },
        );
      },

      strikeFrom: (x, pull) => {
        const { phase, world, settings } = get();
        if (settings.mode !== 'online' || (phase.kind !== 'placing' && phase.kind !== 'aiming')) {
          return 0;
        }
        const striker = getBody(world, STRIKER_ID);
        placeBody(striker, { x, z: striker.z });
        return launch(pull);
      },
    };
  });

/** The one game the app plays. */
export const gameStore = createGameStore();

/** Reads part of the game state in a component, re-rendering only when that part changes. */
export const useGame = <T>(selector: (state: GameStore) => T): T => useStore(gameStore, selector);
