import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { PerspectiveCamera } from 'three';
import type { Player } from '../game/types';
import { useGame } from '../state/gameStore';
import { usePreferences } from '../state/preferences';
import { viewpoint } from '../state/settings';
import { fitFraming, poseFor, type Framing, type Rect } from './cameraFit';
import { shake } from './effects';
import { useReducedMotion } from './effects/motion';

/** How quickly the camera swings round to the next player, per second. */
const TURN_RATE = 3;
/** How quickly it reframes the board when the screen changes shape, per second. */
const REFRAME_RATE = 4;
/** Longest frame the camera advances by, in seconds. */
const MAX_STEP = 1 / 30;
/** Close enough to stop moving. */
const SETTLED = 1e-4;
/** How fast the camera circles the board while the winning shot replays, in radians a second. */
const ORBIT_RATE = 0.45;

const angleFor = (player: Player) => (player === 1 ? 0 : Math.PI);

/** `angle`, moved by whole turns to within half a turn of `target`, so the camera takes the short way round. */
const nearest = (angle: number, target: number) =>
  target + ((((angle - target + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;

const approach = (from: number, to: number, rate: number, step: number) => {
  const next = from + (to - from) * (1 - Math.exp(-rate * step));
  return Math.abs(to - next) < SETTLED * Math.max(1, Math.abs(to)) ? to : next;
};

/**
 * The camera, behind the baseline of the player to shoot (or yours, when only
 * one person is playing), framing the whole board inside `area`: the part of
 * the canvas the HUD leaves free. It swings round when the turn passes and
 * eases to a new framing when the screen changes shape (or snaps, when motion
 * is reduced), and circles the board while a winning shot replays.
 */
export const CameraRig = ({ area }: { area: Rect | null }) => {
  const mode = usePreferences((preferences) => preferences.camera);
  const turn = useGame((state) => viewpoint(state.settings, state.board.turn, mode === 'fixed'));
  const orbiting = useGame((state) => state.phase.kind === 'replaying' && state.phase.celebration);
  const reduced = useReducedMotion();
  const { width, height } = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);

  // Until the HUD has been measured, frame the board in the whole canvas.
  const x = area?.x ?? 0;
  const y = area?.y ?? 0;
  const areaWidth = area?.width ?? width;
  const areaHeight = area?.height ?? height;
  const free = useMemo(
    () => ({ x, y, width: areaWidth, height: areaHeight }),
    [x, y, areaWidth, areaHeight],
  );
  const overhead = mode === 'overhead';
  const fitted = useMemo(
    () => fitFraming({ width, height }, free, overhead),
    [width, height, free, overhead],
  );

  const angle = useRef(angleFor(turn));
  const framing = useRef<Framing | null>(null);
  // The first framing in a measured area is shown at once rather than eased into.
  const measured = useRef(false);

  useEffect(() => {
    invalidate();
  }, [fitted, invalidate]);

  useFrame(({ camera, clock }, delta) => {
    const step = Math.min(delta, MAX_STEP);
    const target = angleFor(turn);
    if (orbiting) angle.current += ORBIT_RATE * step;
    else if (reduced) angle.current = target;
    else angle.current = approach(nearest(angle.current, target), target, TURN_RATE, step);

    const current = framing.current;
    if (!current || reduced || (area && !measured.current)) {
      framing.current = fitted;
      measured.current = area !== null;
    } else {
      framing.current = {
        tilt: approach(current.tilt, fitted.tilt, REFRAME_RATE, step),
        distance: approach(current.distance, fitted.distance, REFRAME_RATE, step),
        shift: approach(current.shift, fitted.shift, REFRAME_RATE, step),
      };
    }
    const settled =
      !orbiting &&
      angle.current === target &&
      framing.current.tilt === fitted.tilt &&
      framing.current.distance === fitted.distance &&
      framing.current.shift === fitted.shift;
    if (!settled) invalidate();

    const pose = poseFor(framing.current, angle.current, free);
    const perspective = camera as PerspectiveCamera;
    perspective.position.set(...pose.position);
    perspective.lookAt(...pose.target);
    // A brief shake on hard hits, across the view so it never zooms.
    const [sideways, up] = shake.offset(clock.elapsedTime);
    perspective.translateX(sideways);
    perspective.translateY(up);
    perspective.fov = pose.fov;
    // Look through the centre of the free area rather than the canvas.
    perspective.setViewOffset(
      width,
      height,
      width / 2 - pose.centre[0],
      height / 2 - pose.centre[1],
      width,
      height,
    );
    perspective.updateProjectionMatrix();
  });

  return null;
};
