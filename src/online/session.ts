import { STRIKER_ID } from '../game/layout';
import { getBody } from '../game/physics/world';
import type { Player } from '../game/types';
import { t } from '../i18n/i18n';
import { announce } from '../state/announcer';
import { gameStore } from '../state/gameStore';
import {
  OFFLINE,
  onlineStore,
  ratingParams,
  type OnlineError,
  type OnlineState,
} from '../state/online';
import { playsHere } from '../state/settings';
import type { GameState } from '../state/types';
import { Connection, type ConnectionDeps } from './connection';
import { onlineSettings, type OnlineOptions } from './engine';
import type { ClientMessage, ErrorCode, ServerMessage } from './protocol';
import { TableSync } from './sync';

export type OnlineRequest =
  /** Open a room and share a link to it. */
  | { readonly kind: 'invite'; readonly options: OnlineOptions }
  /** Play anyone who picked the same options. */
  | { readonly kind: 'quick'; readonly options: OnlineOptions }
  /** Join a friend's room from their link. */
  | { readonly kind: 'join'; readonly room: string }
  /** Take this device's seat back after the page reloaded. */
  | { readonly kind: 'resume'; readonly room: string; readonly token: string };

/** What a device keeps to take its seat back after a reload: kept for the tab's life only. */
export interface SavedSeat {
  readonly room: string;
  readonly token: string;
}

export interface SessionDeps {
  /** The server's WebSocket address. */
  readonly url: string;
  readonly inviteLink: (room: string) => string;
  /** A shot from the other device was struck here, at this power. */
  readonly onStrike: (power: number) => void;
  /** Keeps the seat for a reload, or forgets it (null). */
  readonly save: (seat: SavedSeat | null) => void;
  readonly store?: typeof gameStore;
  readonly connection?: ConnectionDeps;
  readonly hidden?: () => boolean;
  readonly now?: () => number;
}

/** Errors that mean the game can't go on, and what to tell the player. */
const FATAL: Partial<Record<ErrorCode, OnlineError>> = {
  'not-found': 'not-found',
  full: 'full',
  busy: 'busy',
  'rate-limited': 'rate-limited',
  server: 'server',
};

/**
 * One online game, from asking for it to leaving it: the connection to the
 * server, this device's seat, and the screens' view of both.
 */
