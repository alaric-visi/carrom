import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { createAiClient } from '../ai/aiClient';
import { startComputerPlayer } from '../ai/computerPlayer';
import { audio } from '../audio/audioEngine';
import { t } from '../i18n/i18n';
import { useKeyboardPlay } from '../input/useKeyboardPlay';
import type { OnlineRequest } from '../online/session';
import { gameInProgress, gameStore, useGame } from '../state/gameStore';
import { onlineStore } from '../state/online';
import { preferencesStore, setPreferences } from '../state/preferences';
import { DEFAULT_SETTINGS, type GameSettings, type Mode } from '../state/settings';
import { Announcer } from '../ui/Announcer';
import { BoardSummary } from '../ui/BoardSummary';
import { Celebration } from '../ui/Celebration';
import { ConfirmDialog, type LeaveAction } from '../ui/ConfirmDialog';
import { HowToPlay } from '../ui/HowToPlay';
import { LessonCoach } from '../ui/LessonCoach';
import { LoadingBoard } from '../ui/LoadingBoard';
import { NewGameDialog } from '../ui/NewGameDialog';
import { NoWebGL } from '../ui/NoWebGL';
import { OnlineDialog } from '../ui/OnlineDialog';
import { OnlineEnded, OnlineNotice } from '../ui/OnlineStatus';
import { PauseMenu } from '../ui/PauseMenu';
import { SceneBoundary } from '../ui/SceneBoundary';
import { SettingsDialog } from '../ui/SettingsDialog';
import { ERROR_ENDPOINT } from './errorReports';
import { StatsDialog } from '../ui/StatsDialog';
import { StatusBar } from '../ui/StatusBar';
import { TitleScreen } from '../ui/TitleScreen';
import { Toast } from '../ui/Toast';
import { TopBar } from '../ui/TopBar';
import { TurnBanner } from '../ui/TurnBanner';
import { useFullscreen } from './fullscreen';
import {
  ONLINE_URL,
  goOnline,
  leaveOnline,
  onlineReady,
  savedSeat,
  takeAccountReturn,
  takeInvite,
  type AccountReturn,
} from './online';
import { startPreferences, useIsDark } from './preferences';
import { startStatsRecorder } from './stats';
import { usePlayArea } from './usePlayArea';
import { webglAvailable } from './webgl';

// The 3D scene (three.js and React Three Fiber) is most of the code, so it loads after the page shows.
const Scene = lazy(() => import('../render/Scene'));
// Accounts and the leaderboard load, with the code that talks to the server, only when opened.
const AccountDialog = lazy(() =>
  import('../ui/account/screens').then((screens) => ({ default: screens.AccountDialog })),
);
const LeaderboardDialog = lazy(() =>
  import('../ui/account/screens').then((screens) => ({ default: screens.LeaderboardDialog })),
);

// Physics sliders for `npm run dev`. Production builds leave this out entirely.
// Open it with `?tuning` on the URL, so it doesn't cover the HUD on small screens.
const TuningPanel =
  import.meta.env.DEV && new URLSearchParams(location.search).has('tuning')
    ? lazy(() => import('../dev/TuningPanel'))
    : null;

const CAN_DRAW = webglAvailable();

/**
 * Online play to pick up as the page opens: an invite link it was opened
 * from, or a game this tab was in before it reloaded. Worked out once, as
 * reading the link takes it off the address.
 */
const STARTUP: OnlineRequest | null = (() => {
  if (!ONLINE_URL) return null;
  const room = takeInvite();
  if (room) return { kind: 'join', room };
  const seat = savedSeat();
  return seat ? { kind: 'resume', ...seat } : null;
})();

/** Back from signing in with Google: the account screen opens to say how it went. */
const RETURNED: AccountReturn | null = ONLINE_URL ? takeAccountReturn() : null;

/** The screens over the board, last on top. While any is open, the game is paused. */
type Layer =
  | { readonly kind: 'title' }
  | { readonly kind: 'new-game'; readonly mode?: Mode }
  | { readonly kind: 'pause' }
  | { readonly kind: 'settings' }
  | { readonly kind: 'stats' }
  | { readonly kind: 'how-to' }
  | { readonly kind: 'online' }
  | { readonly kind: 'account'; readonly returned?: AccountReturn }
  | { readonly kind: 'leaderboard' }
  | { readonly kind: 'confirm'; readonly action: LeaveAction };

const TITLE: readonly Layer[] = [{ kind: 'title' }];
const ONLINE: readonly Layer[] = [{ kind: 'online' }];

