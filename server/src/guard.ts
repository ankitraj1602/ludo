// Keeping the server from being worn down or prised open by somebody who is
// not playing: how much each address may ask of it, and how much each
// connection may say.
//
// Two things do the counting.
//
// Cloudflare's rate limiter (see `ratelimits` in wrangler.jsonc) counts every
// connection. It costs nothing and adds no delay worth the name, but it is a
// brake and not a wall: measured on the real thing, it lets several times its
// number through in a burst before it starts refusing, and then refuses only
// some. That is enough to keep the bill and the load in hand.
//
// It is not enough where the count has to be right: someone trying room
// numbers until one opens. Wrong room numbers are counted exactly, by an
// object of their own for each address (`Guesses` below, guesses.ts).

/**
 * What a connection costs the address it comes from, out of the allowance in
 * wrangler.jsonc (120 a minute when this was written):
 *
 *   make    A new room. Costly on purpose: a room holds one of a million
 *           numbers for as long as someone is in it. Ten a minute.
 *   find    A room by its number. Thirty a minute. (Wrong numbers have a
 *           much stricter count of their own, below.)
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

/** How long a wrong number counts against the address it came from. After that nothing is kept about the address. */
export const GUESS_WINDOW_MS = 600_000;

/**
 * Wrong room numbers from one address: at most `most` in any `windowMs`.
 *
 * A room's number is one of a million, so somebody trying numbers at random
 * would sooner or later walk into a room of strangers. People who were sent a
 * number get it right, or wrong once or twice. So it is the wrong ones that
 * are counted, exactly, and an address that has too many is refused every
 * number, right or wrong, until old ones have aged out. At thirty in ten
 * minutes, finding one of a hundred waiting rooms by chance takes an address
 * a couple of days.
 *
 * A try counts from the moment it is made, before it is known to be wrong, so
 * that a hundred tries sent at the same instant are held to the same limit.
 */
export class Guesses {
  /** Tries whose outcome is not known yet. */
  private pending = 0;

  /** @param wrong When each recent wrong number was tried, oldest first. */
  constructor(
    private wrong: number[] = [],
    private most = 30,
    private windowMs = GUESS_WINDOW_MS,
  ) {}

  private prune(now: number): void {
    while (this.wrong.length && now - this.wrong[0] >= this.windowMs) this.wrong.shift();
  }

  /** A number is about to be tried. False if this address may not try any for now. */
  attempt(now: number): boolean {
    this.prune(now);
    if (this.wrong.length + this.pending >= this.most) return false;
    this.pending++;
    return true;
  }

  /** How the try came out. Returns the wrong tries to remember if this was one, or null if nothing changed. */
  settle(wasWrong: boolean, now: number): number[] | null {
    this.pending = Math.max(0, this.pending - 1);
    if (!wasWrong) return null;
    this.prune(now);
    this.wrong.push(now);
    return this.wrong;
  }
}
