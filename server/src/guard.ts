// Keeping the server from being worn down or prised open by somebody who is
// not playing: how much each address may ask of it, and how much each
// connection may say.
//
// The counting itself is done by Cloudflare's rate limiter (see `ratelimits`
// in wrangler.jsonc), which costs nothing and adds no delay worth the name.
// What is decided here is what gets counted, and as what.

/**
 * What a connection costs the address it comes from, out of the allowance in
 * wrangler.jsonc (120 a minute when this was written):
 *
 *   make    A new room. Costly on purpose: a room holds one of a million
 *           numbers for as long as someone is in it. Ten a minute.
 *   find    A room by its number. This is the limit that stops somebody
 *           trying numbers until one opens: thirty a minute.
 *   play    A game with anyone. Thirty a minute.
 *   back    A group's room, or the way back to a game. Cheap, so that a poor
 *           connection that drops again and again is never what locks a
 *           player out. Sixty a minute.
 *
 * Many phones can share one address on a mobile network, so these are far
 * above what one person does, and they are numbers to watch once there are
 * real players.
 */
export const COST = { make: 12, find: 4, play: 4, back: 2 } as const;

/**
 * The name an address is counted under. An IPv6 address is cut to its
 * network, the first half: a single phone has the whole second half to itself
 * and could otherwise be a different address for every try.
 */
export function addressKey(address: string | null): string {
  if (!address) return 'unknown';
  if (!address.includes(':')) return address;
  const [head, tail = ''] = address.toLowerCase().split('::');
  const front = head ? head.split(':') : [];
  const back = tail ? tail.split(':') : [];
  // `::` stands for as many empty groups as it takes to make eight.
  const groups = address.includes('::')
    ? [...front, ...Array<string>(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back]
    : front;
  return groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':');
}

/**
 * How much one connection has said lately. A player rolls, moves, sends a
 * reaction: a few messages in ten seconds. A connection that sends many times
 * that is not a player, and every message it sends costs money, so it is cut.
 * The limit is far above anything the app does, and is set per environment
 * (MESSAGE_LIMIT in wrangler.jsonc).
 */
export class Meter {
  private seen = new Map<string, { since: number; count: number }>();

  constructor(
    private most = 100,
    private windowMs = 10_000,
  ) {}

  /** Count a message. Returns false if this connection has now said too much. */
  allow(conn: string, now: number): boolean {
    const entry = this.seen.get(conn);
    if (!entry || now - entry.since >= this.windowMs) {
      this.seen.set(conn, { since: now, count: 1 });
      return true;
    }
    return ++entry.count <= this.most;
  }

  forget(conn: string): void {
    this.seen.delete(conn);
  }
}
