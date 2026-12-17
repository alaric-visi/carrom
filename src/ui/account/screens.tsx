import { useEffect, useId, useState } from 'react';
import { useStore } from 'zustand';
import { t } from '../../i18n/i18n';
import {
  AccountError,
  accountApi,
  accountStore,
  refreshAccount,
  type AccountApi,
  type AccountReturn,
  type Leaderboard,
  type OwnAccount,
} from '../../online/account';
import { announce } from '../../state/announcer';
import { Button } from '../Button';
import { Dialog } from '../Dialog';

/**
 * Signing in, the account, and the leaderboard. Loaded only when one of them
 * opens, with the code that talks to the server.
 */

const PLACEMENT_GAMES = 5;
const errorCode = (error: unknown) => (error instanceof AccountError ? error.code : 'server');
const useAccount = () => useStore(accountStore, (state) => state.status);

const INPUT =
  'mt-2 block w-full px-3 py-2 normal-case tracking-normal text-base border border-primary/60 dark:border-on-primary/60 bg-transparent focus-visible:outline-3 focus-visible:outline-offset-2';
const LABEL = 'block mb-4 text-sm uppercase tracking-wider';

const Problem = ({ code }: { code: string | null }) =>
  code ? (
    <p role="alert" className="mb-4 text-sm normal-case font-bold">
      {t('account.error', { code })}
    </p>
  ) : null;

const Loading = () => (
  <p role="status" className="mb-6 text-sm motion-safe:animate-pulse">
    {t('account.loading')}
  </p>
);

/** Has the browser save `text` as a file called `name`. */
function saveFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Long enough for the download to start.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}

/** Google's "G", as its sign-in button guidelines ask for. */
const GoogleMark = () => (
  <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true" focusable="false">
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

/**
 * Off to the game server, which sends the player to Google and back to this
 * page. Google's colours, as its guidelines ask, in light and dark.
 */
const GoogleButton = ({ api }: { api: AccountApi }) => (
  <a
    href={api.googleUrl(`${location.origin}${location.pathname}`)}
    className="min-h-11 mb-4 flex items-center justify-center gap-3 px-4 py-2 rounded-sm border font-sans text-sm font-medium normal-case tracking-normal bg-white text-[#1f1f1f] border-[#747775] dark:bg-[#131314] dark:text-[#e3e3e3] dark:border-[#8e918f] focus-visible:outline-3 focus-visible:outline-offset-2"
  >
    <GoogleMark />
    {t('account.google')}
  </a>
);

/** Google, if the server offers it; then email address, then the code that's emailed to it. */
const SignIn = ({ api }: { api: AccountApi }) => {
  const google = useStore(accountStore, (state) => state.google);
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const privacyId = useId();

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(errorCode(error));
    } finally {
      setBusy(false);
    }
  };
  const send = (to: string) =>
    run(async () => {
      await api.sendCode(to);
      setSentTo(to);
      setCode('');
      announce(t('account.codeSent', { email: to }));
    });
  const onSend = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    void send(email.trim());
  };
  const onVerify = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (!sentTo) return;
    void run(async () => {
      const account = await api.verify(sentTo, code);
      accountStore.setState({ status: { kind: 'signed-in', account } });
      announce(t('account.signedIn', { name: account.name }));
    });
  };

  if (!sentTo) {
    return (
      <form onSubmit={onSend}>
        <p className="mb-4 text-sm normal-case">
          {t(google ? 'account.introGoogle' : 'account.intro')}
        </p>
        {google && (
          <>
            <GoogleButton api={api} />
            <p className="mb-4 text-center text-sm uppercase opacity-80">{t('account.or')}</p>
          </>
        )}
        <label className={LABEL}>
          {t('account.email')}
          <input
            type="email"
            name="email"
            required
            maxLength={254}
            autoComplete="email"
            inputMode="email"
            autoFocus
            value={email}
            onChange={(event) => {
              setEmail(event.currentTarget.value);
            }}
            aria-describedby={privacyId}
            className={INPUT}
          />
        </label>
        <Problem code={problem} />
        <p id={privacyId} className="mb-4 text-sm normal-case opacity-80">
          {t('account.privacy')}
        </p>
        <Button primary type="submit" disabled={busy || email.trim() === ''} className="w-full">
          {t('account.sendCode')}
        </Button>
      </form>
    );
  }
  return (
    <form onSubmit={onVerify}>
      <p role="status" className="mb-4 text-sm normal-case">
        {t('account.codeSent', { email: sentTo })}
      </p>
      <label className={LABEL}>
        {t('account.code')}
        <input
          type="text"
          name="code"
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          autoFocus
          value={code}
          onChange={(event) => {
            setCode(event.currentTarget.value.replace(/\D/g, ''));
          }}
          className={`${INPUT} tabular-nums tracking-[0.5em]`}
        />
      </label>
      <Problem code={problem} />
      <div className="flex flex-col gap-3 [&>button]:w-full">
        <Button primary type="submit" disabled={busy || code.length !== 6}>
          {t('account.verify')}
        </Button>
        <Button disabled={busy} onClick={() => void send(sentTo)}>
          {t('account.resend')}
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            setSentTo(null);
            setProblem(null);
          }}
        >
          {t('account.otherEmail')}
        </Button>
      </div>
    </form>
  );
};

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <tr className="border-b border-primary/10 dark:border-on-primary/10">
    <th scope="row" className="py-2 pe-4 text-start font-normal opacity-80 align-top">
      {label}
    </th>
    <td className="py-2 text-end font-bold">{children}</td>
  </tr>
);

