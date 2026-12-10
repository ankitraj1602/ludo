// The matchmaking service: finds people to play with at the lowest cost that
// still works.
//
// What costs money on a server is requests, stored data and anything that has
// to keep running. This design keeps all three near their minimum:
//
//   One request per player per game. A player asks once. Either a table is
//   already filling, and the answer is that table; or none is, and a table is
//   opened for the player. There is no polling: the player's phone connects to
//   the table, and it is the table that tells it who else has come.
//
//   One small record per format. All the service remembers is the lobby that
//   is filling at the moment, and how busy the format has been. A lobby that
//   has filled or run out of time is simply forgotten.
//
//   Nothing runs between requests. A lobby is not closed by a timer. It carries
//   the time at which it closes, and the next request that finds it past that
//   time treats it as closed. So the service can sleep whenever nobody is
//   asking, which is what pay-per-request hosting charges nothing for.
//
// A lobby that does not fill in time starts anyway, with computer players in
// the empty seats. The wait is short when the format is busy, since the table
// will fill, and long enough to give somebody a chance when it is quiet.
//
// This file knows nothing about HTTP or about any database. `handle` takes a
// parsed request body and a Store; a server is a few lines around it (see
// server/src/matchmaker.ts).

import { FORMATS, type FormatId, isFormat, isId, type JoinReply, type JoinRequest, type LeaveRequest, newId, PROTOCOL } from './protocol';
import type { Lobby, Queue, Store } from './store';

export interface Tuning {
  /** The shortest and longest a lobby stays open. */
  minWaitMs: number;
  maxWaitMs: number;
  /**
   * Nobody is sent to a lobby this close to its end: connecting takes a
   * moment, and a player who arrives after the game has started has to queue
   * again.
   */
  lastCallMs: number;
  /** A lobby waits this many times the time the table is expected to take to fill. */
  patience: number;
  /** How much one arrival moves the estimate of the time between arrivals, from 0 to 1. */
  learning: number;
}

/**
 * Measured with scripts/matchsim.ts. A lobby that fills starts at once, so
 * patience costs time only when the table does not fill; at 3 a busy format
 * fills nine tables in ten, where 1.5 filled six.
 */
export const TUNING: Tuning = { minWaitMs: 6000, maxWaitMs: 15000, lastCallMs: 3000, patience: 3, learning: 0.2 };

/** How long a new lobby should stay open, given the usual time between arrivals. */
export function waitFor(gapMs: number, seats: number, t: Tuning): number {
  const toFill = gapMs * (seats - 1);
  return Math.round(Math.min(t.maxWaitMs, Math.max(t.minWaitMs, toFill * t.patience)));
}

const isOpen = (lobby: Lobby | null, now: number, t: Tuning): lobby is Lobby =>
  !!lobby && lobby.members.length < lobby.seats && now < lobby.closes - t.lastCallMs;

const replyFor = (lobby: Lobby, peer: string, now: number): JoinReply => ({
  ok: true,
  lobby: lobby.id,
  seats: lobby.seats,
  waitMs: Math.max(0, lobby.closes - now),
  first: lobby.members[0] === peer,
});

/** What a join does to a format's queue. Pure: the same queue, request and time always give the same result. */
export function join(queue: Queue | null, req: JoinRequest, now: number, t: Tuning, lobbyId: string): { next: Queue; result: JoinReply } {
  const seats = FORMATS[req.format].seats;
  const q: Queue = queue ? { ...queue } : { lobby: null, gapMs: t.maxWaitMs, last: 0 };
  let lobby = q.lobby;

  // A retried request gets the answer it got before, as long as that lobby is still there.
  if (lobby && lobby.members.includes(req.peer) && req.dead !== lobby.id && now < lobby.closes) {
    return { next: q, result: replyFor(lobby, req.peer, now) };
  }

  // Only a player who was sent to a lobby may report it dead, or anyone could empty the queue.
  if (lobby && req.dead === lobby.id && lobby.members.includes(req.peer)) lobby = null;

  // A player coming back from a dead lobby is not a new arrival.
  if (!req.dead) {
    if (q.last) q.gapMs += t.learning * (Math.min(now - q.last, 4 * t.maxWaitMs) - q.gapMs);
    q.last = now;
  }

  if (isOpen(lobby, now, t)) {
    lobby = { ...lobby, members: [...lobby.members, req.peer] };
  } else {
    lobby = { id: lobbyId, members: [req.peer], seats, closes: now + waitFor(q.gapMs, seats, t) };
  }
  // A full lobby stays on record until the next one replaces it, so that a
  // member whose answer was lost can ask again and be told the same thing.
  q.lobby = lobby;
  return { next: q, result: replyFor(lobby, req.peer, now) };
}

/** What a player giving up does to a format's queue: the table has a seat free again. */
export function leave(queue: Queue | null, req: LeaveRequest): Queue | null {
  const lobby = queue?.lobby;
  if (!queue || !lobby || lobby.id !== req.lobby || !lobby.members.includes(req.peer)) return queue;
  return { ...queue, lobby: { ...lobby, members: lobby.members.filter((m) => m !== req.peer) } };
}

/** A table says it takes nobody else: it has started, or it is full. Nobody more is sent to it. */
export function close(queue: Queue | null, lobbyId: string): Queue | null {
  return queue?.lobby?.id === lobbyId ? { ...queue, lobby: null } : queue;
}

export class Matchmaker {
  constructor(
    private store: Store,
    private now: () => number = Date.now,
    private tuning: Tuning = TUNING,
    private lobbyId: () => string = newId,
  ) {}

  join(req: JoinRequest): Promise<JoinReply> {
    const id = this.lobbyId();
    return this.store.update(req.format, (queue) => join(queue, req, this.now(), this.tuning, id));
  }

  async leave(req: LeaveRequest): Promise<void> {
    await this.store.update(req.format, (queue) => {
      const next = leave(queue, req);
      return { next: next ?? undefined, result: undefined };
    });
  }

  /** For the tables themselves, not for players: see `close`. */
  async close(format: FormatId, lobbyId: string): Promise<void> {
    await this.store.update(format, (queue) => ({ next: close(queue, lobbyId) ?? undefined, result: undefined }));
  }
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/**
 * Answer one request. `body` is whatever arrived, already parsed from JSON but
 * otherwise untrusted: everything in it is checked here.
 */
export async function handle(matchmaker: Matchmaker, action: 'join' | 'leave', body: unknown): Promise<JoinReply | { ok: true }> {
  if (!isObject(body)) return { ok: false, error: 'request' };
  if (body.v !== PROTOCOL) return { ok: false, error: 'version' };
  if (!isFormat(body.format) || !isId(body.peer)) return { ok: false, error: 'request' };
  const format: FormatId = body.format;
  if (action === 'leave') {
    if (!isId(body.lobby)) return { ok: false, error: 'request' };
    await matchmaker.leave({ v: PROTOCOL, format, lobby: body.lobby, peer: body.peer });
    return { ok: true };
  }
  if (body.dead !== undefined && !isId(body.dead)) return { ok: false, error: 'request' };
  return matchmaker.join({ v: PROTOCOL, format, peer: body.peer, ...(body.dead ? { dead: body.dead } : {}) });
}
