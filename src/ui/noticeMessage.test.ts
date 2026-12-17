import { describe, expect, it } from 'vitest';
import type { ShotOutcome } from '../game/rules/resolveShot';
import { DEFAULT_SETTINGS, type GameSettings } from '../state/settings';
import { noticeMessage, outcomeMessage } from './noticeMessage';

const outcome = (changes: Partial<ShotOutcome>): ShotOutcome => ({
  shooter: 1,
  fouls: [],
  points: 0,
  coins: 0,
  queen: null,
  penalty: null,
  duesPaid: 0,
  returned: [],
  turnPasses: true,
  winner: null,
  ...changes,
});

const casual = DEFAULT_SETTINGS;
const standard: GameSettings = { ...DEFAULT_SETTINGS, rules: 'standard', target: 25 };
const versusComputer: GameSettings = { ...standard, mode: 'computer' };
const practice: GameSettings = { ...DEFAULT_SETTINGS, mode: 'practice' };

describe('outcomeMessage', () => {
  it.each([
    [{}, 'No points. Turn passes.', 'neutral'],
    [{ points: 1, coins: 1, turnPasses: false }, '+1 point! Another turn!', 'good'],
    [{ points: 2, coins: 2, turnPasses: false }, '+2 points! Another turn!', 'good'],
    [{ queen: 'covered', points: 4 }, 'Queen covered! +3 bonus points!', 'good'],
    [
      { queen: 'awaiting-cover' },
      'Queen pocketed! Cover it with one of your pieces next shot.',
      'good',
    ],
    [
      { queen: 'returned', returned: ['queen'] },
      'Failed to cover the queen! Queen returned to the centre.',
      'bad',
    ],
    [{ fouls: ['striker-pocketed'] }, 'Foul! Striker pocketed.', 'bad'],
    [
      { fouls: ['striker-pocketed'], returned: ['inner-0', 'inner-2', 'queen'], queen: 'returned' },
      'Foul! Striker pocketed. 2 pieces returned to the board. Queen returned!',
      'bad',
    ],
    [
      { fouls: ['opponent-last-coin'], returned: ['inner-1'] },
      "Foul! You can't pocket your opponent's last coin. 1 piece returned to the board.",
      'bad',
    ],
    [
      { fouls: ['last-coin-before-queen'], returned: ['inner-0'] },
      'Foul! Your last coin has to wait until the queen is covered. 1 piece returned to the board.',
      'bad',
    ],
    [{ winner: 2 }, 'Player 2 won the board!', 'good'],
  ] as const)('casual: %o says "%s"', (changes, text, tone) => {
    expect(outcomeMessage(outcome(changes), casual)).toEqual({ text, tone });
  });

  it.each([
    [{ coins: 2, turnPasses: false }, '2 coins down! Another turn!'],
    [
      { coins: 1, duesPaid: 1, turnPasses: false },
      '1 coin down! 1 coin paid back as penalty. Another turn!',
    ],
    [{ duesPaid: 1, turnPasses: false }, 'Pocketed! 1 coin paid back as penalty. Another turn!'],
    [
      { queen: 'too-early', returned: ['queen'] },
      'Queen returned: pocket one of your own coins before the queen.',
    ],
    [
      { fouls: ['striker-pocketed'], penalty: 'owed' },
      'Foul! Striker pocketed. A penalty coin is owed.',
    ],
  ] as const)('standard: %o says "%s"', (changes, text) => {
    expect(outcomeMessage(outcome(changes), standard).text).toBe(text);
  });

  it.each([
    [{}, 'Nothing pocketed. Try again.'],
    [{ coins: 2, points: 2 }, '2 coins down!'],
    [{ fouls: ['striker-pocketed'] }, 'Striker pocketed. No penalty in practice.'],
    [{ winner: 1 }, 'Board cleared!'],
  ] as const)('practice: %o says "%s"', (changes, text) => {
    expect(outcomeMessage(outcome(changes), practice).text).toBe(text);
  });

  it('names the computer in a game against it', () => {
    expect(outcomeMessage(outcome({ winner: 2 }), versusComputer).text).toBe(
      'Computer won the board!',
    );
  });
});

describe('noticeMessage', () => {
  it('announces the toss and the break under standard rules only', () => {
    const toss = { kind: 'break', player: 2, wonToss: true } as const;
    expect(noticeMessage(toss, standard)?.text).toBe(
      'Player 2 won the toss and breaks with white.',
    );
    expect(noticeMessage(toss, versusComputer)?.text).toBe(
      'Computer won the toss and breaks with white.',
    );
    expect(noticeMessage({ kind: 'break', player: 1, wonToss: false }, versusComputer)?.text).toBe(
      'You break with white.',
    );
    expect(noticeMessage(toss, casual)).toBeNull();
    expect(noticeMessage(null, casual)).toBeNull();
  });

  it('says when time ran out', () => {
    const timedOut = {
      kind: 'outcome',
      outcome: outcome({ queen: 'returned' }),
      timedOut: true,
    } as const;
    expect(noticeMessage(timedOut, casual)).toEqual({
      text: "Time's up! Turn passes. Queen returned to the centre.",
      tone: 'bad',
    });
  });

  it('describes a shot', () => {
    const shot = { kind: 'outcome', outcome: outcome({}), timedOut: false } as const;
    expect(noticeMessage(shot, casual)?.text).toBe('No points. Turn passes.');
  });
});
