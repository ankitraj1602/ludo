// Matchmaking as a Durable Object: the service in src/matchmaking, with this
// object's memory and storage as its database.
//
// A Durable Object handles one request at a time, which is exactly the
// guarantee the service asks of its store. What it remembers is tiny: for each
// format, the table that is filling and how busy the format has been.
//
// It is written to storage only when a table opens or closes. Who has been
// sent to the table since is kept in memory alone: if the object is restarted
// in between, the worst that happens is that a table is sent one player too
// many, who is turned away by the table and asks again.

import { DurableObject } from 'cloudflare:workers';
import { type FormatId, type JoinReply, PROTOCOL } from '../../src/matchmaking/protocol';
import { Matchmaker as Service } from '../../src/matchmaking/service';
import type { Queue, Store } from '../../src/matchmaking/store';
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
        if (next.lobby?.id !== before?.lobby?.id) await this.ctx.storage.put(PREFIX + key, next);
      }
      return result;
    },
  };

  private service = new Service(this.store);

  /** A player wants a game: which table do they go to? `ticket` stands for their place at it. */
  join(format: FormatId, ticket: string): Promise<JoinReply> {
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
