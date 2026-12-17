import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { Group } from 'three';
import { PHYSICS_STEP, STRIKER_HEIGHT, STRIKER_RADIUS, SURFACE_HEIGHT } from '../game/constants';
import { STRIKER_ID } from '../game/layout';
import { getBody } from '../game/physics/world';
import { gameStore, useGame } from '../state/gameStore';
import { Lacquer } from './look/materials';
import { turnedGeometry, type TurnedPiece } from './pieceGeometry';
import { piecePose } from './piecePose';
import { Showable } from './Showable';
import { boardThemes, type BoardThemeName } from './themes';

/** An engraved striker: inlaid rings and a centre boss, so it never looks like a coin. */
const STRIKER: TurnedPiece = {
  radius: STRIKER_RADIUS,
  height: STRIKER_HEIGHT,
  marks: [
    [0.158, 0.168],
    [0.104, 0.112],
    [0, 0.034],
  ],
  grooves: [0.18, 0.135, 0.075],
};

/** The striker. A red ring round it says it touches a coin and can't be played from there. */
export const Striker = ({ theme }: { theme: BoardThemeName }) => {
  const group = useRef<Group>(null);
  const blocked = useGame((state) => state.phase.kind === 'placing' && !state.strikerClear);
  const colours = boardThemes[theme].striker;
  const geometry = useMemo(() => turnedGeometry(STRIKER, colours, 48), [colours]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ clock }) => {
    if (!group.current) return;
    const { world } = gameStore.getState();
    const pose = piecePose(
      getBody(world, STRIKER_ID),
      world.accumulator / PHYSICS_STEP,
      0,
      clock.elapsedTime,
    );
    group.current.visible = Boolean(pose);
    if (!pose) return;
    group.current.position.set(pose.x, pose.y, pose.z);
    group.current.scale.setScalar(pose.scale);
  });

  return (
    <group ref={group}>
      <mesh geometry={geometry} position={[0, SURFACE_HEIGHT + STRIKER_HEIGHT / 2, 0]} castShadow>
        <Lacquer vertexColors roughness={0.3} />
      </mesh>
      <Showable
        shown={blocked}
        position={[0, SURFACE_HEIGHT + 0.012, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[STRIKER_RADIUS + 0.02, STRIKER_RADIUS + 0.07, 40]} />
        <meshBasicMaterial color="#ef4444" />
      </Showable>
    </group>
  );
};
