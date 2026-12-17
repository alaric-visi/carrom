import { useMemo } from 'react';
import { COIN_Y, STRIKER_RADIUS, SURFACE_HEIGHT } from '../game/constants';
import { STRIKER_ID } from '../game/layout';
import { predictShot, type Prediction } from '../game/physics/predict';
import { getBody } from '../game/physics/world';
import { shotPower, shotVelocity } from '../game/shot';
import type { Vec2 } from '../game/types';
import { gameStore, useGame } from '../state/gameStore';
import { usePreferences } from '../state/preferences';
import { playsHere } from '../state/settings';
import { Dots } from './Dots';
import { Showable } from './Showable';
import { alongPath } from './path';

const GUIDE_Y = COIN_Y + 0.05;
const AIM_COLOR = '#ff6b35';
const DANGER_COLOR = '#ef4444';
const DOT_SPACING = 0.1;
/** How far ahead the struck coin's direction is drawn. */
const COIN_LINE = 0.9;
const NONE: readonly Vec2[] = [];

/** The basic guide: a short line in the shot's direction, longer for a harder pull. */
function directionLine(pull: Vec2): Vec2[] {
  const striker = getBody(gameStore.getState().world, STRIKER_ID);
  const length = Math.hypot(pull.x, pull.z) || 1;
  const reach = 0.4 + shotPower(pull) * 1.4;
  return alongPath(
    [
      { x: striker.x, z: striker.z },
      { x: striker.x + (pull.x / length) * reach, z: striker.z + (pull.z / length) * reach },
    ],
    DOT_SPACING,
  );
}

function coinLine(contact: NonNullable<Prediction['contact']>): Vec2[] {
  const { coin, direction } = contact;
  return alongPath(
    [coin, { x: coin.x + direction.x * COIN_LINE, z: coin.z + direction.z * COIN_LINE }],
    DOT_SPACING,
  );
}

/**
 * Shows where the shot will go while the striker is drawn back, as much as the
 * aim assist setting allows. Full: the striker's predicted path off the
 * cushions (red if it ends in a pocket), a ghost striker where it first meets
 * a coin, and where that coin goes. Basic: a short line of dots.
 *
 * Its meshes stay mounted, empty, between shots, so their shaders are compiled
 * with the rest of the scene instead of stalling the first aim.
 */
export const AimGuide = () => {
  const pull = useGame((state) => (state.phase.kind === 'aiming' ? state.phase.pull : null));
  const preferred = usePreferences((preferences) => preferences.aimAssist);
  const assist = useGame((state) => {
    // The computer's aim is shown plainly, without giving its whole plan away.
    if (!playsHere(state.settings, state.board.turn)) return 'basic';
    // The lesson always shows the full guide.
    return state.lesson ? 'full' : preferred;
  });

  const prediction = useMemo(() => {
    if (!pull || assist !== 'full') return null;
    // The pieces are still while aiming, so the world needn't trigger re-renders.
    const { world } = gameStore.getState();
    return predictShot(world, shotVelocity(pull, world.tuning.maxShotSpeed));
  }, [pull, assist]);

  const path = useMemo(() => {
    if (prediction) return alongPath(prediction.path, DOT_SPACING);
    return pull && assist === 'basic' ? directionLine(pull) : NONE;
  }, [prediction, pull, assist]);
  const contact = prediction?.contact ?? null;
  const coinPath = useMemo(() => (contact ? coinLine(contact) : NONE), [contact]);

  return (
    <>
      <Dots
        points={path}
        max={120}
        radius={0.03}
        color={prediction?.strikerPocketed ? DANGER_COLOR : AIM_COLOR}
        y={GUIDE_Y}
      />
      <Dots points={coinPath} max={12} radius={0.03} color="#facc15" y={GUIDE_Y} />
      {/* Ghost striker where it first touches a coin */}
      <Showable
        shown={contact !== null}
        position={[contact?.striker.x ?? 0, SURFACE_HEIGHT + 0.03, contact?.striker.z ?? 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[STRIKER_RADIUS - 0.02, STRIKER_RADIUS, 32]} />
        <meshBasicMaterial color="#ffffff" />
      </Showable>
    </>
  );
};
