import { STRIKER_MAX_X } from '../game/constants';
import { STRIKER_ID } from '../game/layout';
import { getBody } from '../game/physics/world';
import { gameStore, useGame } from '../state/gameStore';
import { t } from '../i18n/i18n';
import { usePreferences } from '../state/preferences';
import { playsHere, viewpoint } from '../state/settings';

/**
 * Slides the striker along the baseline: within thumb reach under the board,
 * and by keyboard too. Kept in place, hidden, when it can't be used, so the
 * HUD doesn't jump about between turns.
 */
export const StrikerSlider = () => {
  const placing = useGame(
    (state) =>
      state.phase.kind === 'placing' &&
      !state.paused &&
      playsHere(state.settings, state.board.turn),
  );
  const x = useGame((state) => getBody(state.world, STRIKER_ID).x);
  // From player 2's side of the board, left and right are the other way round.
  const fixed = usePreferences((preferences) => preferences.camera === 'fixed');
  const side = useGame((state) =>
    viewpoint(state.settings, state.board.turn, fixed) === 1 ? 1 : -1,
  );

  return (
    <input
      type="range"
      aria-label={t('status.striker')}
      className={`striker-slider w-full max-w-xs ${placing ? '' : 'invisible'}`}
      disabled={!placing}
      min={-STRIKER_MAX_X}
      max={STRIKER_MAX_X}
      step={0.02}
      value={side * x}
      onChange={(event) => {
        gameStore.getState().slideStriker(side * Number(event.target.value));
      }}
    />
  );
};
