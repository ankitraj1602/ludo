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
//   A voice note is passed on and nothing else: from the connection it came
//   in on to the ones that are to hear it, without being parsed, stored or
//   logged. It costs what one message costs.
//
//   A move is not written to storage. Everything the table knows is a few
//   kilobytes, and after every change that is attached to the open
//   connections, which Cloudflare keeps for free while the object sleeps. It is
//   written to storage only when the game starts, about once a minute after
//   that, and when the last person disconnects: enough to lose at most a
//   minute of a game if the server is restarted under it.
//
//   No clock runs. The phones say when something is due (see `tick` in the
//   protocol). An alarm is set only for a game nobody is connected to, for a
//   result that could not be written down and has to be tried again, and for
//   the day, years off, when a group nobody plays in any more is deleted.

import { DurableObject } from 'cloudflare:workers';
import { createHash } from 'node:crypto';
import { newId } from '../../src/matchmaking/protocol';
import { CLOSE, type GroupWire, PING, PONG, type ServerMsg, unpackVoice } from '../../src/table/protocol';
import { type Deps, dropMember, type Effect, type Output, recordGame, type Snapshot, Table, upsertGroup } from '../../src/table/table';
import { type Debt, Debts } from './debts';
import { Meter } from './guard';
import { failure, log } from './log';
import { GONE_MS, KEEP_MS } from './player';
import { type Counted, readAbout, writeGame } from './records';
import { type Env, matchmakerOf, PASS_HEADER, type Pass } from './shared';
import { reportVoice, voiceOff } from './voice';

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
/** In a group's room: the last game written on its scoreboard, so that none is written twice. */
const GROUP_LAST = 'groupLast';
/** When the group was last written, for deleting it when that is long enough ago. */
const GROUP_USED = 'groupUsed';
/** Set once the database knows who is in the group (see `list`). */
const GROUP_LISTED = 'groupListed';
/** Members whose data was deleted, and when (see `forget`). */
const GROUP_GONE = 'groupGone';
const GROUP_KEYS = [GROUP, GROUP_LAST, GROUP_USED, GROUP_LISTED, GROUP_GONE];
/** A result that cannot be written is tried again at once after these pauses, before it is put aside for later. */
const QUICK_RETRY_MS = [150, 600];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const deps: Deps = {
  hash: (text) => createHash('sha256').update(text).digest('hex'),
  random: Math.random,
  secret: () => ({
    seed: crypto.getRandomValues(new Uint32Array(1))[0],
    salt: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''),
  }),
};

const attached = (ws: WebSocket): Attachment => (ws.deserializeAttachment() as Attachment | null) ?? { id: '' };

