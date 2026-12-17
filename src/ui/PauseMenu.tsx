import { t } from '../i18n/i18n';
import { Button } from './Button';
import { Dialog, Stack } from './Dialog';

export interface PauseActions {
  onResume: () => void;
  onHowToPlay: () => void;
  onSettings: () => void;
  onStats: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onRestart: () => void;
  onNewGame: () => void;
  onMainMenu: () => void;
  /** Online the game can't wait, so the menu is just a menu: no Restart or New Game. */
  online: boolean;
}

/** Everything but play itself, behind the Pause button (or Escape). The game waits meanwhile. */
export const PauseMenu = (actions: PauseActions) => (
  <Dialog title={t(actions.online ? 'pause.menu' : 'pause.title')} onClose={actions.onResume}>
    {actions.online && <p className="mb-4 text-sm normal-case">{t('pause.onlineNote')}</p>}
    <Stack>
      <Button primary onClick={actions.onResume}>
        {t(actions.online ? 'pause.back' : 'pause.resume')}
      </Button>
      <Button onClick={actions.onHowToPlay} aria-haspopup="dialog">
        {t('pause.howToPlay')}
      </Button>
      <Button onClick={actions.onSettings} aria-haspopup="dialog">
        {t('pause.settings')}
      </Button>
      <Button onClick={actions.onStats} aria-haspopup="dialog">
        {t('pause.stats')}
      </Button>
      <Button onClick={actions.onToggleFullscreen} aria-pressed={actions.isFullscreen}>
        {t('pause.fullscreen', { on: actions.isFullscreen ? 'yes' : 'no' })}
      </Button>
      {!actions.online && (
        <>
          <Button onClick={actions.onRestart}>{t('pause.restart')}</Button>
          <Button onClick={actions.onNewGame} aria-haspopup="dialog">
            {t('pause.newGame')}
          </Button>
        </>
      )}
      <Button onClick={actions.onMainMenu}>
        {t(actions.online ? 'pause.leave' : 'pause.mainMenu')}
      </Button>
    </Stack>
  </Dialog>
);
