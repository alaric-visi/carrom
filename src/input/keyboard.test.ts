import { describe, expect, it } from 'vitest';
import { MAX_PULL } from '../game/constants';
import {
  FINE_SLIDE_STEP,
  FINE_TURN_STEP,
  POWER_STEP,
  SLIDE_STEP,
  START_AIM,
  TURN_STEP,
  aimFromPull,
  commandFor,
  powered,
  pullFor,
  turned,
} from './keyboard';

describe('commandFor', () => {
  it.each([
    ['ArrowLeft', false, { type: 'slide', by: -SLIDE_STEP }],
    ['ArrowRight', true, { type: 'slide', by: FINE_SLIDE_STEP }],
    ['KeyA', false, { type: 'turn', by: -TURN_STEP }],
    ['KeyD', true, { type: 'turn', by: FINE_TURN_STEP }],
    ['ArrowUp', false, { type: 'power', by: POWER_STEP }],
    ['KeyW', false, { type: 'power', by: POWER_STEP }],
    ['ArrowDown', false, { type: 'power', by: -POWER_STEP }],
    ['KeyS', false, { type: 'power', by: -POWER_STEP }],
    ['Space', false, { type: 'charge' }],
    ['Enter', false, { type: 'shoot' }],
    ['NumpadEnter', false, { type: 'shoot' }],
    ['Escape', false, { type: 'escape' }],
    ['KeyP', false, { type: 'pause' }],
  ])('%s (Shift: %s) → %j', (code, shift, command) => {
    expect(commandFor(code, shift)).toEqual(command);
  });

  it('ignores other keys, so Tab and the rest work as usual', () => {
    expect(commandFor('Tab', false)).toBeNull();
    expect(commandFor('KeyQ', false)).toBeNull();
  });
});

describe('changing a keyboard aim', () => {
  it('turns either way, staying within half a turn', () => {
    expect(turned(START_AIM, TURN_STEP).angle).toBeCloseTo(TURN_STEP);
    expect(turned({ angle: Math.PI - 0.01, power: 0.5 }, 0.02).angle).toBeCloseTo(-Math.PI + 0.01);
  });

  it('keeps the power between nothing and full', () => {
    expect(powered(START_AIM, 0.2).power).toBeCloseTo(0.7);
    expect(powered(START_AIM, 2).power).toBe(1);
    expect(powered(START_AIM, -2).power).toBe(0);
  });
});

describe('pullFor', () => {
  it('points up the board, away from the player, at the chosen power', () => {
    const pull = pullFor({ angle: 0, power: 0.5 }, 1);
    expect(pull.x).toBeCloseTo(0);
    expect(pull.z).toBeCloseTo(-MAX_PULL / 2);
    // Player 2 looks the other way.
    expect(pullFor({ angle: 0, power: 0.5 }, -1).z).toBeCloseTo(MAX_PULL / 2);
  });

  it('turns right (D) to the right as the player sees it, from either side', () => {
    expect(pullFor({ angle: Math.PI / 2, power: 1 }, 1).x).toBeCloseTo(MAX_PULL);
    expect(pullFor({ angle: Math.PI / 2, power: 1 }, -1).x).toBeCloseTo(-MAX_PULL);
  });

  it.each([1, -1] as const)('round-trips through aimFromPull (side %i)', (side) => {
    const aim = { angle: -0.4, power: 0.65 };
    const back = aimFromPull(pullFor(aim, side), side);
    expect(back.angle).toBeCloseTo(aim.angle);
    expect(back.power).toBeCloseTo(aim.power);
  });

  it('starts from the default aim when there is no pull yet', () => {
    expect(aimFromPull({ x: 0, z: 0 }, 1)).toBe(START_AIM);
  });
});
