import { useEffect, type RefObject } from 'react';
import { audio } from '../audio/audioEngine';
import { STRIKER_ID } from '../game/layout';
import { getBody } from '../game/physics/world';
import { isShot } from '../game/shot';
import { t } from '../i18n/i18n';
import { gameStore } from '../state/gameStore';
import { preferencesStore } from '../state/preferences';
import { playsHere, viewpoint } from '../state/settings';
import { announce } from '../state/announcer';
import { haptics } from './haptics';
import {
  CHARGE_RATE,
  START_AIM,
  aimFromPull,
  commandFor,
  powered,
  pullFor,
  turned,
  type KeyAim,
} from './keyboard';

/** Side of the board the camera is on: 1 behind player 1, -1 behind player 2. */
function side(): 1 | -1 {
  const { settings, board } = gameStore.getState();
  const fixed = preferencesStore.getState().camera === 'fixed';
  return viewpoint(settings, board.turn, fixed) === 1 ? 1 : -1;
}

function canPlay(): boolean {
  const { phase, paused, settings, board } = gameStore.getState();
  return (
    !paused &&
    (phase.kind === 'placing' || phase.kind === 'aiming') &&
    playsHere(settings, board.turn)
  );
}

/**
 * Plays the game from the keyboard: arrows place, A/D aim, hold Space for
 * power, Enter shoots, Escape cancels the aim or pauses. Keys count only
 * when nothing else has focus (the page, or the board itself), so Space
 * and Enter still press buttons.
 */
export function useKeyboardPlay(board: RefObject<HTMLElement | null>, onPause: () => void): void {
  useEffect(() => {
    let aim: KeyAim | null = null;
    let charging = false;
    let frame = 0;

    const forGame = (target: EventTarget | null) =>
      target === document.body ||
      target === document.documentElement ||
      (target instanceof Node && board.current?.contains(target) === true);

    const current = (): KeyAim => {
      if (aim) return aim;
      const { phase } = gameStore.getState();
      return phase.kind === 'aiming' ? aimFromPull(phase.pull, side()) : START_AIM;
    };
    const apply = (next: KeyAim) => {
      aim = next;
      gameStore.getState().aim(pullFor(next, side()));
    };

    const charge = (start: number) => {
      let last = start;
      const tick = (now: number) => {
        if (!charging || !aim || !canPlay()) return;
        apply(powered(aim, ((now - last) / 1000) * CHARGE_RATE));
        last = now;
        if (aim.power < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || !forGame(event.target)) return;
      // A dialog is open: its own keys (Escape to close it) win.
      if (document.querySelector('dialog[open]')) return;
      const command = commandFor(event.code, event.shiftKey);
      if (!command) return;
      const game = gameStore.getState();

      if (command.type === 'escape' || command.type === 'pause') {
        event.preventDefault();
        if (command.type === 'escape' && game.phase.kind === 'aiming') {
          game.cancelAim();
          aim = null;
        } else if (game.phase.kind === 'replaying' && game.phase.celebration) {
          game.skipReplay();
        } else {
          onPause();
        }
        return;
      }
      if (!canPlay()) return;
      event.preventDefault();
      audio.unlock();

      switch (command.type) {
        case 'slide': {
          const keep = game.phase.kind === 'aiming' ? current() : null;
          if (keep) game.cancelAim();
          const striker = getBody(game.world, STRIKER_ID);
          gameStore.getState().slideStriker(striker.x + command.by * side());
          if (keep) apply(keep);
          break;
        }
        case 'turn':
          apply(turned(current(), command.by));
          break;
        case 'power':
          apply(powered(current(), command.by));
          break;
        case 'charge':
          if (event.repeat) return;
          charging = true;
          apply({ ...current(), power: 0 });
          cancelAnimationFrame(frame);
          charge(performance.now());
          break;
        case 'shoot': {
          const { phase } = game;
          if (phase.kind !== 'aiming') return;
          if (!isShot(phase.pull)) {
            announce(t('keys.tooWeak'));
            return;
          }
          const power = game.shoot();
          aim = null;
          if (power > 0) {
            audio.strike(power);
            haptics.shot(power);
          }
          break;
        }
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        charging = false;
        cancelAnimationFrame(frame);
      }
    };

    // A keyboard aim belongs to one turn.
    const unsubscribe = gameStore.subscribe((state, previous) => {
      if (state.turnId !== previous.turnId || state.gameId !== previous.gameId) {
        aim = null;
        charging = false;
      }
      if (state.phase.kind !== 'aiming' && previous.phase.kind === 'aiming') aim = null;
    });

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      cancelAnimationFrame(frame);
      unsubscribe();
    };
  }, [board, onPause]);
}
