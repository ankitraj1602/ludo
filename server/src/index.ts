// The game server's front door. Every connection from the app arrives here as
// a WebSocket and is handed to the table it belongs to:
//
//   /play/<format>   a game with anyone: matchmaking picks the table
//   /room            a new room, which gets a number
//   /room/<number>   the room with that number
//   /group/<id>      the room of a saved group of friends
//   /table/<id>      back to a game with strangers that is under way
//
// The Worker itself keeps nothing and decides nothing about a game. It runs for
// a few milliseconds per connection, and the table takes it from there.

import { isFormat, isId, newId } from '../../src/matchmaking/protocol';
import { CLOSE, CODE_LENGTH, cleanCode } from '../../src/table/protocol';
import type { Setup } from '../../src/table/table';
import { type Env, matchmaker, PASS_HEADER, type Pass } from './shared';

// The two kinds of Durable Object. A Worker's main file may export these and its handlers, and nothing else.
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
function refuse(t: 'gone' | 'full'): Response {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.send(JSON.stringify({ t }));
  server.close(CLOSE.done, t);
  return new Response(null, { status: 101, webSocket: client });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const [where, which, extra] = new URL(request.url).pathname.split('/').filter(Boolean);
    if (!where) return new Response('Ludo Nova game server\n');
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response('This address is for the game.\n', { status: 426 });
    if (extra !== undefined) return refuse('gone');

    if (where === 'play' && isFormat(which)) {
      const ticket = newId();
      const reply = await matchmaker(env).join(which, ticket);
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
      return pass(env, request, `r:${code}`, { setup: { kind: 'room', code }, find: true });
    }

    if (where === 'group' && isId(which)) {
      // The table looks its group up itself.
      return pass(env, request, `g:${which}`, { setup: { kind: 'group', group: null } });
    }

    if (where === 'table' && isId(which)) {
      // The table knows what it is; this only finds it. If its game is over, there is nothing to come back to.
      return pass(env, request, `t:${which}`, { setup: { kind: 'open', format: 'duel', lobby: which, closes: 0 }, find: true });
    }

    return refuse('gone');
  },
} satisfies ExportedHandler<Env>;
