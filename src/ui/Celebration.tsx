import { t } from '../i18n/i18n';
import { gameStore, useGame } from '../state/gameStore';
import { Button } from './Button';

/** While a board's winning shot replays in slow motion: a way to skip straight to the result. */
export const Celebration = () => {
  const celebrating = useGame(
    (state) => state.phase.kind === 'replaying' && state.phase.celebration,
  );
  if (!celebrating) return null;
  return (
    <div className="pointer-events-auto absolute bottom-3 inset-x-0 flex justify-center">
      <Button primary onClick={() => gameStore.getState().skipReplay()}>
        {t('celebration.skip')}
      </Button>
    </div>
  );
};
