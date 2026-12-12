// The game server's front door. Every connection from the app arrives here as
// a WebSocket and is handed to the table it belongs to:
//
//   /play/<format>   a game with anyone: matchmaking picks the table
//   /room            a new room, which gets a number
//   /room/<number>   the room with that number
//   /group/<id>      the room of a saved group of friends
//   /table/<id>      back to a game with strangers that is under way
//
// and, not for playing:
//
//   /health          says the server is up, for whatever watches it
//   /report          where the app sends an error it ran into (see src/report.ts)
//   /privacy         what is kept about a player, for anyone to read (privacy.ts)
//   /rules           the rules for voice notes, for anyone to read (rules.ts)
//   /forget, /move   a player's own data: deleting it, taking it to another phone (player.ts)
//
// Once a day it is woken without anybody asking, to remove what has been kept
// long enough (see `sweep` in player.ts).
//
// The Worker itself keeps nothing and decides nothing about a game. It runs for
// a few milliseconds per connection, and the table takes it from there.

import { isFormat, isId, newId } from '../../src/matchmaking/protocol';
import { CLOSE, CODE_LENGTH, cleanCode, PROTOCOL, type ServerMsg } from '../../src/table/protocol';
import type { Setup } from '../../src/table/table';
import { addressKey, COST } from './guard';
import { allowed } from './limit';
import { failure, log } from './log';
import { player, sweep } from './player';
import { privacyPage } from './privacy';
import { clientReport, MAX_REPORT } from './report';
import { rulesPage } from './rules';
import { type Env, matchmakerFor, PASS_HEADER, type Pass } from './shared';

// The two kinds of Durable Object. A Worker's main file may export these and its handlers, and nothing else.
export { Guard } from './guesses';
export { Matchmaker } from './matchmaker';
export { TableRoom } from './room';

/** Tried this many numbers for a new room before giving up. With a million numbers, one try nearly always does. */
const CODE_TRIES = 5;

function randomCode(): string {
  // Two random bytes per digit, so every digit is as good as evenly likely.
  const numbers = crypto.getRandomValues(new Uint16Array(CODE_LENGTH));
  return Array.from(numbers, (n) => n % 10).join('');
}

function pass(env: Env, request: Request, name: string, what: Pass): Promise<Response> {
  const headers = new Headers(request.headers);
  // Set here and nowhere else: a table can only be reached through this Worker.
  headers.set(PASS_HEADER, JSON.stringify(what));
  return env.TABLE.get(env.TABLE.idFromName(name)).fetch(new Request(request, { headers }));
}

/** Turn a connection away with a word of explanation the app understands. */
function refuse(t: 'gone' | 'full' | 'busy'): Response {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.send(JSON.stringify({ t } satisfies ServerMsg));
  server.close(CLOSE.done, t);
  return new Response(null, { status: 101, webSocket: client });
}

/** The app ran into an error and says so. It is written to the log, where errors are looked for. */
async function report(request: Request, env: Env): Promise<Response> {
  // Sent from a web page on another address, which may only do that if told it may.
  const headers = { 'Access-Control-Allow-Origin': '*' };
  if (request.method !== 'POST') return new Response(null, { status: 405, headers });
  // The length is asked for first, so that an enormous body is never read.
  const length = Number(request.headers.get('Content-Length'));
  if (!(length > 0 && length <= MAX_REPORT)) return new Response(null, { status: 413, headers });
  if (!(await allowed(env.REPORTS, request, 1, 'report'))) return new Response(null, { status: 429, headers });
  const body = (await request.text()).slice(0, MAX_REPORT);
  const fields = clientReport(body);
  if (fields) log('error', 'client_error', fields);
  return new Response(null, { status: 204, headers });
}

async function route(request: Request, env: Env): Promise<Response> {
  const [where, which, extra] = new URL(request.url).pathname.split('/').filter(Boolean);
  if (!where) return new Response('Ludo Baithak game server\n');
  if (where === 'health' && which === undefined) return Response.json({ ok: true, protocol: PROTOCOL });
  if (where === 'report' && which === undefined) return report(request, env);
  if (where === 'privacy' && which === undefined) return privacyPage(env);
  if (where === 'rules' && which === undefined) return rulesPage(env);
  if ((where === 'record' || where === 'forget' || where === 'move') && extra === undefined) return player(request, env, where, which);
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
    return new Response('This address is for the game.\n', { status: 426 });
  if (extra !== undefined) return refuse('gone');

  const cost = where === 'room' ? (which === undefined ? COST.make : COST.find) : where === 'play' ? COST.play : COST.back;
  if (!(await allowed(env.LIMIT, request, cost, where))) return refuse('busy');

  if (where === 'play' && isFormat(which)) {
    const ticket = newId();
    const { match, shard } = matchmakerFor(env, which);
    const reply = await match.join(which, ticket, shard);
    if (!reply.ok) return new Response('No table\n', { status: 503 });
    const setup: Setup = { kind: 'open', format: which, lobby: reply.lobby, closes: Date.now() + reply.waitMs };
    return pass(env, request, `t:${reply.lobby}`, { setup, ticket });
  }

  if (where === 'room' && which === undefined) {
    for (let tries = 0; tries < CODE_TRIES; tries++) {
      const code = randomCode();
      const response = await pass(env, request, `r:${code}`, { setup: { kind: 'room', code }, create: true });
      // 409: that number is in use.
      if (response.status !== 409) return response;
    }
    return new Response('No room free\n', { status: 503 });
  }

  if (where === 'room' && which !== undefined) {
    const code = cleanCode(which);
    if (code.length !== CODE_LENGTH || code !== which) return refuse('gone');
    // Wrong numbers are counted exactly, for each address, so that nobody finds a room by trying them all.
    const guard = env.GUARD.get(env.GUARD.idFromName(addressKey(request.headers.get('CF-Connecting-IP'))));
    if (!(await guard.attempt())) return refuse('busy');
    let found = false;
    try {
      const response = await pass(env, request, `r:${code}`, { setup: { kind: 'room', code }, find: true });
      found = response.status !== 404;
      return found ? response : refuse('gone');
    } finally {
      await guard.settle(!found);
    }
  }

  if (where === 'group' && isId(which)) {
    // The table looks its group up itself.
    return pass(env, request, `g:${which}`, { setup: { kind: 'group', group: null } });
  }

  if (where === 'table' && isId(which)) {
    // The table knows what it is; this only finds it. If its game is over, there is nothing to come back to.
    const response = await pass(env, request, `t:${which}`, {
      setup: { kind: 'open', format: 'duel', lobby: which, closes: 0 },
      find: true,
    });
    return response.status === 404 ? refuse('gone') : response;
  }

  return refuse('gone');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await route(request, env);
    } catch (err) {
      log('error', 'worker_failed', { path: new URL(request.url).pathname.split('/')[1] ?? '', ...failure(err) });
      return new Response('Something went wrong.\n', { status: 500 });
    }
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      sweep(env, Date.now()).catch((err) => {
        log('error', 'sweep_failed', failure(err));
      }),
    );
  },
} satisfies ExportedHandler<Env>;