export class TableRoom extends DurableObject<Env> {
  private table: Table | null = null;
  private meter = new Meter(Number(this.env.MESSAGE_LIMIT) || undefined);
  private debts = new Debts(
    this.ctx.storage,
    async (debt) => void (await this.pay(debt)),
    (debt, err) => log('error', 'result_lost', { type: debt.type, game: debt.game, ...failure(err) }),
  );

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
    const table = new Table(deps, snap);
    this.table = table;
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
        // Nothing that goes wrong beside the game may stop the game.
        log('error', 'effect_failed', { type: effect.type, ...failure(err) });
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
        await this.arm();
        break;
      case 'wake':
        await this.arm();
        break;
      case 'groupSave':
        await this.store(effect.group);
        break;
      // What comes back from another object has lost the exact type it had; it is the group all the same.
      case 'groupOpen': {
        const group = (await this.groupRoom(effect.group.id).groupOpen(effect.group)) as unknown as GroupWire;
        await this.settle(table.groupKnown(group, Date.now()));
        break;
      }
      case 'groupResult': {
        const { type, game, group, played, winners } = effect;
        await this.record({ type, game, group, played, winners });
        break;
      }
      case 'left':
        await matchmakerOf(this.env, effect.format, effect.lobby).leave(effect.format, effect.lobby, effect.ticket);
        break;
      case 'closed':
        await matchmakerOf(this.env, effect.format, effect.lobby).close(effect.format, effect.lobby);
        break;
      case 'report': {
        // If this was the report that made it enough, the player is at this table, and is told now.
        const until = await reportVoice(this.env.DB, effect.pid, effect.by, Date.now());
        if (until) await this.settle(table.voiceKnown(effect.pid, until, Date.now()));
        break;
      }
      case 'about': {
        const about = await readAbout(this.env.DB, effect.pid);
        await this.settle(table.aboutKnown(effect.pid, about, effect.to, Date.now()));
        break;
      }
      case 'result': {
        const counted = await this.record({ type: 'result', at: Date.now(), ...effect.played });
        for (const [pid, conn] of Object.entries(effect.tell)) {
          const mine = counted?.get(pid);
          if (mine) send(conn, { t: 'stats', ...mine });
        }
        break;
      }
    }
  }

  /**
   * Write a finished game down. If that fails it is tried again at once, and
   * if it still fails it is put aside to be tried later (see debts.ts): the
   * game is over either way, and its players are not kept waiting.
   */
  private async record(debt: Debt): Promise<Map<string, Counted> | null> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.pay(debt);
      } catch (err) {
        if (attempt < QUICK_RETRY_MS.length) {
          await sleep(QUICK_RETRY_MS[attempt]);
          continue;
        }
        log('warn', 'result_owed', { type: debt.type, game: debt.game, ...failure(err) });
        await this.debts.owe(debt, Date.now());
        await this.arm();
        return null;
      }
    }
  }

  /** Write a finished game down, once. Throws if it could not be written. */
  private async pay(debt: Debt): Promise<Map<string, Counted> | null> {
    // One write for the whole table, whatever its size.
    if (debt.type === 'result') return writeGame(this.env.DB, debt, debt.at);
    // What comes back from another object has lost the exact type it had; it is the group all the same.
    const group = (await this.groupRoom(debt.group.id).groupRecord(
      debt.group,
      debt.played,
      debt.winners,
      debt.game,
    )) as unknown as GroupWire;
    if (this.table) await this.settle(this.table.groupKnown(group, Date.now()));
    return null;
  }

  /** Set the one alarm this object has to the earliest thing it is wanted for, or take it away. */
  private async arm(): Promise<void> {
    const times = [this.table?.wakeAt ?? null, await this.debts.next(), await this.expires()].filter((at): at is number => at !== null);
    if (times.length) await this.ctx.storage.setAlarm(Math.min(...times));
    else await this.ctx.storage.deleteAlarm();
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
    const turnAway = (t: 'full'): Response => {
      server.accept();
      server.send(JSON.stringify({ t } satisfies ServerMsg));
      server.close(CLOSE.done, t);
      return new Response(null, { status: 101, webSocket: client });
    };
    // Said in a way the Worker can read: it is the Worker that tells the app, and counts wrong room numbers.
    if (pass.find && !used) return new Response('No such table\n', { status: 404 });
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
    const { id, ticket } = attached(ws);
    const now = Date.now();
    if (!this.meter.allow(id, now)) return this.eject(ws, 'flood');
    // The one thing that is not text is a voice note.
    if (typeof message !== 'string') return this.voice(ws, id, message, now);
    let data: unknown;
    try {
      if (message.length > MAX_MESSAGE) throw new Error('not a message');
      data = JSON.parse(message);
    } catch {
      return this.eject(ws, 'bad_message');
    }
    const table = await this.wake();
    // At a table of strangers, a player several people have reported has no name of their own for some days.
    const pid = table.strangers ? table.pidIn(data) : null;
    const until = pid ? await this.reportedUntil(pid, now) : 0;
    // They may have gone while the database was asked. Their close has been dealt with, and nobody is to be seated after it.
    if (pid && ws.readyState !== WebSocket.OPEN) return;
    if (until > now) (data as { name: string }).name = '';
    await this.settle(table.message(id, data, now, ticket));
    if (pid) await this.settle(table.voiceKnown(pid, until, now));
  }

  /**
   * Until when a player's name and voice are kept from strangers because several people reported them, or 0. If the
   * database cannot say, 0: a fault of ours is not to silence anybody.
   */
  private async reportedUntil(pid: string, now: number): Promise<number> {
    return voiceOff(this.env.DB, pid, now).catch((err) => {
      log('warn', 'voice_unchecked', failure(err));
      return 0;
    });
  }

  /**
   * A voice note: pass it on to whoever the table says is to hear it, with
   * the speaker's seat where the sender wrote who it was for. The sound is not
   * looked at, and nothing of it stays here.
   */
  private async voice(ws: WebSocket, id: string, frame: ArrayBuffer, now: number): Promise<void> {
    const note = unpackVoice(frame);
    if (!note) return this.eject(ws, 'bad_message');
    const table = await this.wake();
    // The first time a player speaks at this table, the database is asked whether their voice is switched off.
    const pid = table.voiceUnknown(id);
    if (pid) await this.settle(table.voiceKnown(pid, await this.reportedUntil(pid, now), now));
    const out = table.voice(id, note.who, note.sound.byteLength, now);
    if (out.voice) {
      const passed = new Uint8Array(frame.slice(0));
      passed[1] = out.voice.seat;
      const sockets = new Map(this.ctx.getWebSockets().map((socket) => [attached(socket).id, socket]));
      for (const to of out.voice.to) {
        try {
          sockets.get(to)?.send(passed);
        } catch {
          /* gone; its close is on the way */
        }
      }
    }
    await this.settle(out);
  }

  /** Cut a connection that is not behaving as the app does. To the table, its player has dropped out. */
  private async eject(ws: WebSocket, why: string): Promise<void> {
    log('warn', 'ejected', { why });
    const { id } = attached(ws);
    this.meter.forget(id);
    try {
      ws.close(CLOSE.bad, why);
    } catch {
      /* already closed */
    }
    const table = await this.wake();
    await this.settle(table.close(id, Date.now()), ws);
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'closed');
    } catch {
      /* already closed */
    }
    await this.dropped(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.dropped(ws);
  }

  private async dropped(ws: WebSocket): Promise<void> {
    const { id } = attached(ws);
    this.meter.forget(id);
    const table = await this.wake();
    await this.settle(table.close(id, Date.now()), ws);
  }

  /** Woken for a game nobody is connected to, for a result that is still owed, or both. */
  async alarm(): Promise<void> {
    await this.debts.settle(Date.now());
    const table = await this.wake();
    // The table does nothing if it was not its time yet.
    await this.settle(table.alarm(Date.now()));
    await this.expire(Date.now());
    await this.arm();
  }

  // ------------------------------------------------- a saved group's own room

  /** A room's people are starting a game: keep them as a group, and say what their scores are. */
  async groupOpen(next: GroupWire): Promise<GroupWire> {
    const group = await this.current(next);
    return group ? this.keep(group) : next;
  }

  /** A room's game is over: write it on the group's scoreboard. Told of the same game again, it changes nothing. */
  async groupRecord(next: GroupWire, played: string[], winners: string[], game: string): Promise<GroupWire> {
    const group = await this.current(next);
    if (!group) return next;
    if ((await this.ctx.storage.get<string>(GROUP_LAST)) === game) return group;
    return this.keep(recordGame(group, played, winners), game);
  }

  /**
   * A member has had their data deleted (see player.ts): their name and score
   * go from the group, here and at the table if one is open. A group that is
   * left with one member is no group, and goes altogether. Told of the same
   * member again, it changes nothing.
   */
  async forget(pid: string): Promise<void> {
    const { storage } = this.ctx;
    const now = Date.now();
    const table = await this.wake();
    const group = table.group ?? (await storage.get<GroupWire>(GROUP)) ?? null;
    const gone = { ...(await this.gone(now)), [pid]: now };
    const left = group ? dropMember(group, pid) : null;
    if (left) {
      await storage.put({ [GROUP]: left, [GROUP_GONE]: gone });
    } else {
      // Nothing is kept but the note that this member is gone, and that only until it has done its work.
      await storage.delete([GROUP, GROUP_LAST, GROUP_LISTED]);
      await storage.put({ [GROUP_GONE]: gone, [GROUP_USED]: now });
      if (group) await this.unlist(group.id);
    }
    if (this.table) await this.settle(this.table.forget(pid, now));
    await this.arm();
  }

  private async known(id: string): Promise<GroupWire | null> {
    const table = await this.wake();
    const group = table.group ?? (await this.ctx.storage.get<GroupWire>(GROUP)) ?? null;
    return group?.id === id ? group : null;
  }

  /** Members who had their data deleted lately. A game that was on when they asked still names them when it ends. */
  private async gone(now: number): Promise<Record<string, number>> {
    const gone = (await this.ctx.storage.get<Record<string, number>>(GROUP_GONE)) ?? {};
    return Object.fromEntries(Object.entries(gone).filter(([, at]) => now - at < GONE_MS));
  }

  /** The group as a room has just described it, with the scores known here and without anyone deleted. Null if that is no group. */
  private async current(next: GroupWire): Promise<GroupWire | null> {
    let group: GroupWire | null = upsertGroup(await this.known(next.id), next);
    for (const pid of Object.keys(await this.gone(Date.now()))) group = group && dropMember(group, pid);
    return group;
  }

  private async keep(group: GroupWire, game?: string): Promise<GroupWire> {
    await this.store(group, game);
    // If members are in the group's room right now, they see the new scores at once.
    if (this.table) await this.settle(this.table.groupKnown(group, Date.now()));
    return group;
  }

  private async store(group: GroupWire, game?: string): Promise<void> {
    const { storage } = this.ctx;
    // The scoreboard and the game that changed it are written together, or not at all.
    await storage.put({ [GROUP]: group, [GROUP_USED]: Date.now(), ...(game ? { [GROUP_LAST]: game } : {}) });
    await this.list(group);
    // The day it is deleted, if nobody plays in it again, has moved.
    await this.arm();
  }

  /**
   * Tell the database who is in the group, once: it is how all of a player's
   * groups are found when they ask for their data to be deleted. Who is in a
   * group never grows, since other people are another group.
   */
  private async list(group: GroupWire): Promise<void> {
    const { storage } = this.ctx;
    if (await storage.get<boolean>(GROUP_LISTED)) return;
    try {
      const insert = this.env.DB.prepare('INSERT OR IGNORE INTO members (pid, grp) VALUES (?1, ?2)');
      await this.env.DB.batch(group.members.map((m) => insert.bind(m.pid, group.id)));
      await storage.put(GROUP_LISTED, true);
    } catch (err) {
      // Tried again the next time the group is written. Until then a deletion would miss this group.
      log('error', 'group_unlisted', failure(err));
    }
  }

  private async unlist(id: string): Promise<void> {
    try {
      await this.env.DB.prepare('DELETE FROM members WHERE grp = ?1').bind(id).run();
    } catch (err) {
      // What is left names a group that is not there, which a deletion finds empty.
      log('warn', 'group_listed_still', failure(err));
    }
  }

  /** When what is kept of the group here has been kept long enough, or null if nothing is. */
  private async expires(): Promise<number | null> {
    const kept = await this.ctx.storage.get<unknown>([GROUP, GROUP_USED]);
    const used = kept.get(GROUP_USED);
    if (typeof used !== 'number') return null;
    return used + (kept.has(GROUP) ? KEEP_MS : GONE_MS);
  }

  /** Delete a group nobody has played in for years, or the last notes about one that is gone already. */
  private async expire(now: number): Promise<void> {
    const { storage } = this.ctx;
    const at = await this.expires();
    if (at === null || now < at) return;
    if (this.ctx.getWebSockets().length || this.table?.exists) {
      // Somebody is here after all, if only to look: that is use.
      await storage.put(GROUP_USED, now);
      return;
    }
    const group = await storage.get<GroupWire>(GROUP);
    await storage.delete(GROUP_KEYS);
    if (group) {
      await this.unlist(group.id);
      log('info', 'group_expired', { members: group.members.length });
    }
  }
}
