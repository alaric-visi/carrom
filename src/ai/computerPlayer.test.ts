import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGameStore } from '../state/gameStore';
import type { AiClient } from './aiClient';
import { startComputerPlayer } from './computerPlayer';
import type { AiShot } from './trial';

const SHOT: AiShot = { x: 0.3, direction: { x: 0, z: 1 }, power: 0.5 };

/** Answers every question with SHOT straight away, and counts what it was asked. */
function fakeClient() {
  const asked: number[] = [];
  let cancelled = 0;
  const client: AiClient = {
    choose: (request) => {
      asked.push(request.board.turn);
      return Promise.resolve(SHOT);
    },
    cancel: () => {
      cancelled++;
    },
    dispose: () => undefined,
  };
  return { client, asked, cancels: () => cancelled };
}

/** A game against the computer where it's the computer's turn. */
function computersTurn() {
  const store = createGameStore(() => 0.7);
  store.getState().newGame({ mode: 'computer' });
  store.setState({ board: { ...store.getState().board, turn: 2 }, turnId: 1 });
  return store;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the computer player', () => {
  it('leaves a two-player game alone', async () => {
    const store = createGameStore();
    const { client, asked } = fakeClient();
    const stop = startComputerPlayer(store, client);
    await vi.runAllTimersAsync();
    expect(asked).toEqual([]);
    expect(store.getState().phase.kind).toBe('placing');
    stop();
  });

  it('thinks, slides the striker, draws it back and shoots on its turn', async () => {
    const store = computersTurn();
    const { client, asked } = fakeClient();
    const onShoot = vi.fn();
    const stop = startComputerPlayer(store, client, onShoot);
    expect(asked).toEqual([2]);

    await vi.advanceTimersByTimeAsync(600);
    expect(store.getState().phase.kind).toBe('placing');

    await vi.runAllTimersAsync();
    expect(store.getState().phase.kind).toBe('simulating');
    expect(onShoot).toHaveBeenCalledWith(expect.closeTo(0.5, 5));
    expect(store.getState().lastShot?.before.bodies.at(-1)?.x).toBeCloseTo(SHOT.x);
    stop();
  });

  it('gives up its turn in progress when a new game starts', async () => {
    const store = computersTurn();
    const { client, cancels } = fakeClient();
    const stop = startComputerPlayer(store, client);
    await vi.advanceTimersByTimeAsync(800);
    store.getState().newGame({ mode: 'pass-and-play' });
    await vi.runAllTimersAsync();
    expect(store.getState().phase.kind).toBe('placing');
    expect(cancels()).toBeGreaterThan(0);
    stop();
  });

  it('stops for good when told to', async () => {
    const store = computersTurn();
    const { client } = fakeClient();
    startComputerPlayer(store, client)();
    await vi.runAllTimersAsync();
    expect(store.getState().phase.kind).toBe('placing');
  });
});
