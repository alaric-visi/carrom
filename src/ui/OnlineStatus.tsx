import { useEffect, useState } from 'react';
import { t } from '../i18n/i18n';
import { ratingParams, useOnline } from '../state/online';
import { Button } from './Button';
import { Dialog } from './Dialog';

/**
 * A line over the board while the connection is being made again, or while
 * the opponent's is. Screen readers hear these from the announcer instead.
 */
export const OnlineNotice = () => {
  const reconnecting = useOnline((state) => state.reconnecting);
  const until = useOnline((state) => (state.opponent.here ? null : state.opponent.until));
  const [now, setNow] = useState(() => performance.now());

  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => {
      setNow(performance.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [until]);

  const text = reconnecting
    ? t('online.reconnecting')
    : until !== null
      ? t('online.opponentAway', { seconds: Math.max(0, Math.ceil((until - now) / 1000)) })
      : null;
  if (!text) return null;
  return (
    <p
      aria-hidden
      data-online-notice
      className="toast px-3 py-2 text-center text-sm font-bold uppercase tracking-wider border-2 border-amber-700 text-amber-900 bg-amber-50 dark:border-amber-300 dark:text-amber-200 dark:bg-black"
    >
      <span aria-hidden>⚠ </span>
      {text}
    </p>
  );
};

/** How the last rated match moved this player's rating. */
export const RatingLine = () => {
  const change = useOnline((state) =>
    state.seat !== null && state.ratings ? state.ratings[state.seat] : null,
  );
  if (!change) return null;
  return (
    <p data-rating-change className="mb-2 text-sm font-bold uppercase">
      {t('online.ratingChange', ratingParams(change))}
    </p>
  );
};

/** An online game that ended early, or that couldn't go on: what happened, and back to the menu. */
export const OnlineEnded = ({ onMainMenu }: { onMainMenu: () => void }) => {
  const status = useOnline((state) => state.status);
  if (status.kind === 'over') {
    const won = status.reason === 'forfeit' || status.reason === 'abandoned';
    return (
      <Dialog title={t(won ? 'online.overTitle' : 'online.endedTitle')} onClose={onMainMenu}>
        <p className="mb-6 text-sm normal-case">{t('online.over', { reason: status.reason })}</p>
        <RatingLine />
        <div className="flex justify-end">
          <Button primary autoFocus onClick={onMainMenu}>
            {t('summary.mainMenu')}
          </Button>
        </div>
      </Dialog>
    );
  }
  if (status.kind === 'failed') {
    return (
      <Dialog title={t('online.errorTitle')} onClose={onMainMenu}>
        <p className="mb-6 text-sm normal-case">{t('online.error', { code: status.error })}</p>
        <div className="flex justify-end">
          <Button primary autoFocus onClick={onMainMenu}>
            {t('summary.mainMenu')}
          </Button>
        </div>
      </Dialog>
    );
  }
  return null;
};
