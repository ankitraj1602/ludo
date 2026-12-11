// Counting what an address asks of the server, with Cloudflare's rate limiter.
// What each kind of request costs, and why, is in guard.ts.

import { addressKey } from './guard';
import { failure, log } from './log';

/** Only one line in this many is written down about addresses that are over their allowance: an attack must not fill the log. */
const LIMITED_LOG_RATE = 0.02;

/**
 * Count this request against its address. Returns false if the address has
 * asked for too much lately. If the counting itself fails, the request is let
 * through: a broken counter must not close the game to everyone.
 */
export async function allowed(limiter: RateLimit, request: Request, cost: number, what: string): Promise<boolean> {
  try {
    const { success } = await limiter.limit({ key: addressKey(request.headers.get('CF-Connecting-IP')), delta: cost });
    if (!success && Math.random() < LIMITED_LOG_RATE) log('warn', 'limited', { what, one_in: 1 / LIMITED_LOG_RATE });
    return success;
  } catch (err) {
    log('error', 'limiter_failed', failure(err));
    return true;
  }
}
