import { shotPower } from '../game/shot';
import { t } from '../i18n/i18n';
import { gameStore, useGame } from '../state/gameStore';
import { playsHere } from '../state/settings';
import { Button } from './Button';
import { ShotClock } from './ShotClock';
import { StrikerSlider } from './StrikerSlider';
import { promptText } from './statusText';

const Prompt = () => {
  const text = useGame(promptText);
  const busy = useGame(
    (state) =>
      state.phase.kind === 'simulating' ||
      state.phase.kind === 'replaying' ||
      !playsHere(state.settings, state.board.turn),
  );
  const blocked = useGame((state) => state.phase.kind === 'placing' && !state.strikerClear);
  if (!text) return null;
  if (blocked) {
    return (
      <p className="font-bold text-red-800 dark:text-red-300">
        <span aria-hidden>✕ </span>
        {text}
      </p>
    );
  }
  return <p className={busy ? 'motion-safe:animate-pulse opacity-80' : 'font-bold'}>{text}</p>;
};

/** Shot power as a number while aiming; the ring round the striker shows it on the board. */
const Power = () => {
  const power = useGame((state) =>
    state.phase.kind === 'aiming' ? Math.round(shotPower(state.phase.pull) * 100) : null,
  );
  if (power === null) return null;
  return (
    <p
      role="meter"
      aria-label={t('status.powerLabel')}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={power}
      className="tabular-nums"
    >
      {t('status.power', { percent: power })}
    </p>
  );
};

/** The prompt, power, shot clock, queen reminder, replay and striker slider, under or beside the board. */
export const StatusBar = () => {
  const between = useGame(
    (state) => state.phase.kind !== 'simulating' && state.phase.kind !== 'replaying',
  );
  const awaitingCover = useGame((state) => state.board.queen.status === 'awaiting-cover');
  const canReplay = useGame(
    (state) =>
      state.phase.kind === 'placing' &&
      state.lastShot !== null &&
      !state.lesson &&
      state.settings.mode !== 'online' &&
      playsHere(state.settings, state.board.turn),
  );

  return (
    <footer className="hud-status flex flex-col items-center justify-center gap-2 px-3 py-2 text-center text-primary dark:text-on-primary font-label-mono uppercase tracking-wider text-sm">
      <div className="flex flex-wrap wide:flex-col justify-center items-center gap-x-4 gap-y-2">
        <ShotClock />
        <Prompt />
        <Power />
        {awaitingCover && between && (
          <p className="px-3 py-1 border-2 border-amber-700 text-amber-900 bg-amber-50 dark:border-amber-300 dark:text-amber-200 dark:bg-black">
            <span aria-hidden>♛ </span>
            {t('status.queen')}
          </p>
        )}
        {canReplay && (
          <Button onClick={() => gameStore.getState().replay()}>{t('status.replay')}</Button>
        )}
      </div>
      <StrikerSlider />
      <p className="key-hint normal-case opacity-80">{t('status.keyHint')}</p>
    </footer>
  );
};
