import { otherPlayer, type Player, type Vec2 } from '../src/game/types';
import {
  newTable,
  nextBoard,
  playShot,
  snapshot,
  timeOut,
  type OnlineOptions,
  type Table,
} from '../src/online/engine';
import type {
  OverReason,
  PerSeat,
  PlayerInfo,
  Presence,
  ServerMessage,
} from '../src/online/protocol';
import type { RoomTiming } from './config';
import { sameToken } from './ids';
import type { Logger } from './log';
import { ratingChanges } from './rating';

/** A signed-in player, as a room needs them: for names, and for rated games. */
export interface SeatAccount {
  readonly id: number;
  readonly name: string;
  readonly rating: number;
  readonly games: number;
}

/** A rated match's result: each player's account and how far their rating moves. */
export interface RatedResult {
  readonly winner: { readonly id: number; readonly change: number };
  readonly loser: { readonly id: number; readonly change: number };
}

/** One player's connection, as a room sees it. */
export interface Peer {
  send(message: ServerMessage): void;
  /** Another connection has taken this seat back: end this one. */
  replaced(): void;
  /** The room and seat this connection plays in. The room keeps these up to date. */
  room: Room | null;
  seat: Player | null;
  /** Who's signed in on this connection, if anyone. */
  readonly account: SeatAccount | null;
}

export interface RoomDeps {
  readonly timing: RoomTiming;
  readonly log: Logger;
  readonly random: () => number;
  readonly now: () => number;
  readonly newToken: () => string;
  /** The room has closed: forget it. */
  readonly onClose: (room: Room) => void;
  /** A rated match ended: keep the new ratings. */
  readonly onRated?: (result: RatedResult) => void;
}

interface SeatState {
  readonly token: string;
  peer: Peer | null;
  /** Who sat down, if they were signed in. Their rating here follows rated matches in this room. */
  account: SeatAccount | null;
  /** Ready for the next board or a rematch. */
  ready: boolean;
  /** Runs out if a dropped connection doesn't come back in time. */
  away: ReturnType<typeof setTimeout> | null;
}

/**
 * A game between two players on their own devices. The room holds the only
 * true copy of the game: players send the shots they take, the room plays
 * each one out and tells both what happened. It keeps the shot clock, and
 * holds a seat for a while when a connection drops.
 */
export class Room {
  private readonly seats = new Map<Player, SeatState>();
  private table: Table | null = null;
  private clock: ReturnType<typeof setTimeout> | null = null;
  private clockEndsAt = 0;
  /** Closes a room left waiting: for a second player, or between boards. */
  private expiry: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private boards = 0;
  /** The match (by `table.game`) whose ratings have been settled, so none is counted twice. */
  private settledGame = -1;

  constructor(
    readonly code: string,
    /** Room codes in logs are hashed, so a log reader can't join. */
    readonly name: string,
    readonly options: OnlineOptions,
    private readonly deps: RoomDeps,
    /** Quick matches between two signed-in players change ratings; games with friends don't. */
    private readonly ratedRoom = false,
  ) {
    this.expireIn(deps.timing.waitingMs);
  }

  /** Connections in the room now. */
  get players(): number {
    let count = 0;
    for (const seat of this.seats.values()) if (seat.peer) count++;
    return count;
  }

  get started(): boolean {
    return this.table !== null;
  }

  /** Gives `peer` the free seat, starting the game once both are taken. False if there's none. */
  sit(peer: Peer): boolean {
    if (this.closed || this.seats.size >= 2) return false;
    const seat: Player = this.seats.has(1) ? 2 : 1;
    const token = this.deps.newToken();
    this.seats.set(seat, { token, peer, account: peer.account, ready: false, away: null });
    peer.room = this;
    peer.seat = seat;
    peer.send({ type: 'joined', room: this.code, seat, token, options: this.options });
    if (this.seats.size === 2) this.start();
    else peer.send({ type: 'waiting' });
    return true;
  }

  /** Gives a seat back to the connection holding its token. False if the token matches neither. */
  resume(token: string, peer: Peer): boolean {
    if (this.closed) return false;
    for (const [seat, state] of this.seats) {
      if (!sameToken(state.token, token)) continue;
      const previous = state.peer;
      if (previous && previous !== peer) {
        previous.room = null;
        previous.seat = null;
        previous.replaced();
      }
      if (state.away) clearTimeout(state.away);
      state.away = null;
      state.peer = peer;
      peer.room = this;
      peer.seat = seat;
      peer.send({
        type: 'joined',
        room: this.code,
        seat,
        token: state.token,
        options: this.options,
      });
      if (!this.table) {
        peer.send({ type: 'waiting' });
        this.expireIn(this.deps.timing.waitingMs);
        return true;
      }
      peer.send(this.tableMessage(seat, false));
      for (const [other, { ready }] of this.seats)
        if (ready) peer.send({ type: 'ready', seat: other });
      this.sendTo(otherPlayer(seat), { type: 'opponent', status: 'here' });
      this.deps.log.info('seat.resumed', { room: this.name, seat });
      return true;
    }
    return false;
  }

