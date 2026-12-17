import { lazy, Suspense, useState } from 'react';
import { t, type MessageKey } from '../i18n/i18n';
import type { OnlineOptions } from '../online/engine';
import { announce } from '../state/announcer';
import { OFFLINE, onlineStore, useOnline, type OnlineStatus } from '../state/online';
import { usePreferences } from '../state/preferences';
import { Button } from './Button';
import { Choice } from './Choice';
import { Dialog } from './Dialog';

const option = <T,>(value: T, key: MessageKey) => ({ value, label: t(key) });

/** Who's playing, from the server: loaded with the account screens, when this opens. */
const AccountLine = lazy(() =>
  import('./account/screens').then((screens) => ({ default: screens.AccountLine })),
);
const PRIVACY = <p className="mb-4 text-sm normal-case opacity-80">{t('online.privacy')}</p>;

/** The rules, match and clock for an online game, then how to find an opponent. */
const Options = ({
  onInvite,
  onQuick,
  onClose,
  onSignIn,
}: {
  onInvite: (options: OnlineOptions) => void;
  onQuick: (options: OnlineOptions) => void;
  onClose: () => void;
  onSignIn: () => void;
}) => {
  const lastGame = usePreferences((preferences) => preferences.lastGame);
  const [options, setOptions] = useState<OnlineOptions>(() => ({
    rules: lastGame.rules,
    target: lastGame.target,
    shotClock: lastGame.shotClock ?? 30,
  }));
  const change = (changes: Partial<OnlineOptions>) => {
    setOptions((current) => ({ ...current, ...changes }));
  };

  return (
    <>
      <Choice
        legend={t('newGame.rules')}
        options={[
          option('casual' as const, 'rules.casual'),
          option('standard' as const, 'rules.standard'),
        ]}
        value={options.rules}
        onChange={(rules) => {
          change({ rules });
        }}
        help={t(options.rules === 'casual' ? 'rules.casualHelp' : 'rules.standardHelp')}
      />
      {options.rules === 'standard' && (
        <Choice
          legend={t('newGame.match')}
          options={[
            option(null, 'target.one'),
            option(25 as const, 'target.25'),
            option(29 as const, 'target.29'),
          ]}
          value={options.target}
          onChange={(target) => {
            change({ target });
          }}
        />
      )}
      <Choice
        legend={t('newGame.shotClock')}
        options={[option(30 as const, 'clock.30'), option(15 as const, 'clock.15')]}
        value={options.shotClock}
        onChange={(shotClock) => {
          change({ shotClock });
        }}
      />
      <Suspense fallback={PRIVACY}>
        <AccountLine onSignIn={onSignIn} />
      </Suspense>
      <div className="flex flex-col gap-3 [&>button]:w-full">
        <Button primary onClick={() => onInvite(options)}>
          {t('online.invite')}
        </Button>
        <Button onClick={() => onQuick(options)} aria-describedby="quick-help">
          {t('online.quick')}
        </Button>
        <p id="quick-help" className="text-sm normal-case opacity-80">
          {t('online.quickHelp')}
        </p>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
      </div>
    </>
  );
};

/** The invite link, to copy or share, while waiting for the friend to open it. */
const Invite = ({ link, onCancel }: { link: string; onCancel: () => void }) => {
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator.share === 'function';

  return (
    <>
      <p className="mb-4 text-sm normal-case">{t('online.inviteBody')}</p>
      <label className="block mb-4 text-sm uppercase tracking-wider opacity-80">
        {t('online.link')}
        <input
          readOnly
          value={link}
          onFocus={(event) => {
            event.currentTarget.select();
          }}
          className="mt-2 block w-full px-3 py-2 normal-case tracking-normal text-sm border border-primary/60 dark:border-on-primary/60 bg-transparent focus-visible:outline-3 focus-visible:outline-offset-2"
        />
      </label>
      <div className="flex flex-wrap gap-3 mb-4">
        <Button
          primary
          autoFocus
          onClick={() => {
            void navigator.clipboard.writeText(link).then(() => {
              setCopied(true);
              announce(t('online.copied'));
            });
          }}
        >
          {copied ? t('online.copied') : t('online.copy')}
        </Button>
        {canShare && (
          <Button
            onClick={() => {
              navigator
                .share({ title: t('app.name'), text: t('online.shareText'), url: link })
                .catch(() => undefined);
            }}
          >
            {t('online.share')}
          </Button>
        )}
      </div>
      <Waiting text={t('online.waitingFriend')} onCancel={onCancel} />
    </>
  );
};

const Waiting = ({ text, onCancel }: { text: string; onCancel: () => void }) => (
  <>
    <p role="status" className="mb-6 text-sm motion-safe:animate-pulse">
      {text}
    </p>
    <div className="flex justify-end">
      <Button onClick={onCancel}>{t('common.cancel')}</Button>
    </div>
  </>
);

const CONNECTING: Readonly<Record<'invite' | 'quick' | 'join' | 'resume', MessageKey>> = {
  invite: 'online.connecting',
  quick: 'online.connecting',
  join: 'online.joining',
  resume: 'online.resuming',
};

const Body = ({
  status,
  onInvite,
  onQuick,
  onCancel,
  onSignIn,
}: {
  status: OnlineStatus;
  onInvite: (options: OnlineOptions) => void;
  onQuick: (options: OnlineOptions) => void;
  onCancel: () => void;
  onSignIn: () => void;
}) => {
  switch (status.kind) {
    case 'idle':
      return (
        <Options onInvite={onInvite} onQuick={onQuick} onClose={onCancel} onSignIn={onSignIn} />
      );
    case 'connecting':
      return <Waiting text={t(CONNECTING[status.purpose])} onCancel={onCancel} />;
    case 'inviting':
      return <Invite link={status.link} onCancel={onCancel} />;
    case 'searching':
      return <Waiting text={t('online.searching')} onCancel={onCancel} />;
    case 'failed':
      return (
        <>
          <p role="alert" className="mb-6 text-sm normal-case">
            {t('online.error', { code: status.error })}
          </p>
          <div className="flex flex-wrap justify-end gap-3">
            <Button
              primary
              autoFocus
              onClick={() => {
                onlineStore.setState(OFFLINE);
              }}
            >
              {t('online.retry')}
            </Button>
            <Button onClick={onCancel}>{t('summary.mainMenu')}</Button>
          </div>
        </>
      );
    case 'playing':
    case 'over':
      return <p className="text-sm">{t('online.found')}</p>;
  }
};

/**
 * Starting an online game: pick the options, then invite a friend or find an
 * opponent, and wait. Also shows joining from a link, rejoining after a
 * reload, and anything that went wrong. Cancelling leaves for good.
 */
export const OnlineDialog = ({
  onInvite,
  onQuick,
  onCancel,
  onSignIn,
}: {
  onInvite: (options: OnlineOptions) => void;
  onQuick: (options: OnlineOptions) => void;
  onCancel: () => void;
  /** Opens the account screen, to sign in. */
  onSignIn: () => void;
}) => {
  const status = useOnline((state) => state.status);
  return (
    <Dialog title={t('online.title')} onClose={onCancel}>
      <Body
        status={status}
        onInvite={onInvite}
        onQuick={onQuick}
        onCancel={onCancel}
        onSignIn={onSignIn}
      />
    </Dialog>
  );
};
