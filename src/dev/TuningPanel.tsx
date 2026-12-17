import { Leva, useControls } from 'leva';
import { useEffect } from 'react';
import { DEFAULT_TUNING, type Tuning } from '../game/tuning';
import { gameStore } from '../state/gameStore';

/**
 * Sliders for the physics feel, in development builds only (`npm run dev`).
 * Changes apply from the next physics step and carry over to new games.
 */
export default function TuningPanel() {
  const tuning: Tuning = useControls('Physics feel', {
    linearDrag: { value: DEFAULT_TUNING.linearDrag, min: 0, max: 4, step: 0.05 },
    rollingResistance: { value: DEFAULT_TUNING.rollingResistance, min: 0, max: 2, step: 0.05 },
    pieceRestitution: { value: DEFAULT_TUNING.pieceRestitution, min: 0.3, max: 1, step: 0.01 },
    cushionRestitution: { value: DEFAULT_TUNING.cushionRestitution, min: 0.3, max: 1, step: 0.01 },
    strikerMass: { value: DEFAULT_TUNING.strikerMass, min: 1, max: 5, step: 0.1 },
    jawSpeed: { value: DEFAULT_TUNING.jawSpeed, min: 2, max: 20, step: 0.5 },
    maxShotSpeed: { value: DEFAULT_TUNING.maxShotSpeed, min: 8, max: 30, step: 0.5 },
  });
  const key = JSON.stringify(tuning);

  useEffect(() => {
    gameStore.getState().setTuning(JSON.parse(key) as Tuning);
  }, [key]);

  // Starts folded away, so it doesn't cover the game on small screens.
  return <Leva collapsed />;
}
