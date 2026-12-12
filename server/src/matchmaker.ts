// Matchmaking as a Durable Object: the service in src/matchmaking, with this
// object's memory and storage as its database. There is one such object for
// each format and copy (see matchmakerFor in shared.ts).
//
// A Durable Object handles one request at a time, which is exactly the
// guarantee the service asks of its store. What it remembers is tiny: the
// table that is filling and how busy the format has been.
//
// It is written to storage only when a table opens or closes. Who has been
// sent to the table since is kept in memory alone: if the object is restarted
// in between, the worst that happens is that a table is sent one player too
// many, who is turned away by the table and asks again.

import { DurableObject } from 'cloudflare:workers';
import { type FormatId, type JoinReply, lobbyId, PROTOCOL } from '../../src/matchmaking/protocol';
import { Matchmaker as Service, TUNING } from '../../src/matchmaking/service';
import { type Queue, type Store, sameLobby } from '../../src/matchmaking/store';
import type { Env } from './shared';

const PREFIX = 'queue:';

export class Matchmaker extends DurableObject<Env> {
  private queues: Map<string, Queue> | null = null;

  private store: Store = {
    update: async (key, change) => {
      if (!this.queues) {
        const stored = await this.ctx.storage.list<Queue>({ prefix: PREFIX });
        // Another request may have read them while this one was waiting.
        this.queues ??= new Map([...stored].map(([name, queue]) => [name.slice(PREFIX.length), queue]));
      }
      const queues = this.queues;
      const before = queues.get(key);
      const { next, result } = change(before ?? null);
      if (next) {
        queues.set(key, next);
        // Written whenever a place is given out or handed back, not only when a table opens: this object is put to
        // sleep after a few quiet seconds, and what it wakes up with has to be what it knew.
        if (!sameLobby(next.lobby, before?.lobby)) await this.ctx.storage.put(PREFIX + key, next);
      }
      return result;
    },
  };

  /** Which copy this is. An object is not told its own name, so every player sent here brings it. */
  private shard = 0;
  private service = new Service(this.store, Date.now, TUNING, () => lobbyId(this.shard));

  /** A player wants a game: which table do they go to? `ticket` stands for their place at it. */
  join(format: FormatId, ticket: string, shard: number): Promise<JoinReply> {
    this.shard = shard;
    return this.service.join({ v: PROTOCOL, format, peer: ticket });
  }

  /** A player gave up waiting at a table. */
  leave(format: FormatId, lobby: string, ticket: string): Promise<void> {
    return this.service.leave({ v: PROTOCOL, format, lobby, peer: ticket });
  }

  /** A table takes nobody else. */
  close(format: FormatId, lobby: string): Promise<void> {
    return this.service.close(format, lobby);
  }
}