export class OnlineSession {
  private readonly connection: Connection;
  private readonly store: typeof gameStore;
  private readonly now: () => number;
  private sync: TableSync | null = null;
  private seat: Player | null = null;
  private options: OnlineOptions | null = null;
  private saved: SavedSeat | null = null;
  /** The match number on show, so a rematch starts afresh. */
  private game = -1;
  /** A shot taken while the connection was down, to send once it's back. */
  private unsent: ClientMessage | null = null;
  private ended = false;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly request: OnlineRequest,
    private readonly deps: SessionDeps,
  ) {
    this.store = deps.store ?? gameStore;
    this.now = deps.now ?? (() => performance.now());
    if (request.kind === 'resume') this.saved = { room: request.room, token: request.token };
    this.update({ ...OFFLINE, status: { kind: 'connecting', purpose: request.kind } });
    this.connection = new Connection(
      deps.url,
      {
        opened: () => {
          this.opened();
        },
        message: (message) => {
          this.receive(message);
        },
        dropped: () => {
          this.dropped();
        },
        failed: (reason) => {
          this.fail(reason);
        },
      },
      deps.connection,
    );
    this.unsubscribe = this.store.subscribe((state, previous) => {
      this.sendShot(state, previous);
    });
    this.connection.connect();
  }

  /** Ready for the next board, or a rematch. */
  ready(): void {
    if (this.connection.send({ type: 'ready' })) {
      this.update({ ready: { ...onlineStore.getState().ready, me: true } });
    }
  }

  /** Leaves the game. Mid-match, the opponent wins. */
  leave(): void {
    this.connection.send({ type: 'leave' });
    this.end();
    this.update(OFFLINE);
  }

  private opened(): void {
    if (this.saved) {
      this.connection.send({ type: 'resume', ...this.saved });
      if (this.unsent && this.connection.send(this.unsent)) this.unsent = null;
      return;
    }
    switch (this.request.kind) {
      case 'invite':
        this.connection.send({ type: 'create', options: this.request.options });
        return;
      case 'quick':
        this.connection.send({ type: 'quick', options: this.request.options });
        return;
      case 'join':
        this.connection.send({ type: 'join', room: this.request.room });
        return;
      case 'resume':
        return;
    }
  }

  private receive(message: ServerMessage): void {
    if (this.ended) return;
    switch (message.type) {
      case 'joined':
        this.seat = message.seat;
        this.options = message.options;
        this.saved = { room: message.room, token: message.token };
        this.deps.save(this.saved);
        this.update({ seat: message.seat });
        return;
      case 'waiting':
        this.update({
          status:
            this.request.kind === 'quick' && !this.saved
              ? { kind: 'searching' }
              : { kind: 'inviting', link: this.deps.inviteLink(this.saved?.room ?? '') },
        });
        return;
      case 'table':
        this.showTable(message);
        return;
      case 'shot':
      case 'timeout':
        this.update({
          clock: this.clockFor(message.table.turn, message.clock),
          ...(message.table.result ? { ready: { me: false, opponent: false } } : {}),
        });
        this.sync?.ruling(message);
        return;
      case 'opponent': {
        const here = message.status === 'here';
        const graceMs = message.graceMs ?? 0;
        this.update({ opponent: { here, until: here ? null : this.now() + graceMs } });
        announce(
          here
            ? t('online.opponentBack')
            : t('online.opponentAway', { seconds: Math.round(graceMs / 1000) }),
        );
        return;
      }
      case 'ready': {
        const mine = message.seat === this.seat;
        const ready = onlineStore.getState().ready;
        this.update({ ready: mine ? { ...ready, me: true } : { ...ready, opponent: true } });
        if (!mine) announce(t('online.opponentReady'));
        return;
      }
      case 'rated': {
        this.update({ ratings: message.changes });
        if (this.seat) announce(t('online.ratingChange', ratingParams(message.changes[this.seat])));
        return;
      }
      case 'over':
        this.end();
        this.update({ status: { kind: 'over', reason: message.reason, winner: message.winner } });
        return;
      case 'error':
        this.refused(message.code);
        return;
      case 'pong':
        return;
    }
  }

  private showTable(message: Extract<ServerMessage, { type: 'table' }>): void {
    if (!this.seat || !this.options) return;
    const settings = onlineSettings(this.options, this.seat);
    const fresh = message.table.game !== this.game;
    this.game = message.table.game;
    this.sync ??= new TableSync(this.store, {
      onStrike: this.deps.onStrike,
      hidden: this.deps.hidden ?? (() => document.visibilityState === 'hidden'),
    });
    this.sync.table(message, settings, fresh);
    const reconnected = onlineStore.getState().reconnecting;
    this.update({
      status: { kind: 'playing' },
      reconnecting: false,
      opponent: { here: message.opponent === 'here', until: null },
      clock: this.clockFor(message.table.turn, message.clock),
      players: message.players,
      rated: message.rated,
      ...(message.start ? { ready: { me: false, opponent: false }, ratings: null } : {}),
    });
    if (reconnected) announce(t('online.reconnected'));
  }

  private refused(code: ErrorCode): void {
    const playing = onlineStore.getState().status.kind === 'playing';
    // Taking a seat back failed: the room has gone.
    if (code === 'not-found' && (playing || this.saved)) {
      this.fail('lost');
      return;
    }
    const fatal = FATAL[code];
    // Refused shots and the like are followed by the table as it is, which puts this device right.
    if (fatal && !playing) this.fail(fatal);
  }

  private dropped(): void {
    if (onlineStore.getState().status.kind !== 'playing') return;
    this.update({ reconnecting: true });
    announce(t('online.reconnecting'));
  }

  private fail(error: OnlineError): void {
    this.end();
    this.update({ status: { kind: 'failed', error }, reconnecting: false });
  }

  /** Sends this player's shots to the server as they take them. */
  private sendShot(state: GameState, previous: GameState): void {
    const shot = state.lastShot;
    if (!shot || shot === previous.lastShot || state.phase.kind !== 'simulating') return;
    if (state.settings.mode !== 'online' || this.sync?.strikingFromServer) return;
    if (!playsHere(state.settings, state.board.turn)) return;
    const message: ClientMessage = {
      type: 'shoot',
      turn: state.turnId,
      x: getBody(shot.before, STRIKER_ID).x,
      pull: shot.pull,
    };
    if (!this.connection.send(message)) this.unsent = message;
  }

  private clockFor(turn: number, clock: number | null): OnlineState['clock'] {
    return clock === null ? null : { turn, endsAt: this.now() + clock };
  }

  private end(): void {
    if (this.ended) return;
    this.ended = true;
    this.connection.close();
    this.sync?.stop();
    this.unsubscribe();
    this.deps.save(null);
  }

  private update(changes: Partial<OnlineState>): void {
    if (this.ended && changes.status?.kind === 'playing') return;
    onlineStore.setState(changes);
  }
}

let current: OnlineSession | null = null;

/** Starts an online game, ending any other. */
export function startOnline(request: OnlineRequest, deps: SessionDeps): void {
  current?.leave();
  current = new OnlineSession(request, deps);
}

export function readyOnline(): void {
  current?.ready();
}

export function leaveOnline(): void {
  current?.leave();
  current = null;
}
