import { useState } from 'react';
import { EMPTY_STATS, loadStats, saveStats } from '../app/stats';
import { t } from '../i18n/i18n';
import { Button } from './Button';
import { Dialog } from './Dialog';

const LEVELS = ['easy', 'medium', 'hard'] as const;

const Row = ({ label, value }: { label: string; value: string }) => (
  <tr className="border-b border-primary/10 dark:border-on-primary/10">
    <th scope="row" className="py-2 pr-4 text-left font-normal opacity-80">
      {label}
    </th>
    <td className="py-2 text-right font-bold">{value}</td>
  </tr>
);

/** Boards played on this device, kept in the browser only. */
export const StatsDialog = ({ onClose }: { onClose: () => void }) => {
  const [stats, setStats] = useState(loadStats);
  const best = stats.practice.fewestShots;

  return (
    <Dialog title={t('stats.title')} onClose={onClose}>
      <table className="w-full text-sm uppercase tracking-wider mb-4">
        <tbody>
          {LEVELS.map((level) => (
            <Row
              key={level}
              label={t('stats.versus', { level })}
              value={t('stats.wonOf', {
                won: stats.versus[level].won,
                played: stats.versus[level].played,
              })}
            />
          ))}
          <Row label={t('stats.streak')} value={String(stats.streak.current)} />
          <Row label={t('stats.bestStreak')} value={String(stats.streak.best)} />
          <Row label={t('stats.twoPlayer')} value={String(stats.twoPlayer)} />
          <Row
            label={t('stats.online')}
            value={t('stats.wonOf', { won: stats.online.won, played: stats.online.played })}
          />
          <Row label={t('stats.cleared')} value={String(stats.practice.cleared)} />
          <Row label={t('stats.fewest')} value={best === null ? t('stats.none') : String(best)} />
        </tbody>
      </table>
      <p className="mb-6 text-sm opacity-80">{t('stats.local')}</p>
      <div className="flex justify-end gap-3">
        <Button
          onClick={() => {
            saveStats(EMPTY_STATS);
            setStats(EMPTY_STATS);
          }}
        >
          {t('stats.reset')}
        </Button>
        <Button primary onClick={onClose}>
          {t('common.close')}
        </Button>
      </div>
    </Dialog>
  );
};
