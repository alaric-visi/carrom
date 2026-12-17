import { describe, expect, it } from 'vitest';
import { MAX_PULL, STRIKER_MAX_X } from '../game/constants';
import { newTable, playShot, snapshot, timeOut, type OnlineOptions } from './engine';
import {
  MAX_CLIENT_MESSAGE,
  MAX_SERVER_MESSAGE,
  PROTOCOL_VERSION,
  decodeClientMessage,
  decodeServerMessage,
  encode,
  versionedUrl,
  type ClientMessage,
  type ServerMessage,
} from './protocol';

const OPTIONS: OnlineOptions = { rules: 'standard', target: 25, shotClock: 30 };
const ROOM = 'A'.repeat(21) + '_';
const TOKEN = 'b'.repeat(42) + '-';

const raw = (value: unknown) => JSON.stringify(value);

describe('messages from the game', () => {
  it.each<ClientMessage>([
    { type: 'create', options: OPTIONS },
    { type: 'quick', options: { rules: 'casual', target: null, shotClock: 15 } },
    { type: 'join', room: ROOM },
    { type: 'resume', room: ROOM, token: TOKEN },
    { type: 'shoot', turn: 12, x: -STRIKER_MAX_X, pull: { x: 0.2, z: -MAX_PULL } },
    { type: 'ready' },
    { type: 'leave' },
    { type: 'ping' },
  ])('reads back $type exactly as sent', (message) => {
    expect(decodeClientMessage(encode(message))).toEqual(message);
  });

  it.each([
    ['not JSON', '{type: ping}'],
    ['not an object', raw('ping')],
    ['an unknown type', raw({ type: 'cheat' })],
    ['an extra field', raw({ type: 'ping', admin: true })],
    ['a missing field', raw({ type: 'join' })],
    ['a short room code', raw({ type: 'join', room: 'abc' })],
    ['a room code with other characters', raw({ type: 'join', room: `${'A'.repeat(21)}/` })],
    ['a short token', raw({ type: 'resume', room: ROOM, token: 'x' })],
    ['an unknown rule set', raw({ type: 'create', options: { ...OPTIONS, rules: 'house' } })],
    ['an unknown match length', raw({ type: 'create', options: { ...OPTIONS, target: 100 } })],
    ['an unknown clock', raw({ type: 'quick', options: { ...OPTIONS, shotClock: 600 } })],
    [
      'a striker off the board',
      raw({ type: 'shoot', turn: 0, x: STRIKER_MAX_X + 1, pull: { x: 0, z: -1 } }),
    ],
    ['too long a pull', raw({ type: 'shoot', turn: 0, x: 0, pull: { x: 0, z: -MAX_PULL * 2 } })],
    ['a fractional turn', raw({ type: 'shoot', turn: 1.5, x: 0, pull: { x: 0, z: -1 } })],
    ['a negative turn', raw({ type: 'shoot', turn: -1, x: 0, pull: { x: 0, z: -1 } })],
    ['a number as a string', raw({ type: 'shoot', turn: '1', x: 0, pull: { x: 0, z: -1 } })],
    ['a pull that is not a number', '{"type":"shoot","turn":0,"x":0,"pull":{"x":0,"z":NaN}}'],
    ['a pull too big to be a number', '{"type":"shoot","turn":0,"x":0,"pull":{"x":0,"z":1e999}}'],
    ['a prototype key', '{"type":"ping","__proto__":{"admin":true}}'],
  ])('drops a message with %s', (_, message) => {
    expect(decodeClientMessage(message)).toBeNull();
  });

  it('drops anything longer than a message can be', () => {
    const padded = `{"type":"ping"}${' '.repeat(MAX_CLIENT_MESSAGE)}`;
    expect(decodeClientMessage(padded)).toBeNull();
  });
});

describe('messages from the server', () => {
  const table = newTable(OPTIONS, () => 0.5);
  const start = snapshot(table);
  const up = table.board.turn === 1 ? -1 : 1;
  const played = playShot(table, table.board.turn, 0, 0, { x: 0, z: MAX_PULL * up });
  if (!played.ok) throw new Error(played.error);
  const afterShot = snapshot(table);
  const timedOut = timeOut(table);
  if (!timedOut) throw new Error('No time-out');

  it.each<ServerMessage>([
    { type: 'joined', room: ROOM, seat: 2, token: TOKEN, options: OPTIONS },
    { type: 'waiting' },
    {
      type: 'table',
      table: start,
      clock: 32_500,
      start: true,
      opponent: 'here',
      players: { 1: { name: 'Brisk Heron 42', rating: 1216 }, 2: null },
      rated: false,
    },
    {
      type: 'table',
      table: start,
      clock: null,
      start: false,
      opponent: 'away',
      players: { 1: null, 2: null },
      rated: false,
    },
    {
      type: 'shot',
      by: played.shot.by,
      turn: played.shot.turn,
      x: played.shot.x,
      pull: played.shot.pull,
      pocketed: played.shot.pocketed,
      seconds: played.shot.seconds,
      outcome: played.shot.outcome,
      table: afterShot,
      clock: 31_000,
    },
    { type: 'timeout', turn: 1, outcome: timedOut, table: snapshot(table), clock: 30_000 },
    { type: 'opponent', status: 'away', graceMs: 60_000 },
    { type: 'opponent', status: 'here' },
    { type: 'ready', seat: 1 },
    {
      type: 'rated',
      changes: { 1: { before: 1200, after: 1216 }, 2: { before: 1300, after: 1284 } },
    },
    { type: 'over', reason: 'forfeit', winner: 1 },
    { type: 'over', reason: 'closed', winner: null },
    { type: 'error', code: 'stale' },
    { type: 'pong' },
  ])('reads back $type exactly as sent', (message) => {
    const sent = encode(message);
    expect(sent.length).toBeLessThan(MAX_SERVER_MESSAGE);
    expect(decodeServerMessage(sent)).toEqual(message);
  });

  it('drops a table with a piece off the board', () => {
    const pieces = start.pieces.map((piece, index) => (index === 0 ? { ...piece, x: 99 } : piece));
    const message = {
      type: 'table',
      table: { ...start, pieces },
      clock: 0,
      start: false,
      opponent: 'here',
    };
    expect(decodeServerMessage(raw(message))).toBeNull();
  });

  it('drops a table with a piece missing', () => {
    const message = {
      type: 'table',
      table: { ...start, pieces: start.pieces.slice(1) },
      clock: 0,
      start: false,
      opponent: 'here',
    };
    expect(decodeServerMessage(raw(message))).toBeNull();
  });

  it('drops an error it does not know', () => {
    expect(decodeServerMessage(raw({ type: 'error', code: 'teapot' }))).toBeNull();
  });

  it('drops anything longer than a message can be', () => {
    expect(decodeServerMessage(`{"type":"pong"}${' '.repeat(MAX_SERVER_MESSAGE)}`)).toBeNull();
  });
});

describe('versionedUrl', () => {
  it('asks the server for this version of the messages', () => {
    expect(versionedUrl('wss://play.example.com/play')).toBe(
      `wss://play.example.com/play?v=${String(PROTOCOL_VERSION)}`,
    );
  });

  it('keeps anything else in the address', () => {
    expect(
      new URL(versionedUrl('ws://localhost:8787/play?region=eu')).searchParams.get('region'),
    ).toBe('eu');
  });
});
