import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GameScene } from './components/carrom/GameScene';
import { initialCoins } from './components/carrom/gameUtils';
import type { GameState } from './components/carrom/types';
import { type BoardThemeName, boardThemes } from './components/carrom/boardThemes';

const createInitialGameState = (): GameState => ({
  currentPlayer: 1,
  player1Score: 0,
  player2Score: 0,
  player1Color: null,
  coins: initialCoins(),
  striker: {
    position: [0, 0.12, 1.8],
    canShoot: true,
  },
  gamePhase: 'placement',
  winner: null,
  queenCovered: false,
  queenPocketedBy: null,
  pendingQueenCover: false,
  lastMessage: null,
});

const themeOrder: BoardThemeName[] = ['classic', 'royal', 'midnight'];

export const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState>(createInitialGameState);
  const [power, setPower] = useState(0);
  const [isAiming, setIsAiming] = useState(false);
  const [boardTheme, setBoardTheme] = useState<BoardThemeName>('classic');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.classList.contains('dark');
  });

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('carrom-theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  const handleNewGame = useCallback(() => {
    setGameState(createInitialGameState());
  }, []);

  const handlePowerChange = useCallback((newPower: number, aiming: boolean) => {
    setPower(newPower);
    setIsAiming(aiming);
  }, []);

  const cycleTheme = useCallback(() => {
    setBoardTheme((prev) => {
      const currentIndex = themeOrder.indexOf(prev);
      return themeOrder[(currentIndex + 1) % themeOrder.length];
    });
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current as (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> }) | null;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void>;
    };
    if (!el) return;
    if (!document.fullscreenElement && !doc.webkitFullscreenElement) {
      el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.();
    } else {
      document.exitFullscreen?.() ?? doc.webkitExitFullscreen?.();
    }
  }, []);

  const buttonClass =
    'px-4 py-2 font-label-mono text-[10px] uppercase transition-colors cursor-pointer shadow-[2px_2px_0px_0px_rgba(0,0,0,0.8)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,0.3)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] border bg-transparent text-primary border-primary hover:bg-primary hover:text-on-primary dark:text-on-primary dark:border-on-primary dark:hover:bg-on-primary dark:hover:text-primary';

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 w-full h-full bg-surface-container-lowest dark:bg-primary flex flex-col transition-colors"
    >
      {/* Top Header */}
      <header className="flex-none flex flex-wrap items-center justify-between gap-3 px-6 md:px-12 py-4 border-b border-primary/20 dark:border-on-primary/20 text-primary dark:text-on-primary">
        <div className="flex items-center gap-3">
          <h1 className="font-label-mono text-[11px] font-bold uppercase tracking-widest px-2.5 py-1 border bg-transparent text-primary border-primary dark:text-on-primary dark:border-on-primary">
            CARROM
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={handleNewGame} className={buttonClass}>
            New Game
          </button>
          <button type="button" onClick={cycleTheme} className={buttonClass}>
            Board: {boardThemes[boardTheme].name}
          </button>
          <button type="button" onClick={() => setIsDark((d) => !d)} className={buttonClass}>
            {isDark ? 'Light UI' : 'Dark UI'}
          </button>
          <button type="button" onClick={toggleFullscreen} className={buttonClass}>
            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>
        </div>
      </header>

      {/* Scoreboard */}
      <div className="flex-none px-8 py-3 flex justify-center items-center border-b border-primary/20 dark:border-on-primary/20 bg-white/50 dark:bg-black/50 backdrop-blur-sm">
        <div className="flex items-center gap-12 font-label-mono uppercase tracking-wider text-[10px] text-primary dark:text-on-primary">
          <div
            className={`flex items-center gap-4 transition-all ${
              gameState.currentPlayer === 1 ? 'opacity-100 font-bold scale-110' : 'opacity-50'
            }`}
          >
            <div
              className={`w-3 h-3 rounded-full ${
                gameState.player1Color === 'white'
                  ? 'bg-[#f5f0e6] border border-black/20'
                  : gameState.player1Color === 'black'
                    ? 'bg-[#1a1a1a] border border-white/20'
                    : 'bg-gray-500'
              }`}
            />
            <span>Player 1: {gameState.player1Score}</span>
          </div>

          <div className="w-px h-6 bg-primary/20 dark:bg-on-primary/20" />

          <div
            className={`flex items-center gap-4 transition-all ${
              gameState.currentPlayer === 2 ? 'opacity-100 font-bold scale-110' : 'opacity-50'
            }`}
          >
            <span>Player 2: {gameState.player2Score}</span>
            <div
              className={`w-3 h-3 rounded-full ${
                gameState.player1Color === 'white'
                  ? 'bg-[#1a1a1a] border border-white/20'
                  : gameState.player1Color === 'black'
                    ? 'bg-[#f5f0e6] border border-black/20'
                    : 'bg-gray-500'
              }`}
            />
          </div>
        </div>
      </div>

      {/* 3D Game Canvas */}
      <div className="flex-1 relative w-full h-full min-h-0 bg-transparent overflow-hidden">
        <div className="absolute inset-0">
          <GameScene
            gameState={gameState}
            setGameState={setGameState}
            onPowerChange={handlePowerChange}
            boardTheme={boardTheme}
          />
        </div>

        {/* Winner Overlay */}
        {gameState.winner && (
          <div className="absolute inset-0 bg-white/80 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center z-50">
            <div className="text-center font-label-mono text-primary dark:text-on-primary border border-primary dark:border-on-primary p-8 shadow-[8px_8px_0px_0px_rgba(0,0,0,0.8)] dark:shadow-[8px_8px_0px_0px_rgba(255,255,255,0.1)] bg-white dark:bg-black">
              <h2 className="text-2xl font-bold uppercase tracking-widest mb-4">
                Player {gameState.winner} Wins!
              </h2>
              <p className="mb-6 uppercase text-[10px]">
                Final Score: {gameState.player1Score} - {gameState.player2Score}
              </p>
              <button type="button" onClick={handleNewGame} className={buttonClass}>
                Play Again
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Status & Power Bar */}
      <footer className="flex-none relative px-8 py-4 border-t border-primary/20 dark:border-on-primary/20 bg-white/90 dark:bg-black/90 text-primary dark:text-on-primary font-label-mono uppercase tracking-wider text-[10px] min-h-[64px] flex items-center justify-center">
        <div className="flex flex-wrap justify-center items-center text-center gap-4">
          {gameState.gamePhase === 'placement' && (
            <p className="opacity-90 font-bold">
              {isAiming
                ? 'Release to shoot!'
                : `Player ${gameState.currentPlayer}'s turn - Drag sideways to place, back to aim`}
            </p>
          )}
          {(gameState.gamePhase === 'shooting' || gameState.gamePhase === 'waiting') && (
            <p className="animate-pulse opacity-70">Waiting for pieces to stop...</p>
          )}

          {gameState.lastMessage && gameState.gamePhase === 'placement' && (
            <p
              className={`px-4 py-1 border ${
                gameState.lastMessage.includes('Foul') || gameState.lastMessage.includes('Failed')
                  ? 'border-red-500 text-red-500 bg-red-500/10'
                  : 'border-green-500 text-green-500 bg-green-500/10'
              }`}
            >
              {gameState.lastMessage}
            </p>
          )}
          {gameState.pendingQueenCover && !gameState.queenCovered && gameState.gamePhase === 'placement' && (
            <p className="px-4 py-1 border border-yellow-500 text-yellow-500 bg-yellow-500/10 animate-pulse">
              Queen needs covering!
            </p>
          )}
        </div>

        <div className="absolute right-8 top-0 bottom-0 hidden sm:flex justify-end items-center gap-4">
          {isAiming && gameState.gamePhase === 'aiming' ? (
            <>
              <span className="opacity-80">Power: {Math.round(power * 100)}%</span>
              <div className="w-32 h-2 border border-primary/50 dark:border-on-primary/50 relative overflow-hidden">
                <div
                  className="absolute top-0 bottom-0 left-0 transition-all duration-75"
                  style={{
                    width: `${power * 100}%`,
                    backgroundColor:
                      power < 0.3 ? '#22c55e' : power < 0.6 ? '#eab308' : power < 0.85 ? '#f97316' : '#ef4444',
                  }}
                />
              </div>
            </>
          ) : (
            <span className="opacity-30">Waiting...</span>
          )}
        </div>
      </footer>
    </div>
  );
};
