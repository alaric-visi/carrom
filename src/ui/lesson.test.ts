import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_PULL } from '../game/constants';
import { createGameStore } from '../state/gameStore';
import { LESSON } from '../state/setup';
import { lessonText, nextStep } from './lesson';

let store: ReturnType<typeof createGameStore>;
beforeEach(() => {
  store = createGameStore(() => 0.7);
  store.getState().startLesson();
});

const step = (from: Parameters<typeof nextStep>[0]) => nextStep(from, store.getState());

describe('the lesson steps', () => {
  it('waits for the striker to reach the end of the baseline', () => {
    expect(step('slide')).toBe('slide');
    store.getState().slideStriker(LESSON.strikerX + 0.2);
    expect(step('slide')).toBe('aim');
  });

  it('moves on when the player aims, then when the power is enough', () => {
    store.getState().slideStriker(LESSON.strikerX);
    expect(step('aim')).toBe('aim');
    store.getState().aim({ x: 0, z: -MAX_PULL * 0.2 });
    expect(step('aim')).toBe('power');
    expect(step('power')).toBe('power');
    store.getState().aim({ x: 0, z: -MAX_PULL * 0.6 });
    expect(step('power')).toBe('shoot');
  });

  it('watches the shot, then asks for another until a coin drops', () => {
    store.getState().slideStriker(LESSON.strikerX);
    store.getState().aim({ x: 0.3, z: -MAX_PULL * 0.3 });
    store.getState().shoot();
    expect(step('shoot')).toBe('pot');
    expect(lessonText('pot', store.getState())).toBe('lesson.watch');
    for (let frame = 0; frame < 5000 && store.getState().phase.kind === 'simulating'; frame++) {
      store.getState().simulate(1 / 60);
    }
    expect(step('pot')).toBe('pot');
    expect(lessonText('pot', store.getState())).toBe('lesson.retry');

    store.setState({
      board: { ...store.getState().board, pocketed: [{ id: LESSON.coin, by: 1 }] },
    });
    expect(step('pot')).toBe('done');
    expect(step('done')).toBe('done');
  });

  it('has words for every step', () => {
    const steps = ['slide', 'aim', 'power', 'shoot', 'done'] as const;
    expect(steps.map((name) => lessonText(name, store.getState()))).toEqual([
      'lesson.slide',
      'lesson.aim',
      'lesson.power',
      'lesson.shoot',
      'lesson.done',
    ]);
  });
});
