import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Matrix4, type InstancedMesh, type Mesh, type MeshStandardMaterial } from 'three';
import { COIN_HEIGHT, COIN_RADIUS, PHYSICS_STEP, SURFACE_HEIGHT } from '../game/constants';
import { COIN_LAYOUT, QUEEN_ID } from '../game/layout';
import type { CoinType } from '../game/types';
import { gameStore, useGame } from '../state/gameStore';
import { useReducedMotion } from './effects/motion';
import { Lacquer } from './look/materials';
import { turnedGeometry, type TurnedPiece } from './pieceGeometry';
import { piecePose, poseMatrix } from './piecePose';
import { boardThemes, type BoardThemeName } from './themes';

/** Coins rest on the surface. */
const REST_Y = SURFACE_HEIGHT + COIN_HEIGHT / 2;
const coin = (marks: TurnedPiece['marks'], grooves: number[]): TurnedPiece => ({
  radius: COIN_RADIUS,
  height: COIN_HEIGHT,
  marks,
  grooves,
});
/** White coins carry rings and black coins a dot, so they differ in shape as well as colour. */
const TURNINGS: Record<CoinType, TurnedPiece> = {
  white: coin(
    [
      [0.088, 0.1],
      [0.036, 0.046],
    ],
    [0.124],
  ),
  black: coin([[0, 0.046]], [0.124, 0.078]),
  queen: coin(
    [
      [0.084, 0.098],
      [0, 0.03],
    ],
    [0.124],
  ),
};

const place = new Matrix4();

/** The coins of one colour, in one draw call. */
const CoinSet = ({ type, theme }: { type: 'white' | 'black'; theme: BoardThemeName }) => {
  const mesh = useRef<InstancedMesh>(null);
  const ids = useMemo(
    () => COIN_LAYOUT.filter((spot) => spot.type === type).map((spot) => spot.id),
    [type],
  );
  const colours = boardThemes[theme][type];
  const geometry = useMemo(() => turnedGeometry(TURNINGS[type], colours), [type, colours]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ clock }) => {
    if (!mesh.current) return;
    const { world } = gameStore.getState();
    const alpha = world.accumulator / PHYSICS_STEP;
    ids.forEach((id, i) => {
      const body = world.bodies.find((candidate) => candidate.id === id);
      const pose = body ? piecePose(body, alpha, REST_Y, clock.elapsedTime) : null;
      mesh.current?.setMatrixAt(i, poseMatrix(place, pose));
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, undefined, ids.length]}
      castShadow
      frustumCulled={false}
    >
      <Lacquer vertexColors roughness={0.42} gloss={0.6} />
    </instancedMesh>
  );
};

/** How often the queen's glow is redrawn while it waits to be covered. */
const GLOW_FPS = 20;

/** The queen: glossy, and glowing while it needs covering. */
const Queen = ({ theme }: { theme: BoardThemeName }) => {
  const mesh = useRef<Mesh>(null);
  const material = useRef<MeshStandardMaterial>(null);
  const colours = boardThemes[theme].queen;
  const geometry = useMemo(() => turnedGeometry(TURNINGS.queen, colours), [colours]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const awaiting = useGame((state) => state.board.queen.status === 'awaiting-cover');
  const reducedMotion = useReducedMotion();
  const invalidate = useThree((state) => state.invalidate);

  // A slow pulse needs a steady trickle of frames, but nothing like 60 a second.
  useEffect(() => {
    invalidate();
    if (!awaiting || reducedMotion) return;
    const timer = setInterval(invalidate, 1000 / GLOW_FPS);
    return () => {
      clearInterval(timer);
    };
  }, [awaiting, reducedMotion, invalidate]);

  useFrame(({ clock }) => {
    const { world } = gameStore.getState();
    const body = world.bodies.find((candidate) => candidate.id === QUEEN_ID);
    const pose =
      body && piecePose(body, world.accumulator / PHYSICS_STEP, REST_Y, clock.elapsedTime);
    if (mesh.current) {
      mesh.current.visible = Boolean(pose);
      if (pose) {
        mesh.current.position.set(pose.x, pose.y, pose.z);
        mesh.current.scale.setScalar(pose.scale);
      }
    }
    if (material.current) {
      const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(clock.elapsedTime * 3);
      material.current.emissiveIntensity = awaiting ? 0.25 + 0.35 * pulse : 0;
    }
  });

  return (
    <mesh ref={mesh} geometry={geometry} castShadow>
      <Lacquer ref={material} vertexColors roughness={0.3} emissive={colours.body} />
    </mesh>
  );
};

/** Every coin, moved to match the physics world each frame without re-rendering. */
export const Pieces = ({ theme }: { theme: BoardThemeName }) => (
  <>
    <CoinSet type="white" theme={theme} />
    <CoinSet type="black" theme={theme} />
    <Queen theme={theme} />
  </>
);
