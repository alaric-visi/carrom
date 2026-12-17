import { describe, expect, it } from 'vitest';
import { MAX_PULL } from '../game/constants';
import {
  DECIDE_DISTANCE,
  IDLE,
  PRECISION_GAIN,
  nextGesture,
  type Gesture,
  type GestureCommand,
  type GestureInput,
} from './gesture';

const striker = { x: 0, z: 1.8 };
const down = (x: number, z: number, canPlay = true): GestureInput => ({
  type: 'down',
  point: { x, z },
  striker,
  canPlay,
});
/** Moves arrive 10 ms apart unless given a time: fast enough to aim one-to-one. */
let clock = 0;
const move = (x: number, z: number, time = (clock += 10)): GestureInput => ({
  type: 'move',
  point: { x, z },
  time,
});
const pullOf = (command: GestureCommand | undefined) => {
  if (command?.type !== 'aim') throw new Error('Expected an aim');
  return command.pull;
};

/** Feeds inputs through the machine, returning the final gesture and every command. */
function run(...inputs: GestureInput[]) {
  let gesture: Gesture = IDLE;
  const commands = [];
  for (const input of inputs) {
    const next = nextGesture(gesture, input);
    gesture = next.gesture;
    if (next.command) commands.push(next.command);
  }
  return { gesture, commands };
}

describe('pressing', () => {
  it('takes hold of the striker wherever the press lands', () => {
    expect(run(down(1.5, 0.5))).toEqual({
      gesture: { kind: 'pressed', start: { x: 1.5, z: 0.5 }, striker },
      commands: [{ type: 'grab' }],
    });
  });

  it("ignores presses while it isn't the player's go", () => {
    expect(run(down(0, 1.8, false)).gesture).toBe(IDLE);
  });

  it('ignores a second press during a gesture', () => {
    const { gesture } = run(down(0, 1.8), down(0.1, 1.8));
    expect(gesture).toMatchObject({ kind: 'pressed', start: { x: 0, z: 1.8 } });
  });
});

describe('dragging', () => {
  it('waits until the pointer has clearly moved', () => {
    const { gesture, commands } = run(down(0, 1.8), move(DECIDE_DISTANCE, 1.8));
    expect(gesture.kind).toBe('pressed');
    expect(commands).toEqual([{ type: 'grab' }]);
  });

  it('slides the striker on a sideways drag, following the pointer', () => {
    const { gesture, commands } = run(down(0, 1.8), move(0.3, 1.82), move(0.5, 1.9));
    expect(gesture.kind).toBe('sliding');
    expect(commands.slice(1)).toEqual([
      { type: 'slide', x: 0.3 },
      { type: 'slide', x: 0.5 },
    ]);
  });

  it('aims on a backward drag, by how far the pointer has come from the press', () => {
    const { gesture, commands } = run(down(0, 1.8), move(0.02, 2), move(-0.2, 2.4));
    expect(gesture.kind).toBe('aiming');
    expect(commands).toHaveLength(3);
    expect(pullOf(commands[2]).x).toBeCloseTo(0.2);
    expect(pullOf(commands[2]).z).toBeCloseTo(-0.6);
  });

  it('aims the same way from a press away from the striker', () => {
    const { commands } = run(down(1, 0.5), move(1.02, 0.7), move(0.8, 1.1));
    expect(pullOf(commands.at(-1)).x).toBeCloseTo(0.2);
    expect(pullOf(commands.at(-1)).z).toBeCloseTo(-0.6);
  });

  it('turns the aim slowly while the pointer moves slowly, for fine adjustment', () => {
    // 0.01 units in 100 ms is 0.1 units a second: well under the precision speed.
    const { commands } = run(down(0, 1.8), move(0, 2.4, 0), move(0.01, 2.4, 100));
    expect(pullOf(commands.at(-1)).x).toBeCloseTo(-0.01 * PRECISION_GAIN);
    expect(pullOf(commands.at(-1)).z).toBeCloseTo(-0.6);
  });

  it('never pulls further than the longest shot, so coming back responds at once', () => {
    const { commands } = run(down(0, 0), move(0, 5), move(0, 4));
    expect(pullOf(commands[1]).z).toBeCloseTo(-MAX_PULL);
    expect(pullOf(commands[2]).z).toBeCloseTo(-MAX_PULL + 1);
  });

  it('ignores movement when nothing is held', () => {
    expect(run(move(1, 1))).toEqual({ gesture: IDLE, commands: [] });
  });
});

describe('releasing', () => {
  it('shoots when aiming', () => {
    const { gesture, commands } = run(down(0, 1.8), move(0, 2.2), { type: 'up' });
    expect(gesture).toBe(IDLE);
    expect(commands.at(-1)).toEqual({ type: 'shoot' });
  });

  it('just lets go after a slide', () => {
    const { gesture, commands } = run(down(0, 1.8), move(0.4, 1.8), { type: 'up' });
    expect(gesture).toBe(IDLE);
    expect(commands.at(-1)).toEqual({ type: 'slide', x: 0.4 });
  });

  it('cancels an aim when the browser takes the pointer away', () => {
    const { gesture, commands } = run(down(0, 1.8), move(0, 2.2), { type: 'cancel' });
    expect(gesture).toBe(IDLE);
    expect(commands.at(-1)).toEqual({ type: 'cancel' });
  });

  it('cancels quietly when not aiming', () => {
    expect(run(down(0, 1.8), { type: 'cancel' }).commands).toEqual([{ type: 'grab' }]);
  });
});
