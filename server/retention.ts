import type { AccountStore } from './accounts';
import { errorFields, type Logger } from './log';
import { noticeEmail, type Mailer } from './mail';

/**
 * The hourly tidy: deletes run-out sessions and codes, emails a warning to
 * players whose accounts are close to being removed for not being used, and
 * removes those warned long enough ago. A warning that can't be sent is
 * tried again next time, and the account isn't removed until it has been.
 */
export async function tidyAccounts(
  accounts: AccountStore,
  mailer: Mailer | null,
  log: Logger,
): Promise<{ warned: number; removed: number }> {
  await accounts.sweep();
  let warned = 0;
  if (mailer) {
    for (const due of await accounts.dueForWarning()) {
      try {
        await mailer.send(noticeEmail(due.email, due.name, due.deleteOn));
      } catch (error) {
        log.error('mail.failed', { purpose: 'warning', ...errorFields(error) });
        break;
      }
      await accounts.markWarned(due.id);
      warned++;
    }
  }
  const removed = await accounts.removeUnused();
  if (warned > 0 || removed > 0) log.info('accounts.tidied', { warned, removed });
  return { warned, removed };
}
