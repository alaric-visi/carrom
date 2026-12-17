import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  isComputer,
  isOpponent,
  playsHere,
  speaker,
  viewpoint,
  type GameSettings,
} from './settings';

const versus: GameSettings = { ...DEFAULT_SETTINGS, mode: 'computer' };
const passAndPlay: GameSettings = { ...DEFAULT_SETTINGS, mode: 'pass-and-play' };
const onlineAs = (seat: 1 | 2): GameSettings => ({ ...DEFAULT_SETTINGS, mode: 'online', seat });

describe('who plays where', () => {
  it('plays the computer as player 2', () => {
    expect(isComputer(versus, 2)).toBe(true);
    expect(playsHere(versus, 1)).toBe(true);
    expect(playsHere(versus, 2)).toBe(false);
  });

  it('plays both players here when passing the device', () => {
    expect(playsHere(passAndPlay, 1)).toBe(true);
    expect(playsHere(passAndPlay, 2)).toBe(true);
    expect(isOpponent(passAndPlay, 2)).toBe(false);
  });

  it('plays only this device’s seat here online', () => {
    const settings = onlineAs(2);
    expect(playsHere(settings, 2)).toBe(true);
    expect(playsHere(settings, 1)).toBe(false);
    expect(isOpponent(settings, 1)).toBe(true);
    expect(isComputer(settings, 2)).toBe(false);
  });
});

describe('viewpoint', () => {
  it('turns the board for whoever shoots next when passing the device', () => {
    expect(viewpoint(passAndPlay, 2)).toBe(2);
    expect(viewpoint(passAndPlay, 2, true)).toBe(1);
  });

  it('always looks from player 1’s side against the computer', () => {
    expect(viewpoint(versus, 2)).toBe(1);
  });

  it('always looks from this device’s own seat online', () => {
    expect(viewpoint(onlineAs(2), 1)).toBe(2);
    expect(viewpoint(onlineAs(2), 2, true)).toBe(2);
  });
});

describe('speaker', () => {
  it('names players by number when passing the device', () => {
    expect(speaker(passAndPlay, 2)).toEqual({ who: 'player', number: 2 });
  });

  it('is you or the computer against the computer', () => {
    expect(speaker(versus, 1).who).toBe('you');
    expect(speaker(versus, 2).who).toBe('computer');
  });

  it('is you or your opponent online, whichever seat you have', () => {
    expect(speaker(onlineAs(2), 2).who).toBe('you');
    expect(speaker(onlineAs(2), 1).who).toBe('opponent');
  });
});
