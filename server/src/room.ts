// One table as a Durable Object: the connections of the people at it, around
// the table logic in src/table/table.ts, which decides everything.
//
// What this file is for is cost. A game server is paid for the time it is
// awake and for what it writes, and a game of Ludo is mostly people thinking.
// So:
//
//   The object sleeps between messages. Connections are accepted in the way
//   that lets Cloudflare keep them open while the object itself is not
//   running (WebSocket hibernation), and the heartbeat is answered without
//   waking it.
//
//   A move is not written to storage. Everything the table knows is a few
//   kilobytes, and after every change that is attached to the open
//   connections, which Cloudflare keeps for free while the object sleeps. It is
//   written to storage only when the game starts, about once a minute after
//   that, and when the last person disconnects: enough to lose at most a
//   minute of a game if the server is restarted under it.
//
//   No clock runs. The phones say when something is due (see `tick` in the
//   protocol). The only alarm ever set is for a game nobody is connected to.

import { DurableObject } from 'cloudflare:workers';
import { createHash } from 'node:crypto';
import { newId } from '../../src/matchmaking/protocol';
import { CLOSE, type GroupWire, PING, PONG, type ServerMsg, type Tally } from '../../src/table/protocol';
import { type Deps, type Effect, type Output, recordGame, type Snapshot, Table, upsertGroup } from '../../src/table/table';
import { type Env, matchmaker, PASS_HEADER, type Pass } from './shared';

/** What rides along with each connection while the object sleeps. */
interface Attachment {
  /** The name the table knows the connection by. */
  id: string;
  ticket?: string;
  /** The table as it stood after the last change. Every connection carries a copy; the newest one counts. */
  snap?: Snapshot | null;
}

/** No message the app sends is anywhere near this long. */
const MAX_MESSAGE = 2048;
/** More connections than a table has any use for are turned away. */
const MAX_SOCKETS = 16;
const TABLE = 'table';
const GROUP = 'group';

const deps: Deps = {
  hash: (text) => createHash('sha256').update(text).digest('hex'),
  random: Math.random,
  secret: () => ({
    seed: crypto.getRandomValues(new Uint32Array(1))[0],
    salt: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''),
  }),
};

const attached = (ws: WebSocket): Attachment => (ws.deserializeAttachment() as Attachment | null) ?? { id: '' };

const UPSERT = `
  INSERT INTO records (pid, board, games, wins, streak, best, updated) VALUES (?1, ?2, 1, ?3, ?3, ?3, ?4)
  ON CONFLICT (pid, board) DO UPDATE SET
    games = games + 1,
    wins = wins + ?3,
    streak = CASE WHEN ?3 = 1 THEN streak + 1 ELSE 0 END,
    best = MAX(best, CASE WHEN ?3 = 1 THEN streak + 1 ELSE 0 END),
    updated = ?4
  RETURNING games, wins, streak, best`;

export class TableRoom extends DurableObject<Env> {
  private table: Table | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  /** The table: still in memory if the object stayed awake, else rebuilt from what the connections carry, else from storage. */
  private async wake(): Promise<Table> {
    if (this.table) return this.table;
    const sockets = this.ctx.getWebSockets();
    let snap: Snapshot | null = null;
    for (const ws of sockets) {
      const copy = attached(ws).snap;
      if (copy && (!snap || copy.n > snap.n)) snap = copy;
    }
    snap ??= (await this.ctx.storage.get<Snapshot>(TABLE)) ?? null;
    // Another event may have built the table while storage was being read.
    if (this.table) return this.table;
    const table = (this.table = new Table(deps, snap));
    // Anyone the stored table remembers who is not connected now dropped out while nobody was looking.
    if (snap)
      await this.settle(
        table.reconcile(
          sockets.map((ws) => attached(ws).id),
          Date.now(),
        ),
      );
    return table;
  }

