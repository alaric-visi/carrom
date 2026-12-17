import type { RuleSet } from '../game/rules/board';
import type { Player } from '../game/types';

/** Online: against someone on another device, through the game server. */
export type Mode = 'pass-and-play' | 'computer' | 'practice' | 'online';
export type Difficulty = 'easy' | 'medium' | 'hard';
/** Full: the striker's path with bounces, where it meets a coin and where that coin goes. Basic: a short line. */
export type AimAssist = 'full' | 'basic' | 'off';

export interface GameSettings {
  readonly mode: Mode;
  /** How well the computer plays, in a game against it. */
  readonly difficulty: Difficulty;
  readonly rules: RuleSet;
  /** Standard rules: points needed to win the match, or null for a single board. */
  readonly target: 25 | 29 | null;
  /** Seconds allowed for each shot, or null for no clock. */
  readonly shotClock: 15 | 30 | null;
  /** Online: which player this device plays as. 1 in every other mode. */
  readonly seat: Player;
}

/** What the game starts as: today's two-player casual game. */
export const DEFAULT_SETTINGS: GameSettings = {
  mode: 'pass-and-play',
  difficulty: 'medium',
  rules: 'casual',
  target: null,
  shotClock: null,
  seat: 1,
};

/** In a game against the computer, it plays as player 2. */
export const COMPUTER: Player = 2;

export const isComputer = (settings: GameSettings, player: Player): boolean =>
  settings.mode === 'computer' && player === COMPUTER;

/** Online: `player` is the opponent, playing on their own device. */
export const isOpponent = (settings: GameSettings, player: Player): boolean =>
  settings.mode === 'online' && player !== settings.seat;

/**
 * Whether `player`'s shots are taken on this device, by someone here. Not the
 * computer's, and not an online opponent's.
 */
export const playsHere = (settings: GameSettings, player: Player): boolean =>
  !isComputer(settings, player) && !isOpponent(settings, player);

/**
 * Whose side of the board the camera sits on: the player to shoot, unless only
 * one person is playing here or the camera is set to stay put.
 */
export function viewpoint(settings: GameSettings, turn: Player, fixed = false): Player {
  if (settings.mode === 'online') return settings.seat;
  return settings.mode === 'pass-and-play' && !fixed ? turn : 1;
}

/** Who a player is to the people playing, for messages: `{ who, number }` fills a message's arguments. */
export function speaker(
  settings: GameSettings,
  player: Player,
): { readonly who: 'you' | 'computer' | 'opponent' | 'player'; readonly number: Player } {
  switch (settings.mode) {
    case 'pass-and-play':
      return { who: 'player', number: player };
    case 'online':
      return { who: player === settings.seat ? 'you' : 'opponent', number: player };
    default:
      return { who: player === 1 ? 'you' : 'computer', number: player };
  }
}
