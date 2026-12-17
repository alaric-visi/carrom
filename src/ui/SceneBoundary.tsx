import { Component, type ReactNode } from 'react';
import { t } from '../i18n/i18n';

interface State {
  failed: boolean;
}

/**
 * Catches a board that can't be shown (its code failed to download, or the
 * device has no WebGL), so the rest of the page keeps working and the player
 * can try again.
 */
export class SceneBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error('The board could not be shown:', error);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="alert"
        className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center font-label-mono uppercase tracking-wider text-sm text-primary dark:text-on-primary"
      >
        <p>{t('board.failed')}</p>
        <button
          type="button"
          className="min-h-11 px-4 border border-current"
          onClick={() => {
            location.reload();
          }}
        >
          {t('common.reload')}
        </button>
      </div>
    );
  }
}
