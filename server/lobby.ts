import { tidyOptions, type OnlineOptions } from '../src/online/engine';
import type { ClientMessage, ErrorCode } from '../src/online/protocol';
import type { RoomTiming } from './config';
import { logName, newRoomCode, newSeatToken, secureRandom } from './ids';
import type { Logger } from './log';
import { KeyedLimiter } from './rateLimit';
import { Room, type Peer, type RatedResult } from './room';

/** A connection, as the lobby sees it. */
export interface Client extends Peer {
  /** Its address, for per-address limits only. Never logged. */
  readonly ip: string;
  /** The options it's waiting for a quick match with, if it is. */
  queued: string | null;
}

export interface LobbyOptions {
  readonly timing: RoomTiming;
  readonly maxRooms: number;
  readonly log: Logger;
  readonly random?: () => number;
  readonly now?: () => number;
  readonly newCode?: () => string;
  readonly newToken?: () => string;
  /** A rated match ended. */
  readonly onRated?: (result: RatedResult) => void;
}

/**
 * Opening, joining and taking back a seat, per address: a burst of 20, then
 * one every 2 seconds. Generous, as many players can share one address (a
 * school, an office, a mobile network). Room codes can't be guessed, so this
 * only stops one address filling the server with rooms.
 */
const ENTRY_BURST = 20;
const ENTRY_PER_SECOND = 1 / 2;

const optionsKey = (options: OnlineOptions) =>
  `${options.rules}:${String(options.target)}:${String(options.shotClock)}`;

/**
 * Every room on the server, and players waiting for a quick match. Routes
 * each player's messages to their room.
 */
export class Lobby {
  private readonly rooms = new Map<string, Room>();
  /** One player waiting per set of options: the next to ask with the same options joins them. */
  private readonly queue = new Map<string, Client>();
  private readonly entries: KeyedLimiter;
  private readonly random: () => number;
  private readonly now: () => number;
  private readonly newCode: () => string;
  private readonly newToken: () => string;

  constructor(private readonly options: LobbyOptions) {
    this.random = options.random ?? secureRandom;
    this.now = options.now ?? Date.now;
    this.newCode = options.newCode ?? newRoomCode;
    this.newToken = options.newToken ?? newSeatToken;
    this.entries = new KeyedLimiter(ENTRY_BURST, ENTRY_PER_SECOND, this.now);
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  get playerCount(): number {
    let count = this.queue.size;
    for (const room of this.rooms.values()) count += room.players;
    return count;
  }

  handle(client: Client, message: ClientMessage): void {
    switch (message.type) {
      case 'ping':
        client.send({ type: 'pong' });
        return;
      case 'create':
      case 'quick':
      case 'join':
      case 'resume':
        this.enter(client, message);
        return;
      case 'shoot':
        if (client.room && client.seat) {
          client.room.takeShot(client.seat, message.turn, message.x, message.pull);
        } else this.refuse(client, 'not-now');
        return;
      case 'ready':
        if (client.room && client.seat) client.room.ready(client.seat);
        else this.refuse(client, 'not-now');
        return;
      case 'leave':
        this.unqueue(client);
        if (client.room && client.seat) client.room.leave(client.seat);
        return;
    }
  }

  /** The connection closed. */
  disconnect(client: Client): void {
    this.unqueue(client);
    if (client.room && client.seat) client.room.disconnect(client.seat, client);
  }

  /** Forgets idle rate-limit records. Call now and then. */
  sweep(): void {
    this.entries.sweep();
  }

  /** Closes every room, for a shutdown. */
  closeAll(): void {
    for (const room of [...this.rooms.values()]) room.close('closed');
    this.queue.clear();
  }

  private enter(
    client: Client,
    message: ClientMessage & { type: 'create' | 'quick' | 'join' | 'resume' },
  ) {
    if (client.room || client.queued) {
      this.refuse(client, 'not-now');
      return;
    }
    if (!this.entries.take(client.ip)) {
      this.refuse(client, 'rate-limited');
      this.options.log.warn('limit.entries');
      return;
    }
    switch (message.type) {
      case 'create': {
        const room = this.open(message.options, false);
        if (room) room.sit(client);
        else this.refuse(client, 'busy');
        return;
      }
      case 'quick':
        this.quickMatch(client, message.options);
        return;
      case 'join': {
        const room = this.rooms.get(message.room);
        if (!room) this.refuse(client, 'not-found');
        else if (!room.sit(client)) this.refuse(client, 'full');
        return;
      }
      case 'resume': {
        const room = this.rooms.get(message.room);
        if (!room?.resume(message.token, client)) this.refuse(client, 'not-found');
        return;
      }
    }
  }

  private quickMatch(client: Client, wanted: OnlineOptions): void {
    const options = tidyOptions(wanted);
    const key = optionsKey(options);
    const waiting = this.queue.get(key);
    if (!waiting) {
      this.queue.set(key, client);
      client.queued = key;
      client.send({ type: 'waiting' });
      return;
    }
    const room = this.open(options, true);
    if (!room) {
      this.refuse(client, 'busy');
      return;
    }
    this.unqueue(waiting);
    room.sit(waiting);
    room.sit(client);
  }

  private unqueue(client: Client): void {
    if (client.queued && this.queue.get(client.queued) === client) this.queue.delete(client.queued);
    client.queued = null;
  }

  /** Opens a room. `rated`: a quick match, which changes ratings if both players are signed in. */
  private open(options: OnlineOptions, rated: boolean): Room | null {
    if (this.rooms.size >= this.options.maxRooms) {
      this.options.log.warn('limit.rooms', { rooms: this.rooms.size });
      return null;
    }
    let code = this.newCode();
    while (this.rooms.has(code)) code = this.newCode();
    const room = new Room(
      code,
      logName(code),
      tidyOptions(options),
      {
        timing: this.options.timing,
        log: this.options.log,
        random: this.random,
        now: this.now,
        newToken: this.newToken,
        onClose: (closed) => this.rooms.delete(closed.code),
        onRated: this.options.onRated,
      },
      rated,
    );
    this.rooms.set(code, room);
    this.options.log.info('room.opened', { room: room.name, rooms: this.rooms.size });
    return room;
  }

  private refuse(client: Client, code: ErrorCode): void {
    client.send({ type: 'error', code });
  }
}
