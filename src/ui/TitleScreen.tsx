import { t } from '../i18n/i18n';
import { usePreferences } from '../state/preferences';
import type { Mode } from '../state/settings';
import { Button } from './Button';
import { Dialog, Stack } from './Dialog';

export interface TitleActions {
  onLesson: () => void;
  /** Choose the options for a game in this mode. */
  onMode: (mode: Exclude<Mode, 'practice' | 'online'>) => void;
  onPractice: () => void;
  /** Play someone on another device. Missing when this build has no online server. */
  onOnline?: () => void;
  /** The online leaderboard and account. Missing without an online server, like onOnline. */
  onLeaderboard?: () => void;
  onAccount?: () => void;
  onHowToPlay: () => void;
  onSettings: () => void;
  onStats: () => void;
}

/**
 * The first screen: pick how to play. The lesson comes first until it has
 * been seen. The board idles behind it.
 */
export const TitleScreen = (actions: TitleActions) => {
  const lessonSeen = usePreferences((preferences) => preferences.lessonSeen);
  const lesson = (
    <Button primary={!lessonSeen} onClick={actions.onLesson} aria-describedby="lesson-hint">
      {t('title.learn')}
    </Button>
  );

  return (
    <Dialog
      title={t('app.name')}
      heading={
        <div className="mb-6 text-center">
          <p aria-hidden className="text-4xl font-bold uppercase tracking-[0.3em]">
            {t('app.name')}
          </p>
          <p className="mt-2 text-sm normal-case opacity-80">{t('app.tagline')}</p>
        </div>
      }
    >
      <Stack>
        {!lessonSeen && lesson}
        <Button primary={lessonSeen} onClick={() => actions.onMode('computer')}>
          {t('title.computer')}
        </Button>
        <Button onClick={() => actions.onMode('pass-and-play')}>{t('title.twoPlayers')}</Button>
        {actions.onOnline && (
          <Button onClick={actions.onOnline} aria-haspopup="dialog">
            {t('title.online')}
          </Button>
        )}
        <Button onClick={actions.onPractice}>{t('title.practice')}</Button>
        {lessonSeen && lesson}
      </Stack>
      <p id="lesson-hint" className="mt-2 text-sm normal-case text-center opacity-80">
        {t('title.learnHint')}
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Button onClick={actions.onHowToPlay} aria-haspopup="dialog">
          {t('title.howToPlay')}
        </Button>
        <Button onClick={actions.onSettings} aria-haspopup="dialog">
          {t('title.settings')}
        </Button>
        <Button onClick={actions.onStats} aria-haspopup="dialog">
          {t('title.stats')}
        </Button>
        {actions.onLeaderboard && (
          <Button onClick={actions.onLeaderboard} aria-haspopup="dialog">
            {t('title.leaderboard')}
          </Button>
        )}
        {actions.onAccount && (
          <Button onClick={actions.onAccount} aria-haspopup="dialog">
            {t('title.account')}
          </Button>
        )}
      </div>
    </Dialog>
  );
};
