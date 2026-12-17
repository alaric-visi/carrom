import { MAX_PULL } from '../game/constants';
import { STRIKER_ID } from '../game/layout';
import { getBody } from '../game/physics/world';
import { pullLength } from '../game/shot';
import type { createGameStore } from '../state/gameStore';
import type { GameSettings } from '../state/settings';
import type { Notice } from '../state/types';
import type { ServerMessage } from './protocol';

type Store = ReturnType<typeof createGameStore>;
type ShotMessage = Extract<ServerMessage, { type: 'shot' }>;
type TimeoutMessage = Extract<ServerMessage, { type: 'timeout' }>;
type TableMessage = Extract<ServerMessage, { type: 'table' }>;

/** The opponent's hand: small moves to slide the striker and draw it back, then a pause at full draw. */
const MOVES = 8;
const MOVE_MS = 40;
const HOLD_MS = 250;
/**
 * Slack for a shot playing out here after the server has ruled on it. A
 * device that falls further behind than this (a slow phone, a page in the
 * background) jumps to the result rather than keep the other player waiting.
 */
const BEHIND_MS = 3000;

export interface SyncHooks {
  /** A shot from the other device has been struck here, at this power. */
  readonly onStrike: (power: number) => void;
  /** True while the page can't be seen: shots are shown at once rather than played. */
  readonly hidden: () => boolean;
}

/**
 * Shows an online game as the server rules it. Each shot the server rules on
 * is played out here too, with the same physics: the opponent's from the
 * inputs they sent (after a short show of sliding and aiming), and this
 * player's own as they took it. Once the pieces stop, the server's ruling
 * and its exact positions are applied, so the two devices never drift apart.
 * Rulings are shown strictly in order.
 */
export class TableSync {
  private readonly queue: (ShotMessage | TimeoutMessage)[] = [];
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  /** Playing the opponent's slide and aim before their shot. */
  private animating = false;
  /** True while a shot from the server is being struck, so it isn't sent back. */
  private replaying = false;
  private pumping = false;
  /** The playout here is too far behind the ruling at the head of the queue. */
  private late = false;
  private watching: number | null = null;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly store: Store,
    private readonly hooks: SyncHooks,
  ) {
    // Pieces stopping here may be what the next ruling is waiting for.
    this.unsubscribe = store.subscribe(() => {
      this.pump();
    });
  }

  /** Whether the shot being struck now came from the server rather than this player. */
  get strikingFromServer(): boolean {
    return this.replaying;
  }

  /**
   * The server's table as it is now: a new board or match, or the game after
   * a reconnection. Replaces anything shown or queued here.
   */
  table(message: TableMessage, settings: GameSettings, fresh: boolean): void {
    this.cancel();
    const { table } = message;
    const notice: Notice | null = message.start
      ? {
          kind: 'break',
          player: table.board.turn,
          wonToss: table.match.settings.rules === 'standard' && table.match.results.length === 0,
        }
      : null;
    this.store.getState().showTable(settings, table, notice, fresh);
  }

  /** A ruling on a shot or a time-out, to show after any before it. */
  ruling(message: ShotMessage | TimeoutMessage): void {
    this.queue.push(message);
    this.pump();
  }

  stop(): void {
    this.cancel();
    this.unsubscribe();
  }

  private cancel(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.queue.length = 0;
    this.animating = false;
    this.late = false;
    this.watching = null;
  }

  /** Shows the queued rulings that are ready to be shown. */
  private pump(): void {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.queue.length > 0 && !this.animating && this.showNext()) this.queue.shift();
    } finally {
      this.pumping = false;
    }
  }

  /** Shows the first queued ruling if it's ready to be. False if it has to wait. */
  private showNext(): boolean {
    const next = this.queue[0];
    if (!next) return false;
    const state = this.store.getState();
    if (next.turn < state.turnId) return true; // Already shown, through a newer table.

    const settle = () => {
      state.settleFromServer(
        next.table,
        next.outcome,
        next.type === 'timeout',
        next.type === 'shot' ? next.pocketed : [],
      );
    };
    // Out of step (a ruling went missing), a time-out, or a page no one is
    // looking at: show the result straight away.
    if (next.turn > state.turnId || next.type === 'timeout' || this.hooks.hidden()) {
      settle();
      return true;
    }
    switch (state.phase.kind) {
      case 'simulating':
        // This shot is already playing out here: show the ruling once it stops.
        if (!state.awaitingResult && !this.late) {
          this.watch(next);
          return false;
        }
        this.late = false;
        this.watching = null;
        settle();
        return true;
      case 'placing':
      case 'aiming':
        this.playShot(next);
        return false;
      default:
        settle();
        return true;
    }
  }

  /** Gives a playout here as long as the shot took, and a little more, to finish. */
  private watch(ruling: ShotMessage | TimeoutMessage): void {
    if (this.watching === ruling.turn) return;
    this.watching = ruling.turn;
    const seconds = ruling.type === 'shot' ? ruling.seconds : 0;
    this.later(seconds * 1000 + BEHIND_MS, () => {
      if (this.queue[0] !== ruling) return;
      this.late = true;
      this.pump();
    });
  }

  /** Slides the striker and draws it back as the opponent did, then strikes exactly as they did. */
  private playShot(shot: ShotMessage): void {
    this.animating = true;
    const game = () => this.store.getState();
    const startX = getBody(game().world, STRIKER_ID).x;
    const length = pullLength(shot.pull);
    const direction = { x: shot.pull.x / length, z: shot.pull.z / length };
    const draw = Math.min(length, MAX_PULL);

    for (let i = 1; i <= MOVES; i++) {
      this.later(i * MOVE_MS, () => {
        game().slideStriker(startX + ((shot.x - startX) * i) / MOVES);
      });
    }
    const pullStart = (MOVES + 2) * MOVE_MS;
    for (let i = 1; i <= MOVES; i++) {
      this.later(pullStart + i * MOVE_MS, () => {
        const part = (draw * i) / MOVES;
        game().aim({ x: direction.x * part, z: direction.z * part });
      });
    }
    this.later(pullStart + MOVES * MOVE_MS + HOLD_MS, () => {
      this.animating = false;
      this.replaying = true;
      const power = (() => {
        try {
          return game().strikeFrom(shot.x, shot.pull);
        } finally {
          this.replaying = false;
        }
      })();
      if (power > 0) this.hooks.onStrike(power);
      this.pump();
    });
  }

  private later(ms: number, action: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      action();
    }, ms);
    this.timers.add(timer);
  }
}
