import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n/i18n';
import { announce } from '../state/announcer';
import { gameStore, useGame } from '../state/gameStore';
import { useOnline } from '../state/online';
import { isComputer, playsHere } from '../state/settings';

/** Seconds left at which the clock turns red. */
const WARNING = 5;
const TICK_MS = 200;

const Face = ({ shown }: { shown: number }) => (
  <p
    role="timer"
    aria-label={t('status.shotClock')}
    className={`px-3 py-1 border tabular-nums ${
      shown <= WARNING
        ? 'border-red-700 text-red-800 font-bold dark:border-red-400 dark:text-red-300 motion-safe:animate-pulse'
        : 'border-primary/60 dark:border-on-primary/60'
    }`}
  >
    {t('status.seconds', { seconds: shown })}
  </p>
);

/** A timer role isn't read out by itself: warn once, as the clock turns red. */
function useWarning(shown: number, warn: boolean): void {
  const last = useRef(shown);
  useEffect(() => {
    if (warn && shown === WARNING && last.current > WARNING) {
      announce(t('status.secondsLeft', { seconds: shown }));
    }
    last.current = shown;
  }, [shown, warn]);
}

/**
 * Counts down one shot's time while the player is placing or aiming, and ends
 * the turn when it runs out. Mount it afresh (with a key) for every shot.
 */
const Countdown = ({ seconds }: { seconds: number }) => {
  const running = useGame(
    (state) =>
      (state.phase.kind === 'placing' || state.phase.kind === 'aiming') &&
      !state.paused &&
      !isComputer(state.settings, state.board.turn),
  );
  const remaining = useRef(seconds * 1000);
  const [shown, setShown] = useState(seconds);
  useWarning(shown, true);

  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      remaining.current -= now - last;
      last = now;
      setShown(Math.max(0, Math.ceil(remaining.current / 1000)));
      if (remaining.current <= 0) {
        clearInterval(timer);
        gameStore.getState().timeOut();
      }
    }, TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, [running]);

  return <Face shown={shown} />;
};

/**
 * Online, the server keeps the time: this shows how long is left of the
 * deadline it sent, for either player's turn, and the server ends the turn.
 */
const OnlineCountdown = ({ seconds }: { seconds: number }) => {
  const turn = useGame((state) =>
    state.phase.kind === 'placing' || state.phase.kind === 'aiming' ? state.turnId : null,
  );
  const mine = useGame((state) => playsHere(state.settings, state.board.turn));
  const endsAt = useOnline((state) =>
    state.clock && state.clock.turn === turn ? state.clock.endsAt : null,
  );
  const left = () =>
    endsAt === null
      ? seconds
      : Math.min(seconds, Math.max(0, Math.ceil((endsAt - performance.now()) / 1000)));
  const [shown, setShown] = useState(left);
  useWarning(shown, mine);

  useEffect(() => {
    if (endsAt === null) return;
    const tick = () => {
      setShown(Math.min(seconds, Math.max(0, Math.ceil((endsAt - performance.now()) / 1000))));
    };
    tick();
    const timer = setInterval(tick, TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, [endsAt, seconds]);

  if (endsAt === null) return null;
  return <Face shown={shown} />;
};

/** The shot clock, when the game has one. */
export const ShotClock = () => {
  const seconds = useGame((state) =>
    state.settings.mode === 'practice' ? null : state.settings.shotClock,
  );
  const online = useGame((state) => state.settings.mode === 'online');
  const shot = useGame((state) => `${String(state.gameId)}:${String(state.turnId)}`);
  if (seconds === null) return null;
  return online ? (
    <OnlineCountdown key={shot} seconds={seconds} />
  ) : (
    <Countdown key={shot} seconds={seconds} />
  );
};
