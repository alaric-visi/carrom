/** Seconds a striker trail mark lasts. */
const TRAIL_SECONDS = 0.16;

export interface Particle {
  readonly x: number;
  readonly z: number;
  readonly vx: number;
  readonly vz: number;
  readonly born: number;
  readonly life: number;
  readonly size: number;
  readonly kind: 'spark' | 'trail';
}

/** Where a particle is now, and how much of it is left, from 1 (new) to 0 (gone). */
export function particleAt(particle: Particle, time: number) {
  const age = time - particle.born;
  return {
    x: particle.x + particle.vx * age,
    z: particle.z + particle.vz * age,
    left: Math.max(0, 1 - age / particle.life),
  };
}

/** Short-lived sparks on hard hits and marks behind a fast striker. Oldest go first when full. */
export function createSparks(capacity = 64, random: () => number = Math.random) {
  let particles: Particle[] = [];
  const add = (particle: Particle) => {
    particles.push(particle);
    if (particles.length > capacity) particles = particles.slice(-capacity);
  };
  return {
    capacity,
    /** A burst at (x, z), bigger for `strength` nearer 1. */
    burst(x: number, z: number, strength: number, time: number) {
      const count = Math.round(4 + 6 * strength);
      for (let i = 0; i < count; i++) {
        const angle = random() * 2 * Math.PI;
        const speed = (0.3 + 0.6 * random()) * (0.5 + strength);
        add({
          x,
          z,
          vx: Math.cos(angle) * speed,
          vz: Math.sin(angle) * speed,
          born: time,
          life: 0.25 + 0.3 * strength * random(),
          size: 0.05 + 0.04 * random(),
          kind: 'spark',
        });
      }
    },
    /** A fading mark where the striker is now. */
    trail(x: number, z: number, size: number, time: number) {
      add({ x, z, vx: 0, vz: 0, born: time, life: TRAIL_SECONDS, size, kind: 'trail' });
    },
    /** Particles still showing at `time`; the rest are forgotten. */
    live(time: number): readonly Particle[] {
      particles = particles.filter((particle) => time - particle.born < particle.life);
      return particles;
    },
    clear() {
      particles = [];
    },
  };
}

export type Sparks = ReturnType<typeof createSparks>;
