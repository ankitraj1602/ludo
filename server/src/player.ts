// What a player may ask of the server about their own data, over plain HTTP:
//
//   POST /record         my record, and my friends
//   POST /forget         delete everything the server keeps about me
//   POST /move           I am changing phones: keep what I hand over, and give me a number for it
//   POST /move/<number>  I am the new phone: give me what was handed over
//
// There are no accounts. A player is their key (see src/player.ts in the app),
// and whoever sends the key is the player. So `forget` needs nothing but the
// key, and moving to another phone is a matter of getting the key, and the
// records the old phone kept for itself, from one phone to the other.
//
// What the server keeps about a player is little, and all of it is found from
// the id their key hashes to: a row of counts for each of the two games, a row
// for each friend they have played with (see records.ts), and their name and
// score in each saved group of friends. `forget` removes all three. See also
// `sweep`, which removes what nobody has used for a long time without being
// asked.

import { createHash } from 'node:crypto';
import { cleanMoveCode, isKey, MOVE_LENGTH, MOVE_MOST, MOVE_MS, PID_LENGTH, PROTOCOL, pidText } from '../../src/table/protocol';
import { addressKey, COST } from './guard';
import { allowed } from './limit';
import { log } from './log';
import { forgetStatements, readRecord, sweepStatements } from './records';
import type { Env } from './shared';
import { voiceForgetStatements, voiceSweepStatements } from './voice';

/** Records and groups nobody has played in for this long are deleted (see `sweep`, and `expire` in room.ts). */
export const KEEP_MS = 730 * 24 * 60 * 60 * 1000;
/**
 * A deleted player is remembered as deleted for this long: longer than a game
 * that was on when they asked can last, plus the time a result that could not
 * be written is tried again for (see debts.ts).
 */
export const GONE_MS = 2 * 24 * 60 * 60 * 1000;

/** How many of a player's groups one request clears. A player in more is told to ask again. */
const GROUPS_AT_ONCE = 25;
/** Tried this many numbers for a move before giving up. With a hundred million numbers, one try nearly always does. */
const CODE_TRIES = 5;
const MOST_FORGET = 512;
/** Reading a record is a small thing to ask, and is asked for whenever the player looks at it. */
const RECORD_COST = 1;

// The app is a web page on another address, which may only talk to this one if told it may.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

type Problem = 'version' | 'request' | 'busy' | 'gone' | 'failed';

const answer = (body: object, status = 200): Response => Response.json(body, { status, headers: { ...CORS, 'Cache-Control': 'no-store' } });
const refuse = (error: Problem, status: number): Response => answer({ ok: false, error }, status);

