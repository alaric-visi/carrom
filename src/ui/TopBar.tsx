import { t } from '../i18n/i18n';
import { Button } from './Button';
import { PlayerCards } from './PlayerCards';

/** Pause and the player cards: above the board on tall screens, beside it on wide ones. */
export const TopBar = ({ onPause }: { onPause: () => void }) => (
  <header className="hud-menu flex wide:flex-col items-center wide:items-stretch gap-2 px-2 py-2 text-primary dark:text-on-primary">
    <h1 className="sr-only">{t('app.name')}</h1>
    <Button onClick={onPause} aria-haspopup="dialog" aria-keyshortcuts="Escape P">
      {t('hud.pause')}
    </Button>
    <PlayerCards />
  </header>
);