  takeShot(seat: Player, turn: number, x: number, pull: Vec2): void {
    const table = this.table;
    if (!table) {
      this.sendTo(seat, { type: 'error', code: 'not-now' });
      return;
    }
    const played = playShot(table, seat, turn, x, pull);
    if (!played.ok) {
      // Put the player's device right: it may have missed a time-out.
      this.sendTo(seat, { type: 'error', code: played.error });
      this.sendTo(seat, this.tableMessage(seat, false));
      this.deps.log.debug('shot.refused', { room: this.name, seat, reason: played.error });
      return;
    }
    const { shot } = played;
    if (table.result) this.endBoard();
    else this.startClock(shot.seconds);
    this.broadcast({
      type: 'shot',
      by: seat,
      turn: shot.turn,
      x: shot.x,
      pull: shot.pull,
      pocketed: shot.pocketed,
      seconds: shot.seconds,
      outcome: shot.outcome,
      table: snapshot(table),
      clock: this.clockLeft(),
    });
    if (table.match.winner) this.settleRatings(table.match.winner);
  }

  /** Whether this match changes ratings: a quick match between two different signed-in players. */
  get rated(): boolean {
    const one = this.seats.get(1)?.account;
    const two = this.seats.get(2)?.account;
    return this.ratedRoom && !!one && !!two && one.id !== two.id;
  }

  /** A player is ready for the next board (or a rematch); both being ready starts it. */
  ready(seat: Player): void {
    const table = this.table;
    const state = this.seats.get(seat);
    if (!table?.result || !state) {
      this.sendTo(seat, { type: 'error', code: 'not-now' });
      return;
    }
    if (state.ready) return;
    state.ready = true;
    this.broadcast({ type: 'ready', seat });
    if (![...this.seats.values()].every((each) => each.ready)) return;

    for (const each of this.seats.values()) each.ready = false;
    if (table.match.winner) {
      this.table = newTable(this.options, this.deps.random, table);
      this.deps.log.info('match.rematch', { room: this.name });
    } else {
      nextBoard(table);
    }
    this.clearExpiry();
    this.startClock(0);
    for (const each of [1, 2] as const) this.sendTo(each, this.tableMessage(each, true));
  }

  /** A player leaves. Mid-match, the other wins. */
  leave(seat: Player): void {
    if (!this.table) {
      this.close('left');
      return;
    }
    this.finish(seat, this.matchOver() ? 'left' : 'forfeit');
  }

  /** A player's connection dropped. Their seat is held for a while. */
  disconnect(seat: Player, peer: Peer): void {
    const state = this.seats.get(seat);
    // A connection replaced by a newer one doesn't count.
    if (!state || state.peer !== peer) return;
    state.peer = null;
    const { awayGraceMs } = this.deps.timing;
    state.away = setTimeout(() => {
      state.away = null;
      if (!this.table || this.players === 0) this.close('abandoned');
      else this.finish(seat, this.matchOver() ? 'left' : 'abandoned');
    }, awayGraceMs);
    if (this.table)
      this.sendTo(otherPlayer(seat), { type: 'opponent', status: 'away', graceMs: awayGraceMs });
    this.deps.log.info('seat.away', { room: this.name, seat });
  }

  /** Ends the room for everyone: when the server shuts down, or the room has sat idle. */
  close(reason: OverReason): void {
    if (this.closed) return;
    this.closed = true;
    this.stopClock();
    this.clearExpiry();
    for (const state of this.seats.values()) {
      if (state.away) clearTimeout(state.away);
      if (state.peer) {
        state.peer.room = null;
        state.peer.seat = null;
      }
    }
    this.deps.log.info('room.closed', { room: this.name, reason, boards: this.boards });
    this.deps.onClose(this);
  }

  private start(): void {
    this.clearExpiry();
    this.table = newTable(this.options, this.deps.random);
    this.startClock(0);
    for (const seat of [1, 2] as const) this.sendTo(seat, this.tableMessage(seat, true));
    this.deps.log.info('match.started', {
      room: this.name,
      rules: this.options.rules,
      target: this.options.target,
      clock: this.options.shotClock,
      rated: this.rated,
    });
  }

