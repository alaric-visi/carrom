import type { ShotOutcome } from '../game/rules/resolveShot';
import { t } from '../i18n/i18n';
import { speaker, type GameSettings } from '../state/settings';
import type { Notice } from '../state/types';

export type Tone = 'good' | 'bad' | 'neutral';
export interface Message {
  readonly text: string;
  readonly tone: Tone;
}

/** Sentences joined into one message. Each is translated whole, so word order is the translator's. */
const sentences = (...parts: readonly (string | false)[]) => parts.filter(Boolean).join(' ');

function practiceMessage(outcome: ShotOutcome): Message {
  if (outcome.winner) return { text: t('outcome.practiceCleared'), tone: 'good' };
  if (outcome.fouls.length > 0) return { text: t('outcome.practiceStriker'), tone: 'neutral' };
  if (outcome.points > 0) {
    return { text: t('outcome.coinsDown', { count: outcome.coins }), tone: 'good' };
  }
  return { text: t('outcome.practiceMiss'), tone: 'neutral' };
}

function foulMessage(outcome: ShotOutcome): Message {
  const coinsBack = outcome.returned.filter((id) => id !== 'queen').length;
  const text = sentences(
    outcome.fouls.includes('striker-pocketed') ? t('outcome.foulStriker') : t('outcome.foul'),
    outcome.fouls.includes('opponent-last-coin') && t('outcome.foulOpponentLast'),
    outcome.fouls.includes('last-coin-before-queen') && t('outcome.foulLastBeforeQueen'),
    coinsBack > 0 && t('outcome.returned', { count: coinsBack }),
    outcome.penalty === 'owed' && t('outcome.penaltyOwed'),
    outcome.queen === 'returned' && t('outcome.queenReturned'),
  );
  return { text, tone: 'bad' };
}

/** What to tell the players after a shot, and whether it's good or bad news. */
export function outcomeMessage(outcome: ShotOutcome, settings: GameSettings): Message {
  if (settings.mode === 'practice') return practiceMessage(outcome);
  if (outcome.winner) {
    return { text: t('outcome.wonBoard', speaker(settings, outcome.winner)), tone: 'good' };
  }
  if (outcome.fouls.length > 0) return foulMessage(outcome);

  const paid = outcome.duesPaid > 0 && t('outcome.duesPaid', { count: outcome.duesPaid });
  switch (outcome.queen) {
    case 'covered':
      return { text: sentences(t('outcome.queenCovered'), paid), tone: 'good' };
    case 'awaiting-cover':
      return { text: t('outcome.queenPocketed'), tone: 'good' };
    case 'returned':
      return { text: t('outcome.queenFailed'), tone: 'bad' };
    case 'too-early':
      return { text: t('outcome.queenTooEarly'), tone: 'bad' };
    case null:
      break;
  }
  if (outcome.coins > 0 || outcome.duesPaid > 0) {
    const gain =
      outcome.coins === 0
        ? t('outcome.pocketed')
        : settings.rules === 'standard'
          ? t('outcome.coinsDown', { count: outcome.coins })
          : t('outcome.points', { count: outcome.points });
    return { text: sentences(gain, paid, t('outcome.anotherTurn')), tone: 'good' };
  }
  return { text: t('outcome.noPoints'), tone: 'neutral' };
}

/** The message for a notice, or null when there's nothing to say. */
export function noticeMessage(notice: Notice | null, settings: GameSettings): Message | null {
  if (!notice) return null;
  if (notice.kind === 'break') {
    if (settings.mode === 'practice' || settings.rules !== 'standard') return null;
    const who = speaker(settings, notice.player);
    return { text: t(notice.wonToss ? 'outcome.toss' : 'outcome.breaks', who), tone: 'neutral' };
  }
  if (notice.timedOut) {
    const queen = notice.outcome.queen === 'returned' && t('outcome.timeUpQueen');
    return { text: sentences(t('outcome.timeUp'), queen), tone: 'bad' };
  }
  return outcomeMessage(notice.outcome, settings);
}