  /** Give every open connection the table as it stands, to keep while the object sleeps. */
  private carry(except?: WebSocket): void {
    const snap = this.table?.snapshot() ?? null;
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const { id, ticket } = attached(ws);
      try {
        ws.serializeAttachment({ id, ticket, snap } satisfies Attachment);
      } catch {
        /* a connection that is closing takes nothing more */
      }
    }
  }

  /** Do what the table asked: send, remember, and whatever else there is. */
  private async settle(out: Output, except?: WebSocket): Promise<void> {
    const sockets = new Map(this.ctx.getWebSockets().map((ws) => [attached(ws).id, ws]));
    const send = (to: string, msg: ServerMsg): void => {
      try {
        sockets.get(to)?.send(JSON.stringify(msg));
      } catch {
        /* gone; its close is on the way */
      }
    };
    for (const { to, msg } of out.sends) send(to, msg);
    // Before anything that waits: from here on another message may come in.
    this.carry(except);
    for (const effect of out.effects) {
      try {
        await this.effect(effect, send);
      } catch (err) {
        // A record or a score that could not be written must not stop the game.
        console.error(`effect ${effect.type} failed`, err);
      }
    }
    for (const { conn, code } of out.closes) {
      try {
        sockets.get(conn)?.close(code, 'done');
      } catch {
        /* already closed */
      }
    }
  }

  private async effect(effect: Effect, send: (to: string, msg: ServerMsg) => void): Promise<void> {
    const { storage } = this.ctx;
    const table = this.table!;
    switch (effect.type) {
      case 'save': {
        const snap = table.snapshot();
        if (snap) await storage.put(TABLE, snap);
        break;
      }
      case 'clear':
        await storage.delete(TABLE);
        await storage.deleteAlarm();
        break;
      case 'wake':
        await storage.setAlarm(effect.at);
        break;
      case 'groupSave':
        await storage.put(GROUP, effect.group);
        break;
      // What comes back from another object has lost the exact type it had; it is the group all the same.
      case 'groupOpen': {
        const group = (await this.groupRoom(effect.group.id).groupOpen(effect.group)) as unknown as GroupWire;
        await this.settle(table.groupKnown(group, Date.now()));
        break;
      }
      case 'groupResult': {
        const group = (await this.groupRoom(effect.group.id).groupRecord(
          effect.group,
          effect.played,
          effect.winners,
        )) as unknown as GroupWire;
        await this.settle(table.groupKnown(group, Date.now()));
        break;
      }
      case 'left':
        await matchmaker(this.env).leave(effect.format, effect.lobby, effect.ticket);
        break;
      case 'closed':
        await matchmaker(this.env).close(effect.format, effect.lobby);
        break;
      case 'result': {
        // One write for the whole table, whatever its size.
        const now = Date.now();
        const upsert = this.env.DB.prepare(UPSERT);
        const results = await this.env.DB.batch<Tally>(effect.players.map((p) => upsert.bind(p.pid, effect.board, p.won ? 1 : 0, now)));
        effect.players.forEach((p, i) => {
          const tally = results[i]?.results?.[0];
          if (p.conn && tally) send(p.conn, { t: 'record', board: effect.board, tally });
        });
        break;
      }
    }
  }

  private groupRoom(id: string): DurableObjectStub<TableRoom> {
    return this.env.TABLE.get(this.env.TABLE.idFromName(`g:${id}`));
  }

  // -------------------------------------------------------------- connections

  async fetch(request: Request): Promise<Response> {
    const pass = JSON.parse(request.headers.get(PASS_HEADER) ?? 'null') as Pass | null;
    if (!pass || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Not here\n', { status: 400 });
    let table = await this.wake();
    const sockets = this.ctx.getWebSockets();
    const used = table.exists || sockets.length > 0;
    // A table nobody is at is a new table, whatever it was before.
    if (!used) table = this.table = new Table(deps, null);
    if (pass.create && used) return new Response('In use\n', { status: 409 });

    const [client, server] = Object.values(new WebSocketPair());
    const turnAway = (t: 'gone' | 'full'): Response => {
      server.accept();
      server.send(JSON.stringify({ t } satisfies ServerMsg));
      server.close(CLOSE.done, t);
      return new Response(null, { status: 101, webSocket: client });
    };
    if (pass.find && !used) return turnAway('gone');
    if (sockets.length >= MAX_SOCKETS) return turnAway('full');

    const setup =
      pass.setup.kind === 'group'
        ? { ...pass.setup, group: table.group ?? (await this.ctx.storage.get<GroupWire>(GROUP)) ?? null }
        : pass.setup;
    table.setup(setup);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id: newId(), ticket: pass.ticket, snap: table.snapshot() } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    let data: unknown;
    try {
      if (typeof message !== 'string' || message.length > MAX_MESSAGE) throw new Error('not a message');
      data = JSON.parse(message);
    } catch {
      return ws.close(CLOSE.bad, 'bad message');
    }
    const table = await this.wake();
    const { id, ticket } = attached(ws);
    await this.settle(table.message(id, data, Date.now(), ticket));
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'closed');
    } catch {
      /* already closed */
    }
    const table = await this.wake();
    await this.settle(table.close(attached(ws).id, Date.now()), ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    const table = await this.wake();
    await this.settle(table.close(attached(ws).id, Date.now()), ws);
  }

  async alarm(): Promise<void> {
    const table = await this.wake();
    await this.settle(table.alarm(Date.now()));
  }

  // ------------------------------------------------- a saved group's own room

  /** A room's people are starting a game: keep them as a group, and say what their scores are. */
  async groupOpen(next: GroupWire): Promise<GroupWire> {
    return this.keep(upsertGroup(await this.known(next.id), next));
  }

  /** A room's game is over: write it on the group's scoreboard. */
  async groupRecord(next: GroupWire, played: string[], winners: string[]): Promise<GroupWire> {
    return this.keep(recordGame(upsertGroup(await this.known(next.id), next), played, winners));
  }

  private async known(id: string): Promise<GroupWire | null> {
    const table = await this.wake();
    const group = table.group ?? (await this.ctx.storage.get<GroupWire>(GROUP)) ?? null;
    return group?.id === id ? group : null;
  }

  private async keep(group: GroupWire): Promise<GroupWire> {
    await this.ctx.storage.put(GROUP, group);
    // If members are in the group's room right now, they see the new scores at once.
    if (this.table) await this.settle(this.table.groupKnown(group, Date.now()));
    return group;
  }
}
