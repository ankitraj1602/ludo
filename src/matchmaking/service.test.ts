import { describe, expect, it } from 'vitest';
import { type FormatId, isId, type JoinReply, lobbyId, MOST_SHARDS, newId, PROTOCOL, pickShard, shardCount, shardOf } from './protocol';
import { handle, Matchmaker, TUNING, waitFor } from './service';
import { MemoryStore, sameLobby } from './store';

/** A service on a clock the test moves by hand. */
function setup() {
  const store = new MemoryStore();
  const clock = { now: 1_000_000 };
  let lobbies = 0;
  const service = new Matchmaker(
    store,
    () => clock.now,
    TUNING,
    () => `lobby${String(++lobbies).padStart(8, '0')}`,
  );
  const join = (peer: string, format: FormatId = 'table', dead?: string) =>
    service.join({ v: PROTOCOL, format, peer, ...(dead ? { dead } : {}) });
  return { store, clock, service, join };
}

const peer = (n: number) => `player${String(n).padStart(8, '0')}`;
/** The player a new table was opened for. */
const asHost = (reply: JoinReply) => {
  if (!reply.ok || !reply.first) throw new Error(`expected a new table, got ${JSON.stringify(reply)}`);
  return reply;
};
/** A player sent to a table that was already filling. */
const asGuest = (reply: JoinReply) => {
  if (!reply.ok || reply.first) throw new Error(`expected a table that was filling, got ${JSON.stringify(reply)}`);
  return reply;
};

describe('matchmaking', () => {
  it('opens a table for the first player and sends the others to it', async () => {
    const { join } = setup();
    const host = asHost(await join(peer(1)));
    expect(host.seats).toBe(4);
    for (const n of [2, 3, 4]) expect(asGuest(await join(peer(n))).lobby).toBe(host.lobby);
  });

  it('starts a new lobby once the table is full', async () => {
    const { join } = setup();
    const first = asHost(await join(peer(1)));
    for (const n of [2, 3, 4]) await join(peer(n));
    const fifth = asHost(await join(peer(5)));
    expect(fifth.lobby).not.toBe(first.lobby);
  });

  it('fills a two-player game with one other player', async () => {
    const { join } = setup();
    const first = asHost(await join(peer(1), 'duel'));
    expect(asGuest(await join(peer(2), 'duel')).lobby).toBe(first.lobby);
    asHost(await join(peer(3), 'duel'));
  });

  it('keeps the formats apart', async () => {
    const { join } = setup();
    asHost(await join(peer(1), 'table'));
    asHost(await join(peer(2), 'duel'));
    // Snakes & Ladders has a table of its own, of four seats, and its players meet each other and nobody else.
    const climbing = asHost(await join(peer(3), 'snakes'));
    expect(climbing.seats).toBe(4);
    expect(asGuest(await join(peer(4), 'snakes')).lobby).toBe(climbing.lobby);
  });

  it('answers a repeated request the same way without counting the player twice', async () => {
    const { join, store } = setup();
    const host = await join(peer(1));
    expect(await join(peer(1))).toEqual(host);
    const guest = await join(peer(2));
    expect(await join(peer(2))).toEqual(guest);
    expect(store.peek('table')!.lobby!.members).toEqual([peer(1), peer(2)]);
    // Also for the player who took the last seat.
    await join(peer(3));
    const last = await join(peer(4));
    expect(await join(peer(4))).toEqual(last);
  });

  it('tells each player how long the lobby still waits', async () => {
    const { join, clock } = setup();
    const host = asHost(await join(peer(1)));
    clock.now += 4000;
    expect(asGuest(await join(peer(2))).waitMs).toBe(host.waitMs - 4000);
  });

  it('sends nobody to a lobby that is about to start or has run out', async () => {
    const { join, clock } = setup();
    const host = asHost(await join(peer(1)));
    clock.now += host.waitMs - TUNING.lastCallMs - 1;
    asGuest(await join(peer(2)));
    clock.now += 1;
    expect(asHost(await join(peer(3))).lobby).not.toBe(host.lobby);
    clock.now += 60_000;
    asHost(await join(peer(4)));
  });

  it('drops a lobby that turned away a player it was sent', async () => {
    const { join } = setup();
    const gone = asHost(await join(peer(1)));
    const guest = asGuest(await join(peer(2)));
    const again = asHost(await join(peer(2), 'table', guest.lobby));
    expect(again.lobby).not.toBe(gone.lobby);
    expect(asGuest(await join(peer(3))).lobby).toBe(again.lobby);
  });

  it('ignores a report of a dead lobby from somebody who was never sent there', async () => {
    const { join } = setup();
    const host = asHost(await join(peer(1)));
    expect(asGuest(await join(peer(9), 'table', host.lobby)).lobby).toBe(host.lobby);
  });

  it('frees a seat when a player gives up, and sends nobody to a table that says it is closed', async () => {
    const { join, service, store } = setup();
    const host = asHost(await join(peer(1)));
    for (const n of [2, 3, 4]) await join(peer(n));
    await service.leave({ v: PROTOCOL, format: 'table', lobby: host.lobby, peer: peer(2) });
    expect(store.peek('table')!.lobby!.members).toEqual([peer(1), peer(3), peer(4)]);
    // The seat is given to the next player.
    expect(asGuest(await join(peer(5))).lobby).toBe(host.lobby);
    // A table other than the one filling has nothing to close.
    await service.close('table', 'lobby99999999');
    expect(store.peek('table')!.lobby!.id).toBe(host.lobby);

    const next = asHost(await join(peer(6)));
    await service.close('table', next.lobby);
    expect(store.peek('table')!.lobby).toBeNull();
    expect(asHost(await join(peer(7))).lobby).not.toBe(next.lobby);
  });

  it('waits a short time when the format is busy and the longest when it is quiet', async () => {
    expect(waitFor(500, 4, TUNING)).toBe(TUNING.minWaitMs);
    expect(waitFor(60_000, 4, TUNING)).toBe(TUNING.maxWaitMs);
    expect(waitFor(3000, 2, TUNING)).toBeGreaterThan(waitFor(2500, 2, TUNING));

    // Players arriving every second teach the service that tables fill fast.
    const { join, clock } = setup();
    let wait = 0;
    for (let n = 1; n <= 60; n++) {
      const reply = await join(peer(n), 'duel');
      if (reply.ok && reply.first) wait = reply.waitMs;
      clock.now += 1000;
    }
    expect(wait).toBe(TUNING.minWaitMs);
  });

  it('costs one database update per request and keeps one record per format', async () => {
    const { join, store } = setup();
    for (let n = 1; n <= 50; n++) await join(peer(n));
    expect(store.updates).toBe(50);
    expect(JSON.stringify(store.peek('table')).length).toBeLessThan(400);
  });

  it('knows when what is stored about a lobby has to be written again', async () => {
    const { join, store } = setup();
    await join(peer(1));
    const one = store.peek('table')!.lobby;
    await join(peer(2));
    const two = store.peek('table')!.lobby;
    // The same table with one more place given out is not the same record: a store that lost its
    // copy in memory would otherwise remember a full table as one with seats to give.
    expect(two!.id).toBe(one!.id);
    expect(sameLobby(one, two)).toBe(false);
    expect(sameLobby(two, { ...two!, members: [...two!.members] })).toBe(true);
    expect(sameLobby(one, null)).toBe(false);
    expect(sameLobby(null, undefined)).toBe(true);
    expect(sameLobby(one, { ...one!, id: 'another0lobby' })).toBe(false);
  });

  it('refuses anything that is not a proper request', async () => {
    const { service } = setup();
    const good = { v: PROTOCOL, format: 'table', peer: newId() };
    expect((await handle(service, 'join', good)).ok).toBe(true);
    for (const bad of [
      null,
      'join',
      { ...good, format: 'chess' },
      { ...good, peer: 'x' },
      { ...good, peer: 7 },
      { ...good, dead: '../../etc' },
    ]) {
      expect(await handle(service, 'join', bad)).toEqual({ ok: false, error: 'request' });
    }
    expect(await handle(service, 'join', { ...good, v: PROTOCOL + 1 })).toEqual({ ok: false, error: 'version' });
    for (const unversioned of [[], {}]) expect(await handle(service, 'join', unversioned)).toEqual({ ok: false, error: 'version' });
    expect(await handle(service, 'leave', { ...good, lobby: 'nope' })).toEqual({ ok: false, error: 'request' });
    expect(await handle(service, 'leave', { ...good, lobby: newId() })).toEqual({ ok: true });
  });

  it('makes ids that pass its own check', () => {
    const ids = new Set(Array.from({ length: 200 }, newId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]{20}$/);
  });
});

