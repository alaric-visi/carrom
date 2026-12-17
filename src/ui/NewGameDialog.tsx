import { useState } from 'react';
import { t, type MessageKey } from '../i18n/i18n';
import { usePreferences } from '../state/preferences';
import type { GameSettings, Mode } from '../state/settings';
import { Button } from './Button';
import { Choice } from './Choice';
import { Dialog } from './Dialog';

const option = <T,>(value: T, key: MessageKey) => ({ value, label: t(key) });

/** Choose how to play, then start. Opens with the last game's choices, in `mode` if given. */
export const NewGameDialog = ({
  mode,
  onClose,
  onStart,
}: {
  mode?: Mode;
  onClose: () => void;
  onStart: (settings: GameSettings) => void;
}) => {
  const lastGame = usePreferences((preferences) => preferences.lastGame);
  const [settings, setSettings] = useState<GameSettings>(() => ({
    ...lastGame,
    mode: mode ?? lastGame.mode,
  }));
  const change = (changes: Partial<GameSettings>) => {
    setSettings((current) => ({ ...current, ...changes }));
  };
  const practice = settings.mode === 'practice';

  return (
    <Dialog title={t('newGame.title')} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onStart(settings);
        }}
      >
        <Choice
          legend={t('newGame.mode')}
          options={[
            option('pass-and-play' as const, 'mode.pass-and-play'),
            option('computer' as const, 'mode.computer'),
            option('practice' as const, 'mode.practice'),
          ]}
          value={settings.mode}
          onChange={(next) => {
            change({ mode: next });
          }}
        />
        {settings.mode === 'computer' && (
          <Choice
            legend={t('newGame.computer')}
            options={[
              option('easy' as const, 'difficulty.easy'),
              option('medium' as const, 'difficulty.medium'),
              option('hard' as const, 'difficulty.hard'),
            ]}
            value={settings.difficulty}
            onChange={(difficulty) => {
              change({ difficulty });
            }}
          />
        )}
        {!practice && (
          <Choice
            legend={t('newGame.rules')}
            options={[
              option('casual' as const, 'rules.casual'),
              option('standard' as const, 'rules.standard'),
            ]}
            value={settings.rules}
            onChange={(rules) => {
              change({ rules });
            }}
            help={t(settings.rules === 'casual' ? 'rules.casualHelp' : 'rules.standardHelp')}
          />
        )}
        {!practice && settings.rules === 'standard' && (
          <Choice
            legend={t('newGame.match')}
            options={[
              option(null, 'target.one'),
              option(25 as const, 'target.25'),
              option(29 as const, 'target.29'),
            ]}
            value={settings.target}
            onChange={(target) => {
              change({ target });
            }}
          />
        )}
        {!practice && (
          <Choice
            legend={t('newGame.shotClock')}
            options={[
              option(null, 'common.off'),
              option(30 as const, 'clock.30'),
              option(15 as const, 'clock.15'),
            ]}
            value={settings.shotClock}
            onChange={(shotClock) => {
              change({ shotClock });
            }}
          />
        )}
        <div className="mt-6 flex justify-end gap-3">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button primary type="submit">
            {t('common.start')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
};
