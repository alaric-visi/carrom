import type { World, PhysicsEvent } from '../game/physics/world';
import type { BoardState } from '../game/rules/board';
import type { BoardResult, MatchState } from '../game/rules/match';
import type { ShotOutcome } from '../game/rules/resolveShot';
import type { Tuning } from '../game/tuning';
import type { Player, Vec2 } from '../game/types';
import type { GameSettings } from './settings';

/** Waiting for the player to slide the striker or pull it back. */
export interface PlacingPhase {
  readonly kind: 'placing';
}

/** Someone has won the board; the match may be over too. */
export interface BoardOverPhase {
  readonly kind: 'boardOver';
  readonly result: BoardResult;
}

export type Phase =
  | PlacingPhase
  /** The striker is pulled back by `pull`, which points the way the shot will go. */
  | { readonly kind: 'aiming'; readonly pull: Vec2 }
  /** Pieces are moving. */
  | { readonly kind: 'simulating' }
  /**
   * The last shot is playing again. Afterwards the board goes back to `resume`
   * and the game to `after`. A celebration is the winning shot, in slow motion.
   */
  | {
      readonly kind: 'replaying';
      readonly resume: World;
      readonly after: PlacingPhase | BoardOverPhase;
      readonly celebration: boolean;
    }
  | BoardOverPhase;

/** The message for the players about what just happened. */
export type Notice =
  | { readonly kind: 'break'; readonly player: Player; readonly wonToss: boolean }
  | { readonly kind: 'outcome'; readonly outcome: ShotOutcome; readonly timedOut: boolean };

/** One piece as the online server has it. */
export interface PieceSnapshot {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly pocketed: boolean;
}

/**
 * The online server's table: everything another device needs to show the
 * game exactly as the server has it, between shots.
 */
export interface TableSnapshot {
  /** Counts turns in the room (shots, time-outs and new boards), so stale messages can be spotted. */
  readonly turn: number;
  /** Counts matches in the room: a rematch starts the next one. */
  readonly game: number;
  readonly match: MatchState;
  readonly board: BoardState;
  readonly pieces: readonly PieceSnapshot[];
  /** Shots taken on this board. */
  readonly shots: number;
  /** What the board's winner earned, once it's won. */
  readonly result: BoardResult | null;
}

export interface GameState {
  /** Changes on every new game, so views can reset. */
  readonly gameId: number;
  /** Changes whenever a new shot is set up, so timers and gestures from the last one stop. */
  readonly turnId: number;
  readonly settings: GameSettings;
  readonly match: MatchState;
  readonly board: BoardState;
  readonly phase: Phase;
  readonly notice: Notice | null;
  /**
   * The physics world. A mutable handle that the renderer reads every frame,
   * not reactive state: changing it doesn't re-render anything.
   */
  readonly world: World;
  /** False while the striker touches a coin, which blocks the shot. */
  readonly strikerClear: boolean;
  /** Pieces pocketed so far in the current shot, in order. */
  readonly shotPocketed: readonly string[];
  /** Shots taken on this board: the score in practice. */
  readonly shots: number;
  /**
   * The board just before the last shot and how it was struck, for a replay.
   * `pull` is the shot exactly as aimed, which an online game sends to the server.
   */
  readonly lastShot: {
    readonly before: World;
    readonly velocity: Vec2;
    readonly pull: Vec2;
  } | null;
  readonly tuning: Tuning;
  /** The game is paused: nothing moves, the clock stops and no shot can be taken. */
  readonly paused: boolean;
  /** This board is the lesson: practice, with one coin set up for an easy pot. */
  readonly lesson: boolean;
  /** Replay a board's winning shot in slow motion before the summary (off for reduced motion). */
  readonly celebrations: boolean;
  /**
   * Online: the pieces have stopped here, and the shot is waiting for the
   * server's ruling on it. That normally arrived long before.
   */
  readonly awaitingResult: boolean;
}

export interface GameActions {
  /** Starts a new match, with any settings given changed. */
  newGame(settings?: Partial<GameSettings>): void;
  /** Sets up the next board of a match that isn't over. */
  nextBoard(): void;
  /** Moves the striker along the baseline. It may not be played while it touches a coin. */
  slideStriker(x: number): void;
  aim(pull: Vec2): void;
  cancelAim(): void;
  /** Takes the aimed shot. Returns its power from 0 to 1, or 0 if no shot was taken. */
  shoot(): number;
  /** Advances the pieces by one frame and returns what happened, for sound. */
  simulate(seconds: number): PhysicsEvent[];
  /** The shot clock ran out: the turn ends as if the player had pocketed nothing. */
  timeOut(): void;
  /** Plays the last shot again, then puts the board back as it is now. */
  replay(): void;
  /** Ends a replay straight away, leaving the board as it was before it. */
  skipReplay(): void;
  /** Starts the lesson: a practice board with a coin placed for an easy first pot. */
  startLesson(): void;
  /** Stops play: pieces freeze, the shot clock stops and a half-drawn aim is let go. */
  pause(): void;
  resume(): void;
  /** Whether winning shots are replayed in slow motion. */
  setCelebrations(on: boolean): void;
  /** Changes how the physics feels (development builds). */
  setTuning(tuning: Tuning): void;

  // Online play. The server runs the game; this device shows it.
  /** Shows the server's table as it is, dropping anything under way here. `fresh` starts a new game. */
  showTable(
    settings: GameSettings,
    table: TableSnapshot,
    notice: Notice | null,
    fresh: boolean,
  ): void;
  /** The server's ruling on the shot just played or timed out, with the table after it. */
  settleFromServer(
    table: TableSnapshot,
    outcome: ShotOutcome,
    timedOut: boolean,
    pocketed: readonly string[],
  ): void;
  /** Plays a shot taken on another device, exactly as it was taken there. Returns its power. */
  strikeFrom(x: number, pull: Vec2): number;
}

export type GameStore = GameState & GameActions;
