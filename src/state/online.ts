import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { Player } from '../game/types';
import type { PerSeat, PlayerInfo, RatingChange } from '../online/protocol';

/** Why an online game ended early (see the server's `over` message). */
export type OverReason = 'forfeit' | 'abandoned' | 'left' | 'closed';

/** Why online play couldn't start or go on. */
export type OnlineError =
  | 'not-found'
  | 'full'
  | 'busy'
  | 'rate-limited'
  | 'offline'
  /** The game ended while this device was away. */
  | 'lost'
  /** The same seat was opened in another tab or window. */
  | 'elsewhere'
  | 'outdated'
  | 'server';

export type OnlineStatus =
  | { readonly kind: 'idle' }
  | { readonly kind: 'connecting'; readonly purpose: 'invite' | 'quick' | 'join' | 'resume' }
  /** Waiting for a friend to open the invite link. */
  | { readonly kind: 'inviting'; readonly link: string }
  /** Waiting for anyone with the same options. */
  | { readonly kind: 'searching' }
  | { readonly kind: 'playing' }
  | { readonly kind: 'over'; readonly reason: OverReason; readonly winner: Player | null }
  | { readonly kind: 'failed'; readonly error: OnlineError };

export interface OnlineState {
  readonly status: OnlineStatus;
  /** The connection dropped mid-game and is being made again. */
  readonly reconnecting: boolean;
  /** The opponent's connection, and when (by `performance.now()`) their seat is given up if it's away. */
  readonly opponent: { readonly here: boolean; readonly until: number | null };
  /** Who has asked for the next board, or a rematch. */
  readonly ready: { readonly me: boolean; readonly opponent: boolean };
  /** When the shot clock runs out for turn `turn`, by `performance.now()`. */
  readonly clock: { readonly turn: number; readonly endsAt: number } | null;
  /** Each seat's name and rating, if its player is signed in. */
  readonly players: PerSeat<PlayerInfo | null>;
  /** This match changes ratings. */
  readonly rated: boolean;
  /** How the last rated match changed each player's rating. */
  readonly ratings: PerSeat<RatingChange> | null;
  /** This device's seat, once it has one. */
  readonly seat: Player | null;
}

export const OFFLINE: OnlineState = {
  status: { kind: 'idle' },
  reconnecting: false,
  opponent: { here: true, until: null },
  ready: { me: false, opponent: false },
  clock: null,
  players: { 1: null, 2: null },
  rated: false,
  ratings: null,
  seat: null,
};

/**
 * How online play is going, for the screens. The game itself is in the game
 * store; this holds only what's about the connection and the other player.
 */
export const onlineStore = createStore<OnlineState>()(() => OFFLINE);

export const useOnline = <T>(selector: (state: OnlineState) => T): T =>
  useStore(onlineStore, selector);

/**
 * A rating change for the `online.ratingChange` message. Ratings as plain
 * text (1216, not 1,216), and the change signed: +16 or −12.
 */
export const ratingParams = ({ before, after }: RatingChange) => ({
  before: String(before),
  after: String(after),
  change: `${after >= before ? '+' : '−'}${String(Math.abs(after - before))}`,
});
