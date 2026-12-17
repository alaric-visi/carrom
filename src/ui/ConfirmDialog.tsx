import { t } from '../i18n/i18n';
import { Button } from './Button';
import { Dialog } from './Dialog';

export type LeaveAction = 'restart' | 'new-game' | 'main-menu';

/**
 * Asks before throwing away a game in progress. Keeping it is the default.
 * Online, leaving hands the opponent the match.
 */
export const ConfirmDialog = ({
  action,
  online = false,
  onStay,
  onLeave,
}: {
  action: LeaveAction;
  online?: boolean;
  onStay: () => void;
  onLeave: () => void;
}) => (
  <Dialog
    title={online ? t('confirm.onlineTitle') : t('confirm.title', { action })}
    onClose={onStay}
  >
    <p className="mb-6 text-sm normal-case">{t(online ? 'confirm.onlineBody' : 'confirm.body')}</p>
    <div className="flex flex-wrap justify-end gap-3">
      <Button primary onClick={onStay}>
        {t('confirm.stay')}
      </Button>
      <Button onClick={onLeave}>{t('confirm.go', { action })}</Button>
    </div>
  </Dialog>
);
