import { describe, expect, it } from 'vitest';
import { createBoardState, type BoardState } from '../game/rules/board';
import { createMatch, recordBoard, type BoardResult } from '../game/rules/match';
import { createGameStore } from '../state/gameStore';
import { DEFAULT_SETTINGS, type GameSettings } from '../state/settings';
import type { GameState } from '../state/types';
import { bannerText, boardSummary, cardText, practiceText, promptText } from './statusText';

const stateWith = (
  changes: Partial<GameState>,
  settings: Partial<GameSettings> = {},
): GameState => {
  const store = createGameStore(() => 0.9);
  store.getState().newGame(settings);
  return { ...store.getState(), ...changes };
};

describe('promptText', () => {
  it('tells the player what to do', () => {
    expect(promptText(stateWith({}))).toBe("Player 1's turn - Drag sideways to place, back to aim");
    expect(promptText(stateWith({}, { mode: 'computer' }))).toBe(
      'Your turn - Drag sideways to place, back to aim',
    );
    expect(promptText(stateWith({ strikerClear: false }))).toBe(
      'Move the striker clear of the coins',
    );
    expect(promptText(stateWith({ phase: { kind: 'aiming', pull: { x: 0, z: 1 } } }))).toBe(
      'Release to shoot!',
    );
    expect(promptText(stateWith({ phase: { kind: 'aiming', pull: { x: 0, z: 0.1 } } }))).toBe(
      'Pull back further, or let go to cancel',
    );
  });

  it("says what's happening otherwise", () => {
    const computersTurn = { board: { ...createBoardState(), turn: 2 as const } };
    expect(promptText(stateWith(computersTurn, { mode: 'computer' }))).toBe(
      'Computer is thinking...',
    );
    expect(
      promptText(
        stateWith(
          { ...computersTurn, phase: { kind: 'aiming', pull: { x: 0, z: 1 } } },
          { mode: 'computer' },
        ),
      ),
    ).toBe('Computer is aiming...');
    expect(promptText(stateWith({ phase: { kind: 'simulating' } }))).toBe(
      'Waiting for pieces to stop...',
    );
    const base = stateWith({});
    expect(
      promptText({
        ...base,
        phase: {
          kind: 'replaying',
          resume: base.world,
          after: { kind: 'placing' },
          celebration: false,
        },
      }),
    ).toBe('Replaying the last shot...');
    const result: BoardResult = { winner: 1, coins: 3, queen: 0, points: 3 };
    expect(promptText(stateWith({ phase: { kind: 'boardOver', result } }))).toBeNull();
  });
});

describe('cardText', () => {
  it('shows casual points, colour and the queen', () => {
    expect(cardText(stateWith({}), 1)).toEqual({
      name: 'Player 1',
      colour: null,
      score: '0 pts',
      details: ['No colour yet'],
      awaitingQueen: false,
    });
    const state = stateWith({}, { mode: 'computer' });
    const board: BoardState = {
      ...state.board,
      player1Color: 'black',
      pocketed: [{ id: 'inner-0', by: 2 }],
      queen: { status: 'covered', by: 2 },
    };
    expect(cardText({ ...state, board }, 2)).toMatchObject({
      name: 'Computer',
      colour: 'white',
      score: '4 pts',
      details: ['White', 'Has the queen'],
    });
    const awaiting = { ...board, queen: { status: 'awaiting-cover', by: 1 } as const };
    expect(cardText({ ...state, board: awaiting }, 1)).toMatchObject({
      name: 'You',
      score: '0 pts',
      details: ['Black', 'Cover the queen!'],
      awaitingQueen: true,
    });
  });

  it('shows coins left, match points and dues under standard rules', () => {
    const state = stateWith({}, { rules: 'standard', target: 25 });
    const board: BoardState = {
      ...state.board,
      player1Color: 'white',
      pocketed: [{ id: 'inner-0', by: 1 }],
      dues: { 1: 0, 2: 1 },
    };
    expect(cardText({ ...state, board }, 1)).toMatchObject({
      score: '8 left',
      details: ['0/25 pts'],
    });
    expect(cardText({ ...state, board }, 2)).toMatchObject({
      score: '9 left',
      details: ['0/25 pts', 'owes 1'],
    });
  });

  it('counts pocketed coins and shots in practice', () => {
    const state = stateWith({ shots: 4 }, { mode: 'practice' });
    const board: BoardState = {
      ...state.board,
      pocketed: [{ id: 'inner-0', by: 1 }],
      queen: { status: 'covered', by: 1 },
    };
    expect(practiceText({ ...state, board })).toBe('Pocketed: 2 · Shots: 4');
  });
});

describe('boardSummary', () => {
  const result: BoardResult = { winner: 2, coins: 4, queen: 3, points: 7 };

  it('sums up a standard board in a match', () => {
    const settings: GameSettings = { ...DEFAULT_SETTINGS, rules: 'standard', target: 25 };
    const match = recordBoard(createMatch({ rules: 'standard', target: 25 }), result);
    expect(boardSummary(result, createBoardState('standard'), match, settings, 0)).toEqual({
      title: 'Player 2 won the board!',
      lines: [
        '4 coins left on the board + 3 for the queen: 7 points',
        'Match: 0 - 7 (first to 25)',
      ],
      matchOver: false,
    });
  });

  it('names the match winner', () => {
    const settings: GameSettings = {
      ...DEFAULT_SETTINGS,
      mode: 'computer',
      rules: 'standard',
      target: 25,
    };
    const match = recordBoard(createMatch({ rules: 'standard', target: 25 }), {
      ...result,
      points: 25,
    });
    const summary = boardSummary(result, createBoardState('standard'), match, settings, 0);
    expect(summary.title).toBe('The computer won the match');
    expect(summary.matchOver).toBe(true);
  });

  it('gives the final score of a casual board', () => {
    const settings: GameSettings = { ...DEFAULT_SETTINGS, mode: 'computer' };
    const match = recordBoard(createMatch({ rules: 'casual', target: null }), {
      ...result,
      winner: 1,
    });
    const summary = boardSummary({ ...result, winner: 1 }, createBoardState(), match, settings, 0);
    expect(summary).toEqual({
      title: 'You won the board!',
      lines: ['Final score: 0 - 0'],
      matchOver: true,
    });
  });

  it('counts the shots in practice', () => {
    const settings: GameSettings = { ...DEFAULT_SETTINGS, mode: 'practice' };
    const match = recordBoard(createMatch({ rules: 'casual', target: null }), result);
    expect(boardSummary(result, createBoardState(), match, settings, 23).lines).toEqual([
      'Took 23 shots.',
    ]);
  });
});

describe('bannerText', () => {
  it('names who breaks a new board, and whose turn it is after that', () => {
    const store = createGameStore(() => 0.7);
    expect(bannerText(store.getState(), true)).toBe('Player 1 breaks');
    store.setState({ board: { ...store.getState().board, turn: 2 } });
    expect(bannerText(store.getState(), false)).toBe("Player 2's turn");
    store.getState().newGame({ mode: 'computer' });
    expect(bannerText(store.getState(), true)).toBe('You break');
  });

  it('shows nothing in practice, in the lesson, or once the board is over', () => {
    const store = createGameStore(() => 0.7);
    store.getState().newGame({ mode: 'practice' });
    expect(bannerText(store.getState(), true)).toBeNull();
    store.getState().startLesson();
    expect(bannerText(store.getState(), true)).toBeNull();
  });
});
