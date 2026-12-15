// A player's own data on the game server: reading their record, deleting it
// all, and taking it to another phone. Plain requests, not a connection to a table (see
// server/src/player.ts for the other end).

import { cleanFriends, cleanStanding, type Fetched } from '../record';
import { cleanMoveCode, MOVE_LENGTH, PROTOCOL } from '../table/protocol';
import { HTTP_SERVER } from './link';

/** Why a request came to nothing: the server could not be reached, wants the app updated, or has heard too much from this address. */
export type Failure = 'reach' | 'old' | 'busy';

/** Where the privacy policy is to be read, or null in a build without a server. */
export const PRIVACY_URL: string | null = HTTP_SERVER ? `${HTTP_SERVER}/privacy` : null;
/** The rules for playing with others, beside it. */
export const RULES_URL: string | null = HTTP_SERVER ? `${HTTP_SERVER}/rules` : null;

const TIMEOUT_MS = 10_000;
/** A player in very many groups is deleted over several requests. This many is far more than anyone needs. */
const MOST_ROUNDS = 40;

type Reply = { status: number; body: Record<string, unknown> };

async function post(path: string, body: object, send: typeof fetch): Promise<Reply | null> {
  if (!HTTP_SERVER) return null;
  try {
    // Sent as plain text, which a web page may send to another address without asking first.
    const response = await send(`${HTTP_SERVER}/${path}`, {
      method: 'POST',
      body: JSON.stringify({ v: PROTOCOL, ...body }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const parsed: unknown = await response.json().catch(() => null);
    return { status: response.status, body: typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {} };
  } catch {
    return null;
  }
}

function failure(reply: Reply | null): Failure {
  if (!reply) return 'reach';
  if (reply.status === 429) return 'busy';
  return reply.body.error === 'version' ? 'old' : 'reach';
}

/** The player's record against people, as the server has it. A player it has never counted a game for has an empty one. */
export async function fetchRecord(key: string, send: typeof fetch = fetch): Promise<Fetched | Failure> {
  const reply = await post('record', { key }, send);
  if (reply?.status !== 200 || reply.body.ok !== true) return failure(reply);
  const { ludo, snakes, friends } = reply.body;
  return { ludo: ludo ? cleanStanding(ludo) : null, snakes: snakes ? cleanStanding(snakes) : null, friends: cleanFriends(friends) };
}

/** Have the server delete everything it keeps about the player with this key. Resolves to null when it is all gone. */
export async function forgetOnServer(key: string, send: typeof fetch = fetch): Promise<Failure | null> {
  for (let round = 0; round < MOST_ROUNDS; round++) {
    const reply = await post('forget', { key }, send);
    if (reply?.status !== 200 || reply.body.ok !== true) return failure(reply);
    if (reply.body.more !== true) return null;
  }
  return 'reach';
}

/** The old phone: hand the packed player to the server. Resolves to the number to type into the new phone, and how long it is good for. */
export async function moveOut(data: string, send: typeof fetch = fetch): Promise<{ code: string; ms: number } | Failure> {
  const reply = await post('move', { data }, send);
  if (reply?.status !== 200 || reply.body.ok !== true) return failure(reply);
  const code = cleanMoveCode(String(reply.body.code ?? ''));
  const ms = Number(reply.body.ms);
  return code.length === MOVE_LENGTH && ms > 0 ? { code, ms } : 'reach';
}

/** The new phone: fetch what the old one handed over. `wrong` is a number that opens nothing: mistyped, used, or out of time. */
export async function moveIn(code: string, send: typeof fetch = fetch): Promise<{ data: string } | Failure | 'wrong'> {
  const reply = await post(`move/${cleanMoveCode(code)}`, {}, send);
  if (reply?.status === 404) return 'wrong';
  if (reply?.status !== 200 || reply.body.ok !== true) return failure(reply);
  return typeof reply.body.data === 'string' ? { data: reply.body.data } : 'reach';
}
