import type { CoinColor, Player } from '../game/types';
import { t } from '../i18n/i18n';
import { useGame } from '../state/gameStore';
import { useOnline } from '../state/online';
import { cardText, practiceText } from './statusText';

const CHIP: Record<CoinColor | 'none', string> = {
  white: 'bg-[#f5f0e6] border border-black/40',
  black: 'bg-[#1a1a1a] border border-white/60',
  none: 'bg-transparent border border-dashed border-current',
};

const Card = ({ player }: { player: Player }) => {
  const isTurn = useGame(
    (state) => state.board.turn === player && state.phase.kind !== 'boardOver',
  );
  // A fresh object each time, so compare it by content.
  const text = useGame((state) => JSON.stringify(cardText(state, player)));
  const card = JSON.parse(text) as ReturnType<typeof cardText>;
  // Online, a signed-in opponent goes by their name.
  const opponent = useOnline((state) =>
    state.seat !== null && state.seat !== player ? (state.players[player]?.name ?? null) : null,
  );

  return (
    <li
      aria-current={isTurn ? 'true' : undefined}
      className={`min-w-0 flex-1 px-2 py-1 border-2 bg-surface-container-lowest/85 dark:bg-black/70 ${
        isTurn ? 'border-current' : 'border-transparent opacity-80'
      }`}
    >
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className={`w-3.5 h-3.5 rounded-full shrink-0 ${CHIP[card.colour ?? 'none']}`}
        />
        <span className="truncate font-bold">{opponent ?? card.name}</span>
        {isTurn && (
          <span className="shrink-0">
            <span aria-hidden>▶</span>
            <span className="sr-only">{t('card.toPlay')}</span>
          </span>
        )}
        <span className="ms-auto shrink-0 font-bold tabular-nums">{card.score}</span>
      </div>
      {card.details.length > 0 && (
        <p className="flex flex-wrap gap-x-2 normal-case">
          {card.details.map((detail) => (
            <span
              key={detail}
              className={detail === t('card.queenAwaiting') ? 'font-bold underline' : undefined}
            >
              {detail}
            </span>
          ))}
        </p>
      )}
    </li>
  );
};

/** Each player's colour, score and queen, with the player to shoot marked; or the practice tally. */
export const PlayerCards = () => {
  const practice = useGame((state) =>
    state.settings.mode === 'practice' ? practiceText(state) : null,
  );
  if (practice) {
    return <p className="font-bold text-center px-2 py-1">{practice}</p>;
  }
  return (
    <ul
      aria-label={t('card.list')}
      className="flex wide:flex-col gap-2 w-full min-w-0 font-label-mono text-sm uppercase tracking-wide"
    >
      <Card player={1} />
      <Card player={2} />
    </ul>
  );
};
