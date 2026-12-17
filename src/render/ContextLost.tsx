import { useEffect, useState } from 'react';
import { t } from '../i18n/i18n';

/** How long to wait for the browser to give the graphics back before offering a reload. */
const GIVE_UP_MS = 5000;

/**
 * Shown when the browser takes the graphics context away (a GPU reset, or too
 * many tabs using WebGL). The board comes back by itself when the browser
 * restores it; if it doesn't, the player can reload.
 */
export const ContextLost = () => {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setStuck(true);
    }, GIVE_UP_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);

  return (
    <div
      role="alert"
      className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-white/80 dark:bg-black/80 font-label-mono uppercase tracking-wider text-xs text-primary dark:text-on-primary"
    >
      <p>{stuck ? t('board.stuck') : t('board.restoring')}</p>
      {stuck && (
        <button
          type="button"
          className="min-h-11 px-4 border border-current"
          onClick={() => {
            location.reload();
          }}
        >
          {t('common.reload')}
        </button>
      )}
    </div>
  );
};
