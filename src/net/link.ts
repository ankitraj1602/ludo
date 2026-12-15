// The app's connection to a table on the game server.
//
// One WebSocket per table. The app says who it is, then the two sides talk in
// the messages of table/protocol.ts until the player leaves or the connection
// drops. A dropped connection is not repaired here: the app opens a new one to
// the same table (see online/client.ts), and the server gives the player their
// seat back.

import { CLOSE, type ClientMsg, type FaceId, PING, PONG, PROTOCOL, type ServerMsg } from '../table/protocol';

const configured = (import.meta.env.VITE_SERVER_URL as string | undefined)?.replace(/\/+$/, '');

/**
 * Where the game server is, or null if this build has none. During development
 * it is the one `npm run server` starts on this computer. A released app
 * without a server must not offer online play it cannot deliver.
 */
export const SERVER: string | null = configured || (import.meta.env.DEV ? 'ws://localhost:8787' : null);

/** The app says it is still there this often, and gives the connection up after this long without an answer. */
const PING_MS = 5000;
const SILENCE_MS = 12000;
const CONNECT_MS = 8000;

/** Why a connection ended: the server was done with it, the player connected from somewhere else, or it just broke. */
export type Ended = 'done' | 'moved' | 'lost';

/** Who is connecting: the player's key, which the server knows them by, and the name the others see. */
export interface Who {
  key: string;
  name: string;
  /** The picture they chose for themselves, if they did. */
  face?: FaceId;
}

/** A connection to a table, as the rest of the app uses one. */
export interface Wire {
  onMessage: (msg: ServerMsg) => void;
  /** A voice note arrived: the one kind of frame that is not text. */
  onVoice: (frame: ArrayBuffer) => void;
  onClose: (why: Ended) => void;
  send(msg: ClientMsg): void;
  /** Send a voice note, as `packVoice` made it. */
  sendVoice(frame: Uint8Array<ArrayBuffer>): void;
  /** Hang up. With `bye` the table is told the player is leaving on purpose. */
  close(bye?: boolean): void;
}

/** The game server's address for plain requests, which is its address for connections with the other kind of scheme. */
export const HTTP_SERVER: string | null = SERVER ? SERVER.replace(/^ws/, 'http') : null;

export class Link implements Wire {
  onMessage: (msg: ServerMsg) => void = () => {};
  onVoice: (frame: ArrayBuffer) => void = () => {};
  onClose: (why: Ended) => void = () => {};
  private heard = Date.now();
  private beat = 0;
  private over = false;

  private constructor(private ws: WebSocket) {
    ws.binaryType = 'arraybuffer';
    ws.onmessage = (e) => {
      this.heard = Date.now();
      if (e.data instanceof ArrayBuffer) return void (this.over || this.onVoice(e.data));
      if (e.data === PONG || typeof e.data !== 'string') return;
      let msg: ServerMsg;
      try {
        msg = JSON.parse(e.data) as ServerMsg;
      } catch {
        return;
      }
      if (!this.over) this.onMessage(msg);
    };
    ws.onclose = (e) => this.end(e.code === CLOSE.done ? 'done' : e.code === CLOSE.moved ? 'moved' : 'lost');
    this.beat = window.setInterval(() => {
      // A phone that has lost its signal is not told so; the silence is how it finds out.
      if (Date.now() - this.heard > SILENCE_MS) {
        ws.close();
        return this.end('lost');
      }
      if (ws.readyState === WebSocket.OPEN) ws.send(PING);
    }, PING_MS);
  }

  /** Connect to a table and say who is there. `path` is the table's place on the server: `room/123456`, say. */
  static open(path: string, who: Who, timeoutMs = CONNECT_MS): Promise<Link> {
    return new Promise((resolve, reject) => {
      if (!SERVER) return reject(new Error('no server'));
      const ws = new WebSocket(`${SERVER}/${path}`);
      const timer = setTimeout(() => {
        ws.onopen = ws.onerror = ws.onclose = null;
        ws.close();
        reject(new Error('timeout'));
      }, timeoutMs);
      ws.onerror = ws.onclose = () => {
        clearTimeout(timer);
        reject(new Error('unreachable'));
      };
      ws.onopen = () => {
        clearTimeout(timer);
        ws.onerror = null;
        const link = new Link(ws);
        link.send({ t: 'hello', v: PROTOCOL, key: who.key, name: who.name, face: who.face });
        resolve(link);
      };
    });
  }

  send(msg: ClientMsg): void {
    if (!this.over && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  sendVoice(frame: Uint8Array<ArrayBuffer>): void {
    if (!this.over && this.ws.readyState === WebSocket.OPEN) this.ws.send(frame);
  }

  /**
   * Hang up. With `bye` the table is told the player is leaving on purpose;
   * without it, the table takes it as a connection that dropped, and keeps the
   * player's place for as long as it does for anyone.
   */
  close(bye = true): void {
    if (this.over) return;
    if (bye) this.send({ t: 'bye' });
    this.over = true;
    clearInterval(this.beat);
    this.ws.onclose = null;
    this.ws.close();
  }

  private end(why: Ended): void {
    if (this.over) return;
    this.over = true;
    clearInterval(this.beat);
    this.onClose(why);
  }
}
