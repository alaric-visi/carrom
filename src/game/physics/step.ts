import { PHYSICS_STEP, WALL } from '../constants';
import { pocketUnder } from '../pockets';
import { enterPocket } from './jaws';
import type { Body, PhysicsEvent, World } from './world';

/** Longest frame the world catches up on at once, so a backgrounded tab resumes calmly. */
const MAX_FRAME = 0.1;

/**
 * Moves the world forward by one rendered frame of `seconds`, in fixed steps.
 * The same shot always plays out identically, whatever the frame rate.
 */
export function advance(world: World, seconds: number): PhysicsEvent[] {
  const events: PhysicsEvent[] = [];
  world.accumulator += Math.min(Math.max(seconds, 0), MAX_FRAME);
  while (world.accumulator >= PHYSICS_STEP) {
    world.accumulator -= PHYSICS_STEP;
    if (world.moving) step(world, events);
  }
  return events;
}

/** One fixed step: move, collide, drop into pockets, bounce, slow down. */
export function step(world: World, events: PhysicsEvent[]): void {
  const { tuning } = world;
  const bodies = world.bodies.filter((body) => !body.pocketed);
  const dragFactor = Math.exp(-tuning.linearDrag * PHYSICS_STEP);
  const resistance = tuning.rollingResistance * PHYSICS_STEP;

  for (const body of bodies) {
    body.prevX = body.x;
    body.prevZ = body.z;
    body.x += body.vx * PHYSICS_STEP;
    body.z += body.vz * PHYSICS_STEP;
  }

  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i] as Body;
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j] as Body;
      // Two pieces at rest can't hit each other. Skipping them makes the AI's
      // many trial shots several times faster.
      if (isAtRest(a) && isAtRest(b)) continue;
      collide(a, b, tuning.pieceRestitution, events);
    }
  }

  let anyMoving = false;
  for (const body of bodies) {
    // Pockets first: over a pocket's mouth there is no cushion to bounce off.
    const pocket = pocketUnder(body.x, body.z);
    if (pocket) {
      const speed = Math.hypot(body.vx, body.vz);
      const entry = enterPocket(body, pocket, tuning.jawSpeed);
      if (entry === 'drops') {
        body.pocketed = true;
        body.vx = body.vz = 0;
        events.push({ type: 'pocketed', id: body.id });
        continue;
      }
      if (entry === 'rattles') events.push({ type: 'rattle', id: body.id, speed });
    }
    bounceOffCushions(body, tuning.cushionRestitution, events);
    slowDown(body, dragFactor, resistance);
    if (!isAtRest(body)) anyMoving = true;
  }

  if (!anyMoving) {
    world.moving = false;
    for (const body of world.bodies) {
      body.prevX = body.x;
      body.prevZ = body.z;
    }
    events.push({ type: 'settled' });
  }
}

const isAtRest = (body: Body) => body.vx === 0 && body.vz === 0;

function collide(a: Body, b: Body, restitution: number, events: PhysicsEvent[]): void {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const reach = a.radius + b.radius;
  const distanceSquared = dx * dx + dz * dz;
  if (distanceSquared >= reach * reach || distanceSquared === 0) return;

  const distance = Math.sqrt(distanceSquared);
  const nx = dx / distance;
  const nz = dz / distance;
  const inverseA = 1 / a.mass;
  const inverseB = 1 / b.mass;
  const inverseTotal = inverseA + inverseB;

  // Separate the pieces, moving the lighter one further.
  const overlap = reach - distance;
  a.x -= nx * overlap * (inverseA / inverseTotal);
  a.z -= nz * overlap * (inverseA / inverseTotal);
  b.x += nx * overlap * (inverseB / inverseTotal);
  b.z += nz * overlap * (inverseB / inverseTotal);

  const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (closing <= 0) return;

  const impulse = ((1 + restitution) * closing) / inverseTotal;
  a.vx -= impulse * inverseA * nx;
  a.vz -= impulse * inverseA * nz;
  b.vx += impulse * inverseB * nx;
  b.vz += impulse * inverseB * nz;
  events.push({ type: 'collision', a: a.id, b: b.id, speed: closing });
}

function bounceOffCushions(body: Body, restitution: number, events: PhysicsEvent[]): void {
  const limit = WALL - body.radius;
  let speed = 0;
  if (body.x < -limit || body.x > limit) {
    body.x = Math.sign(body.x) * limit;
    if (Math.sign(body.vx) === Math.sign(body.x)) {
      speed = Math.abs(body.vx);
      body.vx = -body.vx * restitution;
    }
  }
  if (body.z < -limit || body.z > limit) {
    body.z = Math.sign(body.z) * limit;
    if (Math.sign(body.vz) === Math.sign(body.z)) {
      speed = Math.max(speed, Math.abs(body.vz));
      body.vz = -body.vz * restitution;
    }
  }
  if (speed > 0) events.push({ type: 'cushion', id: body.id, speed });
}

/** Drag proportional to speed, plus a constant resistance that brings pieces fully to rest. */
function slowDown(body: Body, dragFactor: number, resistance: number): void {
  const speed = Math.sqrt(body.vx * body.vx + body.vz * body.vz);
  if (speed === 0) return;
  const slower = speed * dragFactor - resistance;
  if (slower <= 0) {
    body.vx = body.vz = 0;
    return;
  }
  body.vx *= slower / speed;
  body.vz *= slower / speed;
}