/** The signed-in player's name, rating and record, and what they can do with their account. */
const Signed = ({ api, account }: { api: AccountApi; account: OwnAccount }) => {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      const code = errorCode(error);
      if (code === 'signed-out') accountStore.setState({ status: { kind: 'guest' } });
      setProblem(code);
    } finally {
      setBusy(false);
    }
  };
  const rename = () =>
    run(async () => {
      const name = await api.rename();
      accountStore.setState({ status: { kind: 'signed-in', account: { ...account, name } } });
      announce(t('account.renamed', { name }));
    });
  const signOut = () =>
    run(async () => {
      await api.signOut();
      accountStore.setState({ status: { kind: 'guest' } });
      announce(t('account.signedOut'));
    });
  const download = () =>
    run(async () => {
      saveFile('carrom-account.json', await api.exportData());
    });
  const remove = () =>
    run(async () => {
      await api.deleteAccount();
      accountStore.setState({ status: { kind: 'guest' } });
      announce(t('account.deleted'));
    });

  if (deleting) {
    return (
      <>
        <p className="mb-6 text-sm normal-case">{t('account.deleteQuestion')}</p>
        <Problem code={problem} />
        <div className="flex flex-wrap justify-end gap-3">
          <Button disabled={busy} onClick={() => void remove()}>
            {t('account.deleteYes')}
          </Button>
          <Button
            primary
            autoFocus
            disabled={busy}
            onClick={() => {
              setDeleting(false);
            }}
          >
            {t('account.deleteNo')}
          </Button>
        </div>
      </>
    );
  }
  return (
    <>
      <table className="w-full text-sm uppercase tracking-wider mb-4">
        <tbody>
          <Row label={t('account.name')}>
            <span className="normal-case" data-account-name>
              {account.name}
            </span>
          </Row>
          <Row label={t('account.rating')}>{String(account.rating)}</Row>
          <Row label={t('leaderboard.games')}>
            <span className="normal-case">
              {t('account.record', { games: account.games, wins: account.wins })}
            </span>
          </Row>
        </tbody>
      </table>
      <p className="mb-2 text-sm normal-case opacity-80">
        {t('account.signedInAs', { email: account.email })}
      </p>
      <p className="mb-4 text-sm normal-case opacity-80">{t('online.ratedHelp')}</p>
      <Problem code={problem} />
      <div className="flex flex-col gap-3 [&>*]:w-full">
        <Button disabled={busy} onClick={() => void rename()}>
          {t('account.newName')}
        </Button>
        <Button disabled={busy} onClick={() => void signOut()}>
          {t('account.signOut')}
        </Button>
        <Button disabled={busy} onClick={() => void download()}>
          {t('account.download')}
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            setDeleting(true);
          }}
        >
          {t('account.delete')}
        </Button>
      </div>
    </>
  );
};

/** Asks the server who's signed in whenever a screen that shows it opens. */
function useRefreshedAccount(api: AccountApi | null) {
  useEffect(() => {
    if (api) void refreshAccount(api);
  }, [api]);
  return useAccount();
}

/** How the return from Google went, said once. */
const Returned = ({ returned }: { returned: AccountReturn }) => {
  useEffect(() => {
    if (returned.kind === 'signed-in') announce(t('account.googleDone'));
  }, [returned]);
  return returned.kind === 'signed-in' ? (
    <p role="status" className="mb-4 text-sm normal-case font-bold">
      {t('account.googleDone')}
    </p>
  ) : (
    <Problem code={returned.error} />
  );
};

/** Sign in, or see and manage the account. `returned`: just back from signing in with Google. */
export const AccountDialog = ({
  onClose,
  returned,
}: {
  onClose: () => void;
  returned?: AccountReturn | undefined;
}) => {
  const api = accountApi();
  const status = useRefreshedAccount(api);

  let body: React.ReactNode;
  if (!api || status.kind === 'off') {
    body = <p className="mb-6 text-sm normal-case">{t('account.off')}</p>;
  } else if (status.kind === 'loading') {
    body = <Loading />;
  } else if (status.kind === 'failed') {
    body = (
      <>
        <Problem code={status.error} />
        <Button onClick={() => void refreshAccount(api)}>{t('online.retry')}</Button>
      </>
    );
  } else if (status.kind === 'guest') {
    body = <SignIn api={api} />;
  } else {
    body = <Signed api={api} account={status.account} />;
  }

  return (
    <Dialog title={t('account.title')} onClose={onClose}>
      {returned && <Returned returned={returned} />}
      {body}
      <div className="mt-6 flex justify-end">
        <Button onClick={onClose}>{t('common.close')}</Button>
      </div>
    </Dialog>
  );
};

