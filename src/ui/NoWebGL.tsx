import { t } from '../i18n/i18n';

/** Shown in the board's place on a browser that can't draw it. */
export const NoWebGL = () => (
  <div
    role="alert"
    className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center font-label-mono text-sm text-primary dark:text-on-primary"
  >
    <p className="font-bold uppercase tracking-wider">{t('board.noWebgl.title')}</p>
    <p className="max-w-md normal-case">{t('board.noWebgl.body')}</p>
  </div>
);
