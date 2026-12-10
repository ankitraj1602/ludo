// The count of wrong room numbers tried from one address, as a Durable Object:
// one object per address, so that the count is exact however many requests
// arrive at once and wherever they arrive. See `Guesses` in guard.ts for what
// is counted and why.
//
// It costs one short call for each room joined by number, and one stored row
// for each wrong number. A right number writes nothing.

import { DurableObject } from 'cloudflare:workers';
import { Guesses } from './guard';
import type { Env } from './shared';

const WRONG = 'wrong';

export class Guard extends DurableObject<Env> {
  private guesses: Guesses | null = null;

  private async load(): Promise<Guesses> {
    if (!this.guesses) {
      const wrong = (await this.ctx.storage.get<number[]>(WRONG)) ?? [];
      // Another call may have loaded them while this one was waiting.
      this.guesses ??= new Guesses(wrong, Number(this.env.GUESS_LIMIT) || undefined);
    }
    return this.guesses;
  }

  /** A room number is about to be tried from this address. False if it has tried too many wrong ones lately. */
  async attempt(): Promise<boolean> {
    return (await this.load()).attempt(Date.now());
  }

  /** How that try came out. Every `attempt` that was allowed is followed by exactly one of these. */
  async settle(wasWrong: boolean): Promise<void> {
    const wrong = (await this.load()).settle(wasWrong, Date.now());
    if (wrong) await this.ctx.storage.put(WRONG, wrong);
  }
}