/** The top rated players, and where this player stands. */
export const LeaderboardDialog = ({ onClose }: { onClose: () => void }) => {
  const api = accountApi();
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [problem, setProblem] = useState<string | null>(api ? null : 'off');

  useEffect(() => {
    if (!api) return;
    let live = true;
    api.leaderboard().then(
      (loaded) => {
        if (live) setBoard(loaded);
      },
      (error: unknown) => {
        if (live) setProblem(errorCode(error));
      },
    );
    return () => {
      live = false;
    };
  }, [api]);

  let body: React.ReactNode;
  if (problem === 'off') body = <p className="mb-6 text-sm normal-case">{t('account.off')}</p>;
  else if (problem) body = <Problem code={problem} />;
  else if (!board) body = <Loading />;
  else body = <Board board={board} />;

  return (
    <Dialog title={t('leaderboard.title')} onClose={onClose} width="wide">
      {body}
      <div className="mt-6 flex justify-end">
        <Button primary autoFocus onClick={onClose}>
          {t('common.close')}
        </Button>
      </div>
    </Dialog>
  );
};

const Board = ({ board }: { board: Leaderboard }) => {
  const { top, me } = board;
  const mine = me?.rank ?? null;
  const cell = 'py-1.5 px-1';
  return (
    <>
      {top.length === 0 ? (
        <p className="mb-4 text-sm normal-case">
          {t('leaderboard.empty', { count: PLACEMENT_GAMES })}
        </p>
      ) : (
        <div className="max-h-[50dvh] overflow-y-auto mb-4">
          <table className="w-full text-sm tabular-nums">
            <caption className="sr-only">{t('leaderboard.caption')}</caption>
            <thead className="uppercase tracking-wider text-xs opacity-80">
              <tr>
                <th scope="col" className={`${cell} text-end`}>
                  {t('leaderboard.rank')}
                </th>
                <th scope="col" className={`${cell} text-start`}>
                  {t('leaderboard.player')}
                </th>
                <th scope="col" className={`${cell} text-end`}>
                  {t('leaderboard.rating')}
                </th>
                <th scope="col" className={`${cell} text-end`}>
                  {t('leaderboard.games')}
                </th>
                <th scope="col" className={`${cell} text-end`}>
                  {t('leaderboard.wins')}
                </th>
              </tr>
            </thead>
            <tbody>
              {top.map((entry) => {
                const isMe = entry.rank === mine;
                return (
                  <tr
                    key={entry.rank}
                    aria-current={isMe ? 'true' : undefined}
                    className={`border-t border-primary/10 dark:border-on-primary/10 ${isMe ? 'font-bold' : ''}`}
                  >
                    <td className={`${cell} text-end`}>{entry.rank}</td>
                    <th scope="row" className={`${cell} text-start font-normal`}>
                      {entry.name}
                      {isMe && <span className="font-bold"> ({t('leaderboard.you')})</span>}
                    </th>
                    <td className={`${cell} text-end`}>{entry.rating}</td>
                    <td className={`${cell} text-end`}>{entry.games}</td>
                    <td className={`${cell} text-end`}>{entry.wins}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-sm normal-case" role="status">
        {!me
          ? t('leaderboard.guest')
          : me.rank !== null
            ? t('leaderboard.mine', { rank: me.rank, rating: String(me.rating) })
            : t('leaderboard.placing', { count: Math.max(1, PLACEMENT_GAMES - me.games) })}
      </p>
    </>
  );
};

/**
 * In the online options: who's playing, and whether their games can be
 * rated. A guest is offered the sign-in.
 */
export const AccountLine = ({ onSignIn }: { onSignIn: () => void }) => {
  const api = accountApi();
  const status = useRefreshedAccount(api);
  if (status.kind === 'signed-in') {
    return (
      <div className="mb-4 text-sm normal-case">
        <p className="font-bold">
          {t('online.signedInAs', {
            name: status.account.name,
            rating: String(status.account.rating),
          })}
        </p>
        <p className="opacity-80">{t('online.ratedHelp')}</p>
      </div>
    );
  }
  if (status.kind === 'guest') {
    return (
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm normal-case">
        <p className="w-full opacity-80">{t('online.privacy')}</p>
        <p className="flex-1 min-w-40">{t('online.guest')}</p>
        <Button onClick={onSignIn} aria-haspopup="dialog">
          {t('online.signIn')}
        </Button>
      </div>
    );
  }
  return <p className="mb-4 text-sm normal-case opacity-80">{t('online.privacy')}</p>;
};
