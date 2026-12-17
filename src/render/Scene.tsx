import { Canvas } from '@react-three/fiber';
import { ACESFilmicToneMapping } from 'three';
import { useState } from 'react';
import { BOARD_SIZE, COIN_Y } from '../game/constants';
import { useShotInput } from '../input/useShotInput';
import { useGame } from '../state/gameStore';
import { usePreferences } from '../state/preferences';
import { AimGuide } from './AimGuide';
import { Board } from './board/Board';
import { ContactShadows } from './ContactShadows';
import { CameraRig } from './CameraRig';
import { ContextLost } from './ContextLost';
import { FrameScheduler, QualityGovernor } from './FrameScheduler';
import { Lighting } from './Lighting';
import { QualityContext } from './look/quality';
import { Reflections } from './look/Reflections';
import { PhysicsDriver } from './PhysicsDriver';
import { Pieces } from './Pieces';
import { TIERS, startingTier, tierFromSearch, type QualityTier } from './quality';
import { Sparks } from './Sparks';
import { Striker } from './Striker';
import { Table } from './Table';
import { FOV, type Rect } from './cameraFit';
import { boardThemes } from './themes';
import { PowerRing } from './PowerRing';

/**
 * A plane over the board that receives all pointer input. It's never drawn:
 * pointer events find it by raycasting, which ignores visibility.
 */
const InputPlane = () => {
  const handlers = useShotInput();
  return (
    <mesh position={[0, COIN_Y, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={false} {...handlers}>
      <planeGeometry args={[BOARD_SIZE * 2, BOARD_SIZE * 2]} />
    </mesh>
  );
};

interface SceneProps {
  /** The part of the canvas, in CSS pixels, that the HUD leaves free for the board. */
  area: Rect | null;
  /** A bright daytime room (light UI) rather than a lamp-lit evening (dark UI). */
  daylight: boolean;
}

/** A tier fixed with `?quality=` on the URL, for testing; the governor leaves it alone. */
const FIXED_TIER = tierFromSearch(location.search);

export default function Scene({ area, daylight }: SceneProps) {
  // A new game snaps the camera back to player 1 instead of swinging round.
  const gameId = useGame((state) => state.gameId);
  const theme = usePreferences((preferences) => preferences.boardTheme);
  const choice = usePreferences((preferences) => preferences.quality);
  // A tier on the URL wins, then one chosen in Settings; otherwise the governor picks.
  const fixed = FIXED_TIER ?? (choice === 'auto' ? null : choice);
  const [autoTier, setAutoTier] = useState<QualityTier>(() =>
    startingTier(navigator.hardwareConcurrency),
  );
  const tier = fixed ?? autoTier;
  const [contextLost, setContextLost] = useState(false);
  // Counts restored contexts: the reflections live on the GPU and must be made again.
  const [restored, setRestored] = useState(0);
  const quality = TIERS[tier];

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        position: 'absolute',
        top: 0,
        left: 0,
        // Stops mobile browsers treating a drag on the board as a scroll or zoom.
        touchAction: 'none',
      }}
    >
      <Canvas
        shadows="percentage"
        frameloop="demand"
        camera={{ fov: FOV, near: 0.1, far: 1000 }}
        dpr={quality.dpr}
        gl={{ toneMapping: ACESFilmicToneMapping, toneMappingExposure: daylight ? 1 : 0.92 }}
        onCreated={({ gl, invalidate }) => {
          // Three.js restores its own state when the context comes back; this shows a notice meanwhile.
          gl.domElement.addEventListener('webglcontextlost', () => {
            setContextLost(true);
          });
          gl.domElement.addEventListener('webglcontextrestored', () => {
            setContextLost(false);
            setRestored((count) => count + 1);
            invalidate();
          });
        }}
      >
        <QualityContext value={quality}>
          <CameraRig key={`camera-${String(gameId)}`} area={area} />
          <Lighting shadowMap={quality.shadowMap} daylight={daylight} />
          <Reflections key={`reflections-${String(restored)}`} daylight={daylight} />
          <Table wood={boardThemes[theme].table} daylight={daylight} />
          <Board themeName={theme} />
          <InputPlane />
          <ContactShadows />
          <Pieces theme={theme} />
          <Striker theme={theme} />
          {quality.particles && <Sparks />}
          <AimGuide />
          <PowerRing />
          <PhysicsDriver />
          <FrameScheduler />
          {!fixed && <QualityGovernor tier={tier} onChange={setAutoTier} />}
        </QualityContext>
      </Canvas>
      {contextLost && <ContextLost />}
    </div>
  );
}
