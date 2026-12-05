// Online rooms without a game server. Players connect to each other directly
// over WebRTC; the only shared infrastructure is a signalling broker that
// introduces the peers (the free PeerJS cloud by default). The host's device
// runs the rules engine and is the single source of truth for the room.

import { Peer, type DataConnection } from 'peerjs';
import type { Action, GameEvent, GameState, ModeId } from '../engine/game';

const PREFIX = 'ludonova1-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alikes (0/O, 1/I/L)

export interface PublicSeat {
  seat: number;
  name: string;
  kind: 'human' | 'bot';
  /** For a bot: its cast id and its level. */
  bot?: string;
  level?: string;
}

export interface LobbyInfo {
  mode: ModeId;
  count: number;
  teams: boolean;
  names: string[];
}

export type HostMsg =
  | { t: 'lobby'; lobby: LobbyInfo }
  | { t: 'start'; seats: PublicSeat[]; state: GameState; you: number; commit: string }
  | { t: 'update'; events: GameEvent[]; state: GameState }
  | { t: 'reveal'; seed: number; salt: string }
  | { t: 'emote'; seat: number; emoji: string }
  | { t: 'away'; seat: number }
  | { t: 'full' };

export type GuestMsg =
  | { t: 'hello'; name: string }
  | { t: 'act'; action: Action }
  | { t: 'emote'; emoji: string };

export const cleanCode = (raw: string): string =>
  raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

export const cleanName = (raw: unknown): string =>
  String(raw ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 14) || 'Player';

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

function describe(err: unknown): string {
  const type = (err as { type?: string })?.type;
  if (type === 'peer-unavailable') return 'Room not found. Check the code and that the host is still in the lobby.';
  if (type === 'network' || type === 'server-error' || type === 'socket-error') return 'Could not reach the matchmaking service. Check your connection.';
  if (type === 'browser-incompatible') return 'This browser does not support peer-to-peer play.';
  return 'Connection failed. Please try again.';
}

export class HostRoom {
  onJoin: (id: string, name: string) => void = () => {};
  onLeave: (id: string) => void = () => {};
  onMessage: (id: string, msg: GuestMsg) => void = () => {};
  private conns = new Map<string, DataConnection>();

  private constructor(readonly code: string, private peer: Peer) {
    peer.on('connection', (conn) => {
      conn.on('data', (data) => {
        const msg = data as GuestMsg;
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'hello') {
          if (this.conns.has(conn.peer)) return;
          this.conns.set(conn.peer, conn);
          this.onJoin(conn.peer, cleanName(msg.name));
        } else if (this.conns.has(conn.peer)) {
          this.onMessage(conn.peer, msg);
        }
      });
      const gone = () => {
        if (this.conns.delete(conn.peer)) this.onLeave(conn.peer);
      };
      conn.on('close', gone);
      conn.on('error', gone);
    });
    // The broker link is only needed to accept new players; reconnect quietly if it drops.
    peer.on('disconnected', () => {
      if (!peer.destroyed) peer.reconnect();
    });
  }

  static create(attempt = 0): Promise<HostRoom> {
    return new Promise((resolve, reject) => {
      const code = randomCode();
      const peer = new Peer(PREFIX + code);
      peer.once('open', () => resolve(new HostRoom(code, peer)));
      peer.once('error', (err) => {
        peer.destroy();
        if ((err as { type?: string }).type === 'unavailable-id' && attempt < 3) resolve(HostRoom.create(attempt + 1));
        else reject(new Error(describe(err)));
      });
    });
  }

  send(id: string, msg: HostMsg): void {
    const conn = this.conns.get(id);
    if (conn?.open) conn.send(msg);
  }

  broadcast(msg: HostMsg): void {
    for (const id of this.conns.keys()) this.send(id, msg);
  }

  kick(id: string): void {
    const conn = this.conns.get(id);
    this.conns.delete(id);
    setTimeout(() => conn?.close(), 300);
  }

  close(): void {
    this.onLeave = () => {};
    this.peer.destroy();
  }
}

export class GuestRoom {
  onMessage: (msg: HostMsg) => void = () => {};
  onClose: () => void = () => {};

  private constructor(readonly code: string, private peer: Peer, private conn: DataConnection) {
    conn.on('data', (data) => this.onMessage(data as HostMsg));
    conn.on('close', () => this.onClose());
    conn.on('error', () => this.onClose());
  }

  static join(code: string, name: string): Promise<GuestRoom> {
    return new Promise((resolve, reject) => {
      const peer = new Peer();
      const fail = (err: unknown) => {
        peer.destroy();
        reject(new Error(describe(err)));
      };
      const timer = setTimeout(() => fail({ type: 'peer-unavailable' }), 15000);
      peer.once('error', (err) => {
        clearTimeout(timer);
        fail(err);
      });
      peer.once('open', () => {
        const conn = peer.connect(PREFIX + code, { reliable: true });
        conn.once('open', () => {
          clearTimeout(timer);
          const room = new GuestRoom(code, peer, conn);
          conn.send({ t: 'hello', name } satisfies GuestMsg);
          resolve(room);
        });
      });
    });
  }

  send(msg: GuestMsg): void {
    if (this.conn.open) this.conn.send(msg);
  }

  close(): void {
    this.onClose = () => {};
    this.peer.destroy();
  }
}
