import { t } from '../i18n/i18n';

/** Shown in the board's place while the 3D scene's code downloads. */
export const LoadingBoard = () => (
  <div
    role="status"
    className="absolute inset-0 flex items-center justify-center font-label-mono uppercase tracking-wider text-sm text-on-surface-variant dark:text-surface-variant"
  >
    <span className="motion-safe:animate-pulse">{t('board.loading')}</span>
  </div>
);
