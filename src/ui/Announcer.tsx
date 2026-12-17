import { useEffect, useState } from 'react';
import { t } from '../i18n/i18n';
import { gameStore } from '../state/gameStore';
import { speaker } from '../state/settings';
import { announce, onAnnounce } from '../state/announcer';
import { noticeMessage } from './noticeMessage';
import { boardSummary } from './statusText';

/**
 * Says what happened for screen readers: each shot's outcome, whose turn it
 * is and how a board ended, plus anything else announced. A new paragraph per
 * message, so the same words twice are still read out.
 */
export const Announcer = () => {
  const [message, setMessage] = useState({ text: '', id: 0 });

  useEffect(() => onAnnounce((text) => setMessage((last) => ({ text, id: last.id + 1 }))), []);

  useEffect(
    () =>
      gameStore.subscribe((state, previous) => {
        const parts: string[] = [];
        // Once per board, even if its winning shot is then replayed.
        const won = state.match.results.length > previous.match.results.length;
        const result = won ? state.match.results.at(-1) : undefined;
        if (state.notice !== previous.notice && !result) {
          const notice = noticeMessage(state.notice, state.settings);
          if (notice) parts.push(notice.text);
        }
        if (result) {
          const { board, match, settings, shots } = state;
          const summary = boardSummary(result, board, match, settings, shots);
          parts.push(summary.title, ...summary.lines);
        } else if (
          state.settings.mode !== 'practice' &&
          state.phase.kind !== 'boardOver' &&
          state.turnId !== previous.turnId &&
          state.board.turn !== previous.board.turn
        ) {
          parts.push(t('banner.turn', speaker(state.settings, state.board.turn)));
        }
        if (parts.length > 0) announce(parts.join(' '));
      }),
    [],
  );

  return (
    <div role="status" aria-live="polite" className="sr-only">
      <p key={message.id}>{message.text}</p>
    </div>
  );
};