/** The body of a request as an object, or null if it is too long or is not one. The length is asked for first, so that an enormous body is never read. */
async function read(request: Request, most: number): Promise<Record<string, unknown> | null> {
  const length = Number(request.headers.get('Content-Length'));
  if (!(length > 0 && length <= most)) return null;
  try {
    const raw: unknown = JSON.parse((await request.text()).slice(0, most));
    return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const pidOf = (key: string): string => createHash('sha256').update(pidText(key)).digest('hex').slice(0, PID_LENGTH);

async function forget(request: Request, env: Env): Promise<Response> {
  const body = await read(request, MOST_FORGET);
  if (!body) return refuse('request', 400);
  if (body.v !== PROTOCOL) return refuse('version', 400);
  if (!isKey(body.key)) return refuse('request', 400);
  if (!(await allowed(env.LIMIT, request, COST.make, 'forget'))) return refuse('busy', 429);
  const pid = pidOf(body.key);
  const now = Date.now();

  // First of all: from here on no game that is still running writes this player back.
  await env.DB.prepare('INSERT INTO forgotten (pid, at) VALUES (?1, ?2) ON CONFLICT (pid) DO UPDATE SET at = ?2').bind(pid, now).run();

  const found = await env.DB.prepare('SELECT grp FROM members WHERE pid = ?1 LIMIT ?2')
    .bind(pid, GROUPS_AT_ONCE + 1)
    .all<{ grp: string }>();
  const groups = found.results.slice(0, GROUPS_AT_ONCE).map((row) => row.grp);
  const more = found.results.length > groups.length;
  // Each group is told. Only when all of these have said so is the list of them shortened: asked again
  // after a failure half way, the same groups are told again, which changes nothing.
  await Promise.all(groups.map((id) => env.TABLE.get(env.TABLE.idFromName(`g:${id}`)).forget(pid)));
  const unlist = env.DB.prepare('DELETE FROM members WHERE pid = ?1 AND grp = ?2');
  const statements = groups.map((id) => unlist.bind(pid, id));
  if (!more) statements.push(...forgetStatements(env.DB, pid), ...voiceForgetStatements(env.DB, pid));
  await env.DB.batch(statements);

  // Not who: that somebody did, and how much there was.
  log('info', 'forgotten', { groups: groups.length, more });
  return answer({ ok: true, more });
}

/** A player's own record as the server has it: the phone keeps a copy, and asks when the copy may be out of date. */
async function record(request: Request, env: Env): Promise<Response> {
  const body = await read(request, MOST_FORGET);
  if (!body) return refuse('request', 400);
  if (body.v !== PROTOCOL) return refuse('version', 400);
  if (!isKey(body.key)) return refuse('request', 400);
  if (!(await allowed(env.LIMIT, request, RECORD_COST, 'record'))) return refuse('busy', 429);
  const { standings, friends } = await readRecord(env.DB, pidOf(body.key));
  return answer({ ok: true, ludo: standings.ludo ?? null, snakes: standings.snakes ?? null, friends });
}

function randomCode(): string {
  // Two random bytes per digit, so every digit is as good as evenly likely.
  const numbers = crypto.getRandomValues(new Uint16Array(MOVE_LENGTH));
  return Array.from(numbers, (n) => n % 10).join('');
}

/** The old phone hands the player over, and is given the number to type into the new one. */
async function moveOut(request: Request, env: Env): Promise<Response> {
  const body = await read(request, MOVE_MOST + 256);
  if (!body) return refuse('request', 400);
  if (body.v !== PROTOCOL) return refuse('version', 400);
  const data = body.data;
  if (typeof data !== 'string' || data.length > MOVE_MOST) return refuse('request', 400);
  // It is kept as it came and never read here, but it has to be what the app hands over: a player, with a key.
  let key: unknown;
  try {
    key = (JSON.parse(data) as { key?: unknown } | null)?.key;
  } catch {
    key = undefined;
  }
  if (!isKey(key)) return refuse('request', 400);
  if (!(await allowed(env.LIMIT, request, COST.make, 'move'))) return refuse('busy', 429);

  const now = Date.now();
  for (let tries = 0; tries < CODE_TRIES; tries++) {
    const code = randomCode();
    const [, kept] = await env.DB.batch([
      // A number whose time ran out is free again.
      env.DB.prepare('DELETE FROM moves WHERE code = ?1 AND expires <= ?2').bind(code, now),
      env.DB.prepare('INSERT INTO moves (code, data, expires) VALUES (?1, ?2, ?3) ON CONFLICT (code) DO NOTHING').bind(
        code,
        data,
        now + MOVE_MS,
      ),
    ]);
    if (kept.meta.changes === 1) return answer({ ok: true, code, ms: MOVE_MS });
  }
  return refuse('failed', 503);
}

/** The new phone gives the number and takes the player. The number works once. */
async function moveIn(request: Request, env: Env, which: string): Promise<Response> {
  const body = await read(request, 256);
  if (!body) return refuse('request', 400);
  if (body.v !== PROTOCOL) return refuse('version', 400);
  const code = cleanMoveCode(which);
  if (code.length !== MOVE_LENGTH || code !== which) return refuse('gone', 404);
  // Wrong numbers are counted exactly, as they are for rooms, so that nobody finds a player by trying them all.
  const guard = env.GUARD.get(env.GUARD.idFromName(addressKey(request.headers.get('CF-Connecting-IP'))));
  if (!(await guard.attempt())) return refuse('busy', 429);
  let found = false;
  try {
    const taken = await env.DB.prepare('DELETE FROM moves WHERE code = ?1 AND expires > ?2 RETURNING data')
      .bind(code, Date.now())
      .first<{ data: string }>();
    found = !!taken;
    return taken ? answer({ ok: true, data: taken.data }) : refuse('gone', 404);
  } finally {
    await guard.settle(!found);
  }
}

/** `where` is `record`, `forget` or `move`; `which` is what follows it in the address, if anything does. */
export function player(
  request: Request,
  env: Env,
  where: 'record' | 'forget' | 'move',
  which: string | undefined,
): Promise<Response> | Response {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return refuse('request', 405);
  if (where === 'record') return which === undefined ? record(request, env) : refuse('gone', 404);
  if (where === 'forget') return which === undefined ? forget(request, env) : refuse('gone', 404);
  return which === undefined ? moveOut(request, env) : moveIn(request, env, which);
}

/**
 * The daily tidy: what is kept only for a while is removed when the while is
 * over. Groups are not here: each tidies itself away (see `expire` in room.ts).
 */
export async function sweep(env: Env, now: number): Promise<void> {
  const [moves, forgotten, tallies, pairs, reports, voices] = await env.DB.batch([
    env.DB.prepare('DELETE FROM moves WHERE expires <= ?1').bind(now),
    env.DB.prepare('DELETE FROM forgotten WHERE at <= ?1').bind(now - GONE_MS),
    ...sweepStatements(env.DB, now - KEEP_MS),
    ...voiceSweepStatements(env.DB, now),
  ]);
  log('info', 'swept', {
    moves: moves.meta.changes,
    forgotten: forgotten.meta.changes,
    tallies: tallies.meta.changes,
    pairs: pairs.meta.changes,
    reports: reports.meta.changes,
    voices: voices.meta.changes,
  });
}
