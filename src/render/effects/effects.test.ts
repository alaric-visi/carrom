import { describe, expect, it } from 'vitest';
import { POCKETS } from '../../game/constants';
import { createWorld, getBody } from '../../game/physics/world';
import { COIN_LAYOUT } from '../../game/layout';
import { DROP_SECONDS, createDrops } from './drops';
import { clearEffects, drops, effectsActive, playEffects, shake, sparks } from './index';
import { createShake } from './shake';
import { createSparks, particleAt } from './sparks';

const [pocketX, pocketZ] = POCKETS[3] ?? [0, 0];

describe('drops', () => {
  it('slides a pocketed piece to the pocket centre and lets it fall out of sight', () => {
    const falling = createDrops();
    falling.start('c1', { x: pocketX - 0.1, z: pocketZ }, 10);
    const first = falling.pose('c1', 10);
    const later = falling.pose('c1', 10 + DROP_SECONDS * 0.9);
    expect(first?.fall).toBe(0);
    expect(later?.x).toBeCloseTo(pocketX);
    expect(later?.fall).toBeGreaterThan(0.1);
    expect(later?.scale).toBeLessThan(1);
    expect(falling.pose('c1', 10 + DROP_SECONDS + 0.01)).toBeNull();
  });

  it('bulges only the pouch the piece lands in, after it lands', () => {
    const falling = createDrops();
    falling.start('c1', { x: pocketX, z: pocketZ }, 0);
    expect(falling.bulge(3, 0.1)).toBe(0);
    const landed = DROP_SECONDS * 0.6 + 0.15;
    expect(falling.bulge(3, landed)).toBeGreaterThan(0.5);
    expect(falling.bulge(0, landed)).toBe(0);
    expect(falling.active(landed)).toBe(true);
    expect(falling.active(5)).toBe(false);
  });

  it('knows nothing of pieces that never fell', () => {
    expect(createDrops().pose('c9', 1)).toBeNull();
  });
});

describe('sparks', () => {
  it('bursts more for harder hits, flying outwards and fading', () => {
    const soft = createSparks(64, () => 0.5);
    const hard = createSparks(64, () => 0.5);
    soft.burst(0, 0, 0, 1);
    hard.burst(0, 0, 1, 1);
    expect(hard.live(1).length).toBeGreaterThan(soft.live(1).length);
    const [particle] = hard.live(1);
    if (!particle) throw new Error('Expected a spark');
    const now = particleAt(particle, 1.1);
    expect(Math.hypot(now.x, now.z)).toBeGreaterThan(0);
    expect(now.left).toBeLessThan(1);
    expect(hard.live(5)).toHaveLength(0);
  });

  it('keeps only the newest when full', () => {
    const pool = createSparks(4, () => 0.5);
    for (let i = 0; i < 10; i++) pool.trail(i, 0, 0.2, 1);
    expect(pool.live(1).map((p) => p.x)).toEqual([6, 7, 8, 9]);
  });
});

describe('shake', () => {
  it('dies away, and a weaker kick never interrupts a stronger one', () => {
    const camera = createShake();
    camera.kick(1, 0);
    camera.kick(0.1, 0.01);
    expect(Math.hypot(...camera.offset(0.05))).toBeGreaterThan(0);
    expect(camera.active(0.29)).toBe(true);
    expect(camera.offset(1)).toEqual([0, 0]);
    expect(camera.active(1)).toBe(false);
  });
});

describe('playEffects', () => {
  const world = createWorld(COIN_LAYOUT, { x: 0, z: 1.8 });
  const coin = world.bodies.find((body) => body.kind === 'coin');
  if (!coin) throw new Error('Expected a coin');

  it('drops pocketed pieces, sparks and shakes on hard hits', () => {
    clearEffects();
    playEffects(
      [
        { type: 'pocketed', id: coin.id },
        { type: 'collision', a: coin.id, b: 'striker', speed: 15 },
      ],
      world,
      2,
      { particles: true, reducedMotion: false },
    );
    expect(drops.pose(coin.id, 2)).not.toBeNull();
    expect(sparks.live(2).length).toBeGreaterThan(0);
    expect(shake.active(2)).toBe(true);
    expect(effectsActive(2)).toBe(true);
    expect(effectsActive(10)).toBe(false);
  });

  it('leaves out sparks on low tiers, and everything when motion should be reduced', () => {
    clearEffects();
    const hit = [{ type: 'collision', a: coin.id, b: 'striker', speed: 15 }] as const;
    playEffects(hit, world, 2, { particles: false, reducedMotion: false });
    expect(sparks.live(2)).toHaveLength(0);
    clearEffects();
    playEffects([{ type: 'pocketed', id: coin.id }, ...hit], world, 2, {
      particles: true,
      reducedMotion: true,
    });
    expect(effectsActive(2)).toBe(false);
  });

  it('trails a fast striker', () => {
    clearEffects();
    const striker = getBody(world, 'striker');
    striker.vx = 10;
    playEffects([], world, 3, { particles: true, reducedMotion: false });
    striker.vx = 0;
    expect(sparks.live(3).some((p) => p.kind === 'trail')).toBe(true);
  });
});