describe('matchmaking split over several copies', () => {
  it('uses one copy unless told otherwise, and never more than an id can name', () => {
    for (const setting of [undefined, '', 'many', 0, -3, 0.9, Number.NaN]) expect(shardCount(setting)).toBe(1);
    expect(shardCount(4)).toBe(4);
    expect(shardCount('3')).toBe(3);
    expect(shardCount(1e9)).toBe(MOST_SHARDS);
  });

  it('gives a lobby an id that says which copy opened it', () => {
    for (const shard of [0, 1, 35, 36, MOST_SHARDS - 1]) {
      const id = lobbyId(shard);
      expect(isId(id)).toBe(true);
      expect(id).toHaveLength(newId().length);
      expect(shardOf(id, MOST_SHARDS)).toBe(shard);
    }
    expect(lobbyId(0)).not.toBe(lobbyId(0));
  });

  it('still finds a copy for a lobby when there are fewer copies than there were, or the id is not one of ours', () => {
    expect(shardOf(lobbyId(5), 2)).toBe(1);
    expect(shardOf(lobbyId(5), 1)).toBe(0);
    expect(shardOf('', 3)).toBe(0);
  });

  it('spreads new players over all the copies, and only over those', () => {
    expect(pickShard(1)).toBe(0);
    expect(pickShard(4, () => 0)).toBe(0);
    expect(pickShard(4, () => 0.999999)).toBe(3);
    expect(pickShard(4, () => 1)).toBe(3);
    const seen = new Set(Array.from({ length: 200 }, (_, i) => pickShard(4, () => i / 200)));
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });

  it('keeps the copies apart: a lobby closed in one is still open in another', async () => {
    const copies = [0, 1].map(
      (shard) =>
        new Matchmaker(
          new MemoryStore(),
          () => 1000,
          TUNING,
          () => lobbyId(shard),
        ),
    );
    const first = await copies[0].join({ v: PROTOCOL, format: 'duel', peer: newId() });
    const other = await copies[1].join({ v: PROTOCOL, format: 'duel', peer: newId() });
    if (!first.ok || !other.ok) throw new Error('no table');
    expect(shardOf(first.lobby, 2)).toBe(0);
    expect(shardOf(other.lobby, 2)).toBe(1);
    await copies[shardOf(first.lobby, 2)].close('duel', first.lobby);
    const next = await copies[1].join({ v: PROTOCOL, format: 'duel', peer: newId() });
    expect(next.ok && next.lobby).toBe(other.lobby);
  });
});
