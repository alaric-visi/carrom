import { useEffect, useRef, useState } from 'react';
import { gameStore } from '../state/gameStore';
import { bannerText } from './statusText';

/** How long the banner shows. */
const SHOWN_MS = 1600;

/**
 * A big "Player 2's turn" across the board when the turn passes, so nobody
 * shoots out of turn in pass-and-play. It doesn't block the board.
 */
export const TurnBanner = () => {
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const unsubscribe = gameStore.subscribe((state, previous) => {
      const boardStarted =
        state.gameId !== previous.gameId ||
        (previous.phase.kind === 'boardOver' && state.phase.kind === 'placing');
      const turnPassed =
        state.turnId !== previous.turnId && state.board.turn !== previous.board.turn;
      if (!boardStarted && !turnPassed) return;
      const next = bannerText(state, boardStarted);
      if (!next) return;
      clearTimeout(timer.current);
      setText(next);
      timer.current = setTimeout(() => {
        setText(null);
      }, SHOWN_MS);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer.current);
    };
  }, []);

  if (!text) return null;
  return (
    <p
      aria-hidden
      className="turn-banner pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 mx-auto w-fit px-6 py-3 border-2 border-primary dark:border-on-primary bg-white/90 dark:bg-black/85 text-primary dark:text-on-primary font-label-mono text-xl font-bold uppercase tracking-widest"
    >
      {text}
    </p>
  );
};
