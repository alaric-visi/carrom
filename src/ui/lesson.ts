import { STRIKER_ID } from '../game/layout';
import { getBody } from '../game/physics/world';
import { shotPower } from '../game/shot';
import type { MessageKey } from '../i18n/i18n';
import { LESSON } from '../state/setup';
import type { GameState } from '../state/types';

/** The lesson's steps, in order. `pot` waits for a coin to drop, taking as many shots as needed. */
export const LESSON_STEPS = ['slide', 'aim', 'power', 'shoot', 'pot', 'done'] as const;
export type LessonStep = (typeof LESSON_STEPS)[number];

/** Close enough to the left end of the baseline for the lesson's shot. */
const NEAR_END = 0.3;
/** A pull this strong counts as having found the power. */
const ENOUGH_POWER = 0.4;

/**
 * The step after this one, if the game shows it has been done; otherwise the
 * same step. Steps only go forward.
 */
export function nextStep(step: LessonStep, state: GameState): LessonStep {
  const { phase } = state;
  switch (step) {
    case 'slide':
      return getBody(state.world, STRIKER_ID).x <= LESSON.strikerX + NEAR_END ? 'aim' : step;
    case 'aim':
      return phase.kind === 'aiming' ? 'power' : step;
    case 'power':
      return phase.kind === 'aiming' && shotPower(phase.pull) >= ENOUGH_POWER ? 'shoot' : step;
    case 'shoot':
      return phase.kind === 'simulating' ? 'pot' : step;
    case 'pot':
      return state.board.pocketed.length > 0 ? 'done' : step;
    case 'done':
      return step;
  }
}

/** What the coach says at this step. */
export function lessonText(step: LessonStep, state: GameState): MessageKey {
  switch (step) {
    case 'slide':
      return 'lesson.slide';
    case 'aim':
      return 'lesson.aim';
    case 'power':
      return 'lesson.power';
    case 'shoot':
      return 'lesson.shoot';
    case 'pot':
      return state.phase.kind === 'simulating' ? 'lesson.watch' : 'lesson.retry';
    case 'done':
      return 'lesson.done';
  }
}
