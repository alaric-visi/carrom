import { useEffect, useState } from 'react';
import { useGame } from '../state/gameStore';
import { noticeMessage, type Tone } from './noticeMessage';

/** How long a message stays up, unless the next shot starts first. */
const SHOWN_MS = 6000;

const TONE: Record<Tone, { className: string; icon: string }> = {
  good: {
    className:
      'border-green-700 text-green-900 bg-green-50 dark:border-green-400 dark:text-green-200 dark:bg-black',
    icon: '✓',
  },
  bad: {
    className:
      'border-red-700 text-red-900 bg-red-50 dark:border-red-400 dark:text-red-200 dark:bg-black',
    icon: '✕',
  },
  neutral: {
    className:
      'border-primary text-primary bg-white dark:border-on-primary dark:text-on-primary dark:bg-black',
    icon: '•',
  },
};

/**
 * What the last shot did, over the top of the board: an icon and words as
 * well as a colour, so it never depends on telling red from green. It goes
 * when the player starts aiming or after a few seconds; the announcer has
 * already read it out.
 */
export const Toast = () => {
  const notice = useGame((state) => state.notice);
  const settings = useGame((state) => state.settings);
  const quiet = useGame(
    (state) => state.phase.kind !== 'placing' && state.phase.kind !== 'boardOver',
  );
  const [hidden, setHidden] = useState<typeof notice>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setHidden(notice);
    }, SHOWN_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [notice]);

  const message = noticeMessage(notice, settings);
  if (!message || quiet || hidden === notice) return null;
  const tone = TONE[message.tone];
  return (
    <p
      key={JSON.stringify(notice)}
      data-toast
      className={`toast pointer-events-none mx-auto max-w-md px-4 py-2 border-2 text-center font-label-mono text-sm normal-case shadow-[4px_4px_0px_0px_rgba(0,0,0,0.6)] ${tone.className}`}
    >
      <span aria-hidden className="me-2 font-bold">
        {tone.icon}
      </span>
      {message.text}
    </p>
  );
};
