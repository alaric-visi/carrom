import type { PhysicsEvent } from '../game/physics/world';
import { STRIKER_ID } from '../game/layout';

/** Most sounds allowed at once; more are dropped rather than distorting. */
export const MAX_VOICES = 12;
/** Most collision clicks per frame; a break shot makes dozens. The loudest win. */
export const MAX_HITS_PER_FRAME = 3;
/** Impact speed, in units per second, that plays at full volume. */
const FULL_IMPACT_SPEED = 18;
/** Impacts quieter than this fraction of full volume aren't worth playing. */
const QUIETEST_IMPACT = 0.1;
/** Loudness of the hardest strike, so a full-power shot doesn't drown out the pocket sound. */
const STRIKE_VOLUME = 0.75;
/** Each hit is tuned up or down by up to this fraction, so no two sound quite alike. */
const DETUNE = 0.07;

export interface AudioEngine {
  /** Creates or resumes audio. Call from a user gesture: browsers block sound until one. */
  unlock(): void;
  setMuted(muted: boolean): void;
  /** Overall loudness of the effects, from 0 to 1. */
  setVolume(volume: number): void;
  /** The striker being flicked, with power from 0 to 1. */
  strike(power: number): void;
  /** Plays the sounds for one frame's physics events. */
  play(events: readonly PhysicsEvent[]): void;
}

/** What a sound needs to make itself heard. */
interface Voice {
  readonly context: AudioContext;
  readonly output: AudioNode;
  /** A second of white noise, made once, that short bursts are cut from. */
  readonly noise: AudioBuffer;
  /** A random number from 0 to 1, for variation. */
  readonly random: () => number;
}

/** A sound: starts its sources and returns them, the one that ends last at the end. */
type Sound = (voice: Voice, intensity: number) => AudioScheduledSourceNode[];

/** Fades a gain from `volume` to silence over `seconds`, starting `delay` seconds from now. */
function envelope({ context }: Voice, volume: number, seconds: number, delay: number) {
  const start = context.currentTime + delay;
  const gain = context.createGain();
  gain.gain.setValueAtTime(Math.max(volume, 0.0001), start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  return { gain, start, end: start + seconds };
}

/** A decaying sine: one ringing mode of a struck piece. */
function mode(voice: Voice, hz: number, volume: number, seconds: number, delay = 0) {
  const { gain, start, end } = envelope(voice, volume, seconds, delay);
  const oscillator = voice.context.createOscillator();
  oscillator.frequency.setValueAtTime(hz, start);
  oscillator.connect(gain).connect(voice.output);
  oscillator.start(start);
  oscillator.stop(end);
  return oscillator;
}

/** A short filtered burst of noise: the contact itself, before anything rings. */
function burst(
  voice: Voice,
  filter: BiquadFilterType,
  hz: number,
  volume: number,
  seconds: number,
  delay = 0,
) {
  const { gain, start, end } = envelope(voice, volume, seconds, delay);
  const source = voice.context.createBufferSource();
  source.buffer = voice.noise;
  const shape = voice.context.createBiquadFilter();
  shape.type = filter;
  shape.frequency.setValueAtTime(hz, start);
  source.connect(shape).connect(gain).connect(voice.output);
  source.start(start, voice.random() * 0.5);
  source.stop(end);
  return source;
}

/** A random tuning factor near 1. */
const detune = ({ random }: Voice) => 1 + (random() * 2 - 1) * DETUNE;

/**
 * Two hard discs knocking: a bright tick, then a few short inharmonic modes.
 * Harder hits are louder and brighter; the heavier striker rings lower.
 */
const clack =
  (pitch: number): Sound =>
  (voice, intensity) => {
    const f = pitch * detune(voice);
    return [
      burst(voice, 'highpass', 3000, 0.6 * intensity, 0.008),
      mode(voice, f * 5.4, 0.05 * intensity * intensity, 0.018),
      mode(voice, f * 2.76, 0.1 * intensity, 0.035),
      mode(voice, f, 0.2 * intensity, 0.07),
    ];
  };

const coinClack = clack(2200);
const strikerClack = clack(1700);

/** A piece hitting the wooden rail: a dull knock with some body to it. */
const knock: Sound = (voice, intensity) => {
  const f = 150 * detune(voice);
  return [
    burst(voice, 'lowpass', 1400, 0.55 * intensity, 0.025),
    mode(voice, f * 2.7, 0.09 * intensity, 0.045),
    mode(voice, f, 0.35 * intensity, 0.11),
  ];
};

/** A piece dropping into a pocket: a soft thump into the pouch, then a coin or two settling. */
const pocketDrop: Sound = (voice) => {
  const settles = voice.random() < 0.5 ? [0.09] : [0.08, 0.15];
  return [
    burst(voice, 'lowpass', 500, 0.5, 0.07),
    ...settles.flatMap((delay) => [
      burst(voice, 'highpass', 2500, 0.12, 0.006, delay),
      mode(voice, 2600 * detune(voice), 0.03, 0.03, delay),
    ]),
    mode(voice, 90 * detune(voice), 0.3, 0.14),
  ];
};

/** A finger flicking the striker: a snap of skin on resin and a low knock. */
const flick: Sound = (voice, intensity) => [
  burst(voice, 'bandpass', 1600 * detune(voice), 0.6 * intensity, 0.012),
  mode(voice, (220 + 120 * intensity) * detune(voice), 0.25 * intensity, 0.06),
];

const impact = (speed: number) => Math.min(speed / FULL_IMPACT_SPEED, 1);

interface Hit {
  readonly intensity: number;
  readonly sound: Sound;
}

/** The loudest `limit` hits worth hearing, loudest first. */
const loudest = (hits: Hit[], limit: number) =>
  hits
    .filter((hit) => hit.intensity >= QUIETEST_IMPACT)
    .sort((a, b) => b.intensity - a.intensity)
    .slice(0, limit);

function noiseBuffer(context: AudioContext, random: () => number): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = random() * 2 - 1;
  return buffer;
}