export const App = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const playAreaRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const playArea = usePlayArea(playAreaRef, containerRef);
  const [layers, setLayers] = useState<readonly Layer[]>(
    STARTUP ? ONLINE : RETURNED ? [...TITLE, { kind: 'account', returned: RETURNED }] : TITLE,
  );
  const [coaching, setCoaching] = useState(false);
  const [focusBoard, setFocusBoard] = useState(0);
  const isDark = useIsDark();
  const [isFullscreen, toggleFullscreen] = useFullscreen(containerRef);
  const lesson = useGame((state) => state.lesson);
  const online = useGame((state) => state.settings.mode === 'online');

  // Preferences, the computer's turns, and stats for each finished board.
  useEffect(() => {
    const stopPreferences = startPreferences();
    const client = createAiClient();
    const stopComputer = startComputerPlayer(gameStore, client, (power) => {
      audio.strike(power);
    });
    const stopStats = startStatsRecorder(gameStore);
    return () => {
      stopPreferences();
      stopComputer();
      client.dispose();
      stopStats();
    };
  }, []);

  // Anything over the board pauses the game; closing the last one carries on.
  // Online the game can't wait for one player, so nothing pauses it.
  const paused = layers.length > 0 && !online;
  useEffect(() => {
    const game = gameStore.getState();
    if (paused) game.pause();
    else game.resume();
  }, [paused]);

  // An invite link or a reload picks up online play straight away.
  useEffect(() => {
    if (STARTUP) void goOnline(STARTUP);
  }, []);

  // After starting play, the board takes the keyboard (dialogs give focus back first).
  useEffect(() => {
    if (focusBoard > 0) boardRef.current?.focus({ preventScroll: true });
  }, [focusBoard]);

  const push = (layer: Layer) => {
    setLayers((current) => [...current, layer]);
  };
  const pop = () => {
    setLayers((current) => current.slice(0, -1));
  };
  const play = () => {
    setLayers([]);
    audio.unlock();
    setFocusBoard((count) => count + 1);
  };
  const openPause = useCallback(() => {
    setLayers((current) => (current.length === 0 ? [{ kind: 'pause' }] : current));
  }, []);
  useKeyboardPlay(boardRef, openPause);

  // Leaving the tab pauses the game, so the clock and the computer wait. Not online: there it can't.
  useEffect(() => {
    const onHide = () => {
      if (
        document.visibilityState === 'hidden' &&
        gameStore.getState().settings.mode !== 'online'
      ) {
        openPause();
      }
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [openPause]);

  // Once an online game starts, the screens for finding it give way to the board.
  useEffect(
    () =>
      onlineStore.subscribe((state, previous) => {
        if (state.status.kind !== 'playing' || previous.status.kind === 'playing') return;
        setLayers((current) => (current.some((layer) => layer.kind === 'online') ? [] : current));
        setFocusBoard((count) => count + 1);
      }),
    [],
  );

  const startGame = (settings: GameSettings) => {
    gameStore.getState().newGame(settings);
    setPreferences({ lastGame: settings });
    setCoaching(false);
    play();
  };
  const startPractice = () => {
    startGame({ ...preferencesStore.getState().lastGame, mode: 'practice' });
  };
  const startLesson = () => {
    gameStore.getState().startLesson();
    setCoaching(true);
    play();
  };
  const endLesson = () => {
    setPreferences({ lessonSeen: true });
    setCoaching(false);
  };

  const doLeave = (action: LeaveAction) => {
    const game = gameStore.getState();
    switch (action) {
      case 'restart':
        game.newGame();
        setCoaching(false);
        play();
        break;
      case 'new-game':
        setLayers((current) => [
          ...current.filter((layer) => layer.kind !== 'confirm'),
          { kind: 'new-game' },
        ]);
        break;
      case 'main-menu':
        toMainMenu();
        break;
    }
  };
  const toMainMenu = () => {
    leaveOnline();
    gameStore.getState().newGame(DEFAULT_SETTINGS);
    setCoaching(false);
    setLayers(TITLE);
  };
  const leave = (action: LeaveAction) => {
    const state = gameStore.getState();
    // Online, leaving mid-match hands it to the opponent, even before a shot.
    const losing = online ? state.match.winner === null : gameInProgress(state);
    if (losing) push({ kind: 'confirm', action });
    else doLeave(action);
  };
  const openOnline = () => {
    leaveOnline();
    push({ kind: 'online' });
  };
  const cancelOnline = () => {
    leaveOnline();
    setLayers((current) => {
      const rest = current.filter((layer) => layer.kind !== 'online');
      return rest.length > 0 ? rest : TITLE;
    });
  };

  const renderLayer = (layer: Layer) => {
    switch (layer.kind) {
      case 'title':
        return (
          <TitleScreen
            onLesson={startLesson}
            onMode={(mode) => {
              push({ kind: 'new-game', mode });
            }}
            onPractice={startPractice}
            onOnline={ONLINE_URL ? openOnline : undefined}
            onHowToPlay={() => {
              push({ kind: 'how-to' });
            }}
            onSettings={() => {
              push({ kind: 'settings' });
            }}
            onStats={() => {
              push({ kind: 'stats' });
            }}
            onLeaderboard={
              ONLINE_URL
                ? () => {
                    push({ kind: 'leaderboard' });
                  }
                : undefined
            }
            onAccount={
              ONLINE_URL
                ? () => {
                    push({ kind: 'account' });
                  }
                : undefined
            }
          />
        );
      case 'new-game':
        return <NewGameDialog mode={layer.mode} onClose={pop} onStart={startGame} />;
      case 'pause':
        return (
          <PauseMenu
            onResume={play}
            onHowToPlay={() => {
              push({ kind: 'how-to' });
            }}
            onSettings={() => {
              push({ kind: 'settings' });
            }}
            onStats={() => {
              push({ kind: 'stats' });
            }}
            online={online}
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
            onRestart={() => {
              leave('restart');
            }}
            onNewGame={() => {
              leave('new-game');
            }}
            onMainMenu={() => {
              leave('main-menu');
            }}
          />
        );
      case 'settings':
        return <SettingsDialog onClose={pop} canReport={ERROR_ENDPOINT !== null} />;
      case 'stats':
        return <StatsDialog onClose={pop} />;
      case 'how-to':
        return <HowToPlay onClose={pop} />;
      case 'online':
        return (
          <OnlineDialog
            onInvite={(options) => {
              void goOnline({ kind: 'invite', options });
            }}
            onQuick={(options) => {
              void goOnline({ kind: 'quick', options });
            }}
            onCancel={cancelOnline}
            onSignIn={() => {
              push({ kind: 'account' });
            }}
          />
        );
      case 'account':
        return (
          <Suspense fallback={null}>
            <AccountDialog onClose={pop} returned={layer.returned} />
          </Suspense>
        );
      case 'leaderboard':
        return (
          <Suspense fallback={null}>
            <LeaderboardDialog onClose={pop} />
          </Suspense>
        );
      case 'confirm':
        return (
          <ConfirmDialog
            action={layer.action}
            online={online}
            onStay={pop}
            onLeave={() => {
              doLeave(layer.action);
            }}
          />
        );
    }
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-x-0 top-0 h-dvh overflow-hidden select-none room"
    >
      <div
        ref={boardRef}
        className="board absolute inset-0"
        tabIndex={CAN_DRAW ? 0 : -1}
        role="application"
        aria-roledescription={t('board.role')}
        aria-label={t('board.label')}
        aria-describedby="board-keys"
      >
        {CAN_DRAW ? (
          <SceneBoundary>
            <Suspense fallback={<LoadingBoard />}>
              <Scene area={playArea} daylight={!isDark} />
            </Suspense>
          </SceneBoundary>
        ) : (
          <NoWebGL />
        )}
      </div>
      <p id="board-keys" className="sr-only">
        {t('board.keys')}
      </p>

      <div className="hud">
        <TopBar onPause={openPause} />
        <div ref={playAreaRef} className="hud-play" data-play-area>
          {/* The lesson's coach says what happened instead. */}
          {!(coaching && lesson) && (
            <div className="absolute inset-x-2 top-2 flex flex-col gap-2">
              <OnlineNotice />
              <Toast />
            </div>
          )}
          <TurnBanner />
          {coaching && lesson && (
            <LessonCoach
              onSkip={() => {
                endLesson();
                doLeave('main-menu');
              }}
              onPlayComputer={() => {
                endLesson();
                push({ kind: 'new-game', mode: 'computer' });
              }}
              onFinish={endLesson}
            />
          )}
          <Celebration />
        </div>
        <StatusBar />
      </div>

      <BoardSummary
        onNextBoard={online ? onlineReady : () => gameStore.getState().nextBoard()}
        onRematch={
          online
            ? onlineReady
            : () => {
                gameStore.getState().newGame();
                play();
              }
        }
        onChangeSettings={() => {
          push({ kind: 'new-game' });
        }}
        onMainMenu={() => {
          leave('main-menu');
        }}
      />
      {layers.map((layer, index) => (
        // Each layer keeps its place, so the ones beneath stay open as others stack on top.
        <LayerSlot key={`${String(index)}-${layer.kind}`}>{renderLayer(layer)}</LayerSlot>
      ))}
      {online && <OnlineEnded onMainMenu={toMainMenu} />}
      <Announcer />
      {TuningPanel && (
        <Suspense fallback={null}>
          <TuningPanel />
        </Suspense>
      )}
    </div>
  );
};

const LayerSlot = ({ children }: { children: React.ReactNode }) => children;
