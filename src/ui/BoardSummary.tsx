import { useEffect, useRef } from 'react';
import { t } from '../i18n/i18n';
import { useGame } from '../state/gameStore';
import { useOnline } from '../state/online';
import { Button } from './Button';
import { RatingLine } from './OnlineStatus';
import { boardSummary } from './statusText';

/**
 * Shown over the board when someone wins it: the result, and what to do next.
 * Online, the next board or a rematch starts once both players ask for it.
 */
export const BoardSummary = ({
  onNextBoard,
  onRematch,
  onChangeSettings,
  onMainMenu,
}: {
  onNextBoard: () => void;
  onRematch: () => void;
  onChangeSettings: () => void;
  onMainMenu: () => void;
}) => {
  // Selected separately and combined here: a selector must not build a new object each time.
  const result = useGame((state) => (state.phase.kind === 'boardOver' ? state.phase.result : null));
  const board = useGame((state) => state.board);
  const match = useGame((state) => state.match);
  const settings = useGame((state) => state.settings);
  const shots = useGame((state) => state.shots);
  const online = settings.mode === 'online';
  const readyMe = useOnline((state) => state.ready.me);
  const readyOpponent = useOnline((state) => state.ready.opponent);
  const waiting = online && readyMe;
  const summary = result ? boardSummary(result, board, match, settings, shots) : null;
  const first = useRef<HTMLButtonElement>(null);
  const shown = summary !== null;

  useEffect(() => {
    if (shown) first.current?.focus();
  }, [shown]);

  if (!summary) return null;
  return (
    <div className="absolute inset-0 bg-white/80 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center z-30 p-4">
      <div
        role="dialog"
        aria-labelledby="summary-title"
        className="text-center font-label-mono text-primary dark:text-on-primary border border-primary dark:border-on-primary p-8 shadow-[8px_8px_0px_0px_rgba(0,0,0,0.8)] dark:shadow-[8px_8px_0px_0px_rgba(255,255,255,0.1)] bg-white dark:bg-black"
      >
        <h2 id="summary-title" className="text-2xl font-bold uppercase tracking-widest mb-4">
          {summary.title}
        </h2>
        {summary.lines.map((line) => (
          <p key={line} className="mb-2 uppercase text-sm">
            {line}
          </p>
        ))}
        {online && summary.matchOver && <RatingLine />}
        {online && (waiting || readyOpponent) && (
          <p role="status" className="mt-4 text-sm font-bold uppercase">
            {t(waiting ? 'online.waitingReady' : 'online.opponentReady')}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {summary.matchOver ? (
            <>
              <Button primary ref={first} onClick={onRematch} disabled={waiting}>
                {t('summary.rematch')}
              </Button>
              {!online && (
                <Button onClick={onChangeSettings} aria-haspopup="dialog">
                  {t('summary.changeSettings')}
                </Button>
              )}
            </>
          ) : (
            <Button primary ref={first} onClick={onNextBoard} disabled={waiting}>
              {t('summary.nextBoard')}
            </Button>
          )}
          <Button onClick={onMainMenu}>{t(online ? 'pause.leave' : 'summary.mainMenu')}</Button>
        </div>
      </div>
    </div>
  );
};
