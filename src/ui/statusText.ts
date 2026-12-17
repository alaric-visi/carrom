import { coinsLeft, colorOf, scoreOf, type BoardState } from '../game/rules/board';
import type { BoardResult, MatchState } from '../game/rules/match';
import { isShot } from '../game/shot';
import type { CoinColor, Player } from '../game/types';
import { t } from '../i18n/i18n';
import { isComputer, isOpponent, speaker, type GameSettings } from '../state/settings';
import type { GameState } from '../state/types';

/** What the player should do now, or what's happening, for the status panel. */
export function promptText(state: GameState): string | null {
  const { phase, settings, board } = state;
  const computer = isComputer(settings, board.turn);
  const opponent = isOpponent(settings, board.turn);
  switch (phase.kind) {
    case 'placing':
      if (computer) return t('prompt.thinking');
      if (opponent) return t('prompt.opponentTurn');
      if (!state.strikerClear) return t('prompt.blocked');
      return t('prompt.turn', speaker(settings, board.turn));
    case 'aiming':
      if (computer) return t('prompt.computerAiming');
      if (opponent) return t('prompt.opponentAiming');
      return isShot(phase.pull) ? t('prompt.release') : t('prompt.pullFurther');
    case 'simulating':
      return state.awaitingResult ? t('prompt.confirming') : t('prompt.moving');
    case 'replaying':
      return phase.celebration ? t('prompt.celebrating') : t('prompt.replaying');
    case 'boardOver':
      return null;
  }
}

/** One player's card in the top bar: name, the headline number and the details under it. */
export interface CardText {
  readonly name: string;
  readonly colour: CoinColor | null;
  readonly score: string;
  readonly details: readonly string[];
  /** The queen is waiting for this player to cover it. */
  readonly awaitingQueen: boolean;
}

export function cardText(state: GameState, player: Player): CardText {
  const { board, match, settings } = state;
  const colour = colorOf(board.player1Color, player);
  const queen = board.queen;
  const awaitingQueen = queen.status === 'awaiting-cover' && queen.by === player;
  const queenText =
    queen.status === 'covered' && queen.by === player
      ? [t('card.queenCovered')]
      : awaitingQueen
        ? [t('card.queenAwaiting')]
        : [];
  const name = t('player.name', speaker(settings, player));

  if (board.rules === 'casual') {
    return {
      name,
      colour,
      score: t('card.points', { count: scoreOf(board, player) }),
      details: [t('card.colour', { colour: colour ?? 'none' }), ...queenText],
      awaitingQueen,
    };
  }
  const { target } = match.settings;
  return {
    name,
    colour,
    score: colour ? t('card.left', { count: coinsLeft(board.pocketed, colour) }) : '',
    details: [
      ...(target ? [t('card.matchPoints', { points: match.points[player], target })] : []),
      ...(board.dues[player] > 0 ? [t('card.owes', { count: board.dues[player] })] : []),
      ...queenText,
    ],
    awaitingQueen,
  };
}

/** The practice scoreboard. */
export const practiceText = (state: GameState): string =>
  t('card.practice', {
    pocketed: state.board.pocketed.length + (state.board.queen.status === 'on-board' ? 0 : 1),
    shots: state.shots,
  });

export interface Summary {
  readonly title: string;
  readonly lines: readonly string[];
  /** Whether the match is over, or there's another board to play. */
  readonly matchOver: boolean;
}

/** What the end-of-board summary says. */
export function boardSummary(
  result: BoardResult,
  board: BoardState,
  match: MatchState,
  settings: GameSettings,
  shots: number,
): Summary {
  const matchOver = match.winner !== null;
  if (settings.mode === 'practice') {
    return { title: t('summary.cleared'), lines: [t('summary.took', { count: shots })], matchOver };
  }
  const winner = speaker(settings, result.winner);
  if (board.rules === 'casual') {
    return {
      title: t('summary.won', { ...winner, what: 'board' }),
      lines: [t('summary.finalScore', { first: scoreOf(board, 1), second: scoreOf(board, 2) })],
      matchOver,
    };
  }

  const lines = [
    t('summary.left', { coins: result.coins, queen: result.queen, points: result.points }),
  ];
  const { target } = match.settings;
  if (target) {
    lines.push(t('summary.match', { first: match.points[1], second: match.points[2], target }));
  }
  const what = matchOver && target ? 'match' : 'board';
  return { title: t('summary.won', { ...winner, what }), lines, matchOver };
}

/** What the banner says for this state, or null when there's no handover to show. */
export function bannerText(state: GameState, boardStarted: boolean): string | null {
  if (state.settings.mode === 'practice' || state.lesson || state.phase.kind === 'boardOver') {
    return null;
  }
  const who = speaker(state.settings, state.board.turn);
  return boardStarted ? t('banner.breaks', who) : t('banner.turn', who);
}