  /** `seat` leaves or doesn't come back: tell the other player, then close. */
  private finish(seat: Player, reason: 'forfeit' | 'abandoned' | 'left'): void {
    const other = otherPlayer(seat);
    // Leaving mid-match loses it, rated or not.
    if (reason !== 'left') this.settleRatings(other);
    this.sendTo(other, { type: 'over', reason, winner: reason === 'left' ? null : other });
    this.close(reason);
  }

  /**
   * A rated match is won: works out both new ratings, tells both players,
   * and hands the result on to be kept. Once per match.
   */
  private settleRatings(winner: Player): void {
    const game = this.table?.game ?? -1;
    if (!this.rated || this.settledGame === game) return;
    this.settledGame = game;
    const winning = this.seats.get(winner);
    const losing = this.seats.get(otherPlayer(winner));
    if (!winning?.account || !losing?.account) return;
    const before = { 1: this.ratingOf(1), 2: this.ratingOf(2) };
    const changes = ratingChanges(winning.account, losing.account);
    this.deps.onRated?.({
      winner: { id: winning.account.id, change: changes.winner },
      loser: { id: losing.account.id, change: changes.loser },
    });
    const played = (account: SeatAccount, change: number): SeatAccount => ({
      ...account,
      rating: Math.max(100, account.rating + change),
      games: account.games + 1,
    });
    winning.account = played(winning.account, changes.winner);
    losing.account = played(losing.account, changes.loser);
    this.broadcast({
      type: 'rated',
      changes: {
        1: { before: before[1], after: this.ratingOf(1) },
        2: { before: before[2], after: this.ratingOf(2) },
      },
    });
    this.deps.log.info('match.rated', { room: this.name });
  }

  private ratingOf(seat: Player): number {
    return this.seats.get(seat)?.account?.rating ?? 0;
  }

  private playerInfo(seat: Player): PlayerInfo | null {
    const account = this.seats.get(seat)?.account;
    return account ? { name: account.name, rating: account.rating } : null;
  }

  private matchOver(): boolean {
    return this.table?.match.winner != null;
  }

  private endBoard(): void {
    this.stopClock();
    this.boards++;
    for (const state of this.seats.values()) state.ready = false;
    this.expireIn(this.deps.timing.betweenBoardsMs);
  }

  /** Starts the next turn's shot clock, once the last shot has had time to play out on screen. */
  private startClock(shotSeconds: number): void {
    this.stopClock();
    const { turnGraceMs, secondMs } = this.deps.timing;
    const ms = Math.round(shotSeconds * 1000) + turnGraceMs + this.options.shotClock * secondMs;
    this.clockEndsAt = this.deps.now() + ms;
    this.clock = setTimeout(() => {
      this.clock = null;
      this.clockOut();
    }, ms);
  }

  private stopClock(): void {
    if (this.clock) clearTimeout(this.clock);
    this.clock = null;
  }

  private clockOut(): void {
    const table = this.table;
    if (!table) return;
    const turn = table.turn;
    const outcome = timeOut(table);
    if (!outcome) return;
    if (table.result) this.endBoard();
    else this.startClock(0);
    this.broadcast({
      type: 'timeout',
      turn,
      outcome,
      table: snapshot(table),
      clock: this.clockLeft(),
    });
    if (table.match.winner) this.settleRatings(table.match.winner);
  }

  private clockLeft(): number | null {
    return this.clock ? Math.max(0, this.clockEndsAt - this.deps.now()) : null;
  }

  private expireIn(ms: number): void {
    this.clearExpiry();
    this.expiry = setTimeout(() => {
      this.expiry = null;
      for (const seat of [1, 2] as const) {
        this.sendTo(seat, { type: 'over', reason: 'closed', winner: null });
      }
      this.close('closed');
    }, ms);
  }

  private clearExpiry(): void {
    if (this.expiry) clearTimeout(this.expiry);
    this.expiry = null;
  }

  private tableMessage(seat: Player, start: boolean): ServerMessage {
    if (!this.table) throw new Error('The game has not started');
    const presence: Presence = this.seats.get(otherPlayer(seat))?.peer ? 'here' : 'away';
    const players: PerSeat<PlayerInfo | null> = { 1: this.playerInfo(1), 2: this.playerInfo(2) };
    return {
      type: 'table',
      table: snapshot(this.table),
      clock: this.clockLeft(),
      start,
      opponent: presence,
      players,
      rated: this.rated,
    };
  }

  private sendTo(seat: Player, message: ServerMessage): void {
    this.seats.get(seat)?.peer?.send(message);
  }

  private broadcast(message: ServerMessage): void {
    for (const state of this.seats.values()) state.peer?.send(message);
  }
}