/**
 * Sound effects, synthesised with the Web Audio API so there are no files to
 * load. Each hit is a short burst of noise for the contact and a few decaying
 * sine modes for the ring, tuned a little differently every time.
 */
export function createAudioEngine(
  createContext: () => AudioContext = () => new AudioContext(),
  random: () => number = Math.random,
): AudioEngine {
  let voice: Voice | null = null;
  let master: GainNode | null = null;
  let muted = false;
  let volume = 1;
  let voices = 0;
  const level = () => (muted ? 0 : volume);

  const wake = (context: AudioContext) => {
    // Safari also has 'interrupted', after a call or a trip to the home screen.
    if (context.state !== 'running' && context.state !== 'closed') void context.resume();
  };

  const ready = (): Voice => {
    if (!voice || !master) {
      const context = createContext();
      master = context.createGain();
      master.gain.value = level();
      // Many hits at once are squeezed rather than clipped.
      const limiter = context.createDynamicsCompressor();
      master.connect(limiter).connect(context.destination);
      voice = { context, output: master, noise: noiseBuffer(context, random), random };
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') void context.suspend();
          else wake(context);
        });
      }
    }
    wake(voice.context);
    return voice;
  };

  const playSound = (sound: Sound, intensity = 1) => {
    if (muted || voices >= MAX_VOICES) return;
    const last = sound(ready(), intensity).at(-1);
    if (!last) return;
    voices++;
    last.onended = () => {
      voices--;
    };
  };

  return {
    unlock: () => {
      if (!muted) ready();
    },
    setMuted: (value) => {
      muted = value;
      if (master) master.gain.value = level();
    },
    setVolume: (value) => {
      volume = Math.min(Math.max(value, 0), 1);
      if (master) master.gain.value = level();
    },
    strike: (power) => {
      playSound(flick, power * STRIKE_VOLUME);
    },
    play: (events) => {
      const hits: Hit[] = [];
      const bounces: Hit[] = [];
      for (const event of events) {
        if (event.type === 'collision') {
          const striker = event.a === STRIKER_ID || event.b === STRIKER_ID;
          hits.push({ intensity: impact(event.speed), sound: striker ? strikerClack : coinClack });
        } else if (event.type === 'rattle') {
          hits.push({ intensity: impact(event.speed) * 0.7, sound: coinClack });
        } else if (event.type === 'cushion') {
          bounces.push({ intensity: impact(event.speed), sound: knock });
        } else if (event.type === 'pocketed') playSound(pocketDrop);
      }
      for (const hit of [...loudest(hits, MAX_HITS_PER_FRAME), ...loudest(bounces, 1)]) {
        playSound(hit.sound, hit.intensity);
      }
    },
  };
}

/** The game's sound effects. Nothing is created until the first sound or unlock. */
export const audio = createAudioEngine();
