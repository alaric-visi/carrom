import { describe, expect, it, vi } from 'vitest';
import { STRIKER_ID } from '../game/layout';
import { MAX_HITS_PER_FRAME, MAX_VOICES, createAudioEngine } from './audioEngine';

/** Just enough of the Web Audio API to see which sounds start, and at what pitch. */
function fakeContext(state: AudioContextState = 'running') {
  const param = () => ({
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    value: 1,
  });
  const node = () => ({ connect: vi.fn((next: unknown) => next) });
  /** One entry per sound: the source whose end frees its voice. */
  const sounds: { end: () => void }[] = [];
  const pitches: number[] = [];
  /** Every gain made; the first is the engine's master volume. */
  const gains: { gain: { value: number } }[] = [];
  const source = () => {
    const created = {
      ...node(),
      start: vi.fn(),
      stop: vi.fn(),
      buffer: null as unknown,
      frequency: {
        ...param(),
        setValueAtTime: vi.fn((hz: number) => pitches.push(hz)),
      },
    };
    Object.defineProperty(created, 'onended', {
      set(handler: () => void) {
        sounds.push({ end: handler });
      },
    });
    return created;
  };
  const context = {
    state,
    currentTime: 0,
    sampleRate: 100,
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    suspend: vi.fn(() => Promise.resolve()),
    createGain: () => {
      const gain = { ...node(), gain: param() };
      gains.push(gain);
      return gain;
    },
    createBiquadFilter: () => ({ ...node(), type: '', frequency: param() }),
    createDynamicsCompressor: node,
    createBuffer: (_channels: number, length: number) => {
      const samples = new Float32Array(length);
      return { getChannelData: () => samples };
    },
    createBufferSource: source,
    createOscillator: source,
  };
  return { context, sounds, pitches, gains, create: () => context as unknown as AudioContext };
}

const hit = (speed: number, a = 'w1', b = 'b1') => ({ type: 'collision', a, b, speed }) as const;
const bounce = { type: 'cushion', id: 'w1', speed: 9 } as const;

describe('createAudioEngine', () => {
  it('creates no audio until a sound is needed', () => {
    const create = vi.fn();
    createAudioEngine(create);
    expect(create).not.toHaveBeenCalled();
  });

  it.each(['suspended', 'interrupted'] as AudioContextState[])(
    'resumes %s audio when unlocked',
    (state) => {
      const fake = fakeContext(state);
      createAudioEngine(fake.create).unlock();
      expect(fake.context.resume).toHaveBeenCalled();
    },
  );

  it('plays nothing while muted', () => {
    const fake = fakeContext();
    const engine = createAudioEngine(fake.create);
    engine.setMuted(true);
    engine.strike(1);
    engine.play([hit(10), { type: 'pocketed', id: 'queen' }]);
    expect(fake.sounds).toHaveLength(0);
  });

  it('sets the volume, kept between silent and full, and silent while muted', () => {
    const fake = fakeContext();
    const engine = createAudioEngine(fake.create);
    engine.setVolume(0.4);
    engine.unlock();
    const master = () => fake.gains[0]?.gain.value;
    expect(master()).toBe(0.4);
    engine.setVolume(3);
    expect(master()).toBe(1);
    engine.setMuted(true);
    expect(master()).toBe(0);
    engine.setVolume(-1);
    engine.setMuted(false);
    expect(master()).toBe(0);
  });

  it('plays only the loudest few collisions in a frame, and skips faint ones', () => {
    const fake = fakeContext();
    createAudioEngine(fake.create).play([hit(0.5), ...Array.from({ length: 10 }, () => hit(12))]);
    expect(fake.sounds).toHaveLength(MAX_HITS_PER_FRAME);
  });

  it('plays a collision, a cushion, a pocket drop and a strike as one sound each', () => {
    const fake = fakeContext();
    const engine = createAudioEngine(fake.create);
    engine.play([hit(10), bounce, { type: 'pocketed', id: 'queen' }]);
    engine.strike(0.5);
    expect(fake.sounds).toHaveLength(4);
  });

  it('stops adding sounds at the voice limit, and frees voices as sounds end', () => {
    const fake = fakeContext();
    const engine = createAudioEngine(fake.create);
    for (let i = 0; i < MAX_VOICES + 5; i++) engine.play([bounce]);
    expect(fake.sounds).toHaveLength(MAX_VOICES);

    fake.sounds[0]?.end();
    engine.play([bounce]);
    expect(fake.sounds).toHaveLength(MAX_VOICES + 1);
  });

  it('tunes each hit a little differently', () => {
    const fake = fakeContext();
    let next = 0;
    const engine = createAudioEngine(fake.create, () => (next = (next + 0.37) % 1));
    engine.play([hit(10)]);
    const first = [...fake.pitches];
    fake.pitches.length = 0;
    engine.play([hit(10)]);
    expect(fake.pitches).not.toEqual(first);
  });

  it('rings lower when the heavier striker is in the collision', () => {
    const pitchOf = (a: string) => {
      const fake = fakeContext();
      createAudioEngine(fake.create, () => 0.5).play([hit(10, a)]);
      return Math.min(...fake.pitches.filter((hz) => hz > 1000));
    };
    expect(pitchOf(STRIKER_ID)).toBeLessThan(pitchOf('w1'));
  });
});
