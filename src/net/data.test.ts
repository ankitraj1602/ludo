import { describe, expect, it, vi } from 'vitest';
import { PROTOCOL } from '../table/protocol';

// A build has a server or it has none; these are about the one that has.
vi.mock('./link', () => ({ HTTP_SERVER: 'https://game.example' }));

const { fetchRecord, forgetOnServer, moveIn, moveOut, PRIVACY_URL } = await import('./data');

const KEY = 'a'.repeat(64);

/** A server that answers each request with the next of these, and remembers what it was asked. */
function server(...answers: ([number, object] | Error)[]): { send: typeof fetch; asked: { url: string; body: Record<string, unknown> }[] } {
  const asked: { url: string; body: Record<string, unknown> }[] = [];
  const send = ((url: string, init?: RequestInit) => {
    asked.push({ url, body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    const answer = answers[Math.min(asked.length, answers.length) - 1];
    if (answer instanceof Error) return Promise.reject(answer);
    return Promise.resolve(new Response(JSON.stringify(answer[1]), { status: answer[0] }));
  }) as typeof fetch;
  return { send, asked };
}

describe('asking the server about a player’s own data', () => {
  it('knows where the privacy policy is', () => {
    expect(PRIVACY_URL).toBe('https://game.example/privacy');
  });

  it('fetches the record, and makes of it something safe to show', async () => {
    const ludo = { played: 3, won: 2, streak: 1, best: 2, anyone: [1, 1], friends: [2, 1], table: { '2': [3, 2] } };
    const friend = { pid: 'b'.repeat(32), name: 'Ravi', ludo: [2, 1, 1], snakes: [0, 0, 0], at: 7 };
    const { send, asked } = server([200, { ok: true, ludo, snakes: null, friends: [friend, { pid: 'x' }] }]);
    const fetched = await fetchRecord(KEY, send);
    expect(asked).toEqual([{ url: 'https://game.example/record', body: { v: PROTOCOL, key: KEY } }]);
    expect(fetched).toMatchObject({ ludo: { played: 3, won: 2, table: { '2': [3, 2], teams: [0, 0] } }, snakes: null, friends: [friend] });
  });

  it('says why when the record cannot be had', async () => {
    expect(await fetchRecord(KEY, server(new Error('offline')).send)).toBe('reach');
    expect(await fetchRecord(KEY, server([429, { ok: false, error: 'busy' }]).send)).toBe('busy');
    expect(await fetchRecord(KEY, server([400, { ok: false, error: 'version' }]).send)).toBe('old');
  });

  it('has everything deleted, saying which version of the app is asking', async () => {
    const { send, asked } = server([200, { ok: true, more: false }]);
    expect(await forgetOnServer(KEY, send)).toBeNull();
    expect(asked).toEqual([{ url: 'https://game.example/forget', body: { v: PROTOCOL, key: KEY } }]);
  });

  it('keeps asking while the server says there is more to delete', async () => {
    const { send, asked } = server([200, { ok: true, more: true }], [200, { ok: true, more: true }], [200, { ok: true, more: false }]);
    expect(await forgetOnServer(KEY, send)).toBeNull();
    expect(asked).toHaveLength(3);
  });

  it('gives up, rather than ask for ever, on a server that always has more', async () => {
    const { send, asked } = server([200, { ok: true, more: true }]);
    expect(await forgetOnServer(KEY, send)).toBe('reach');
    expect(asked.length).toBeLessThan(100);
  });

  it.each<[string, [number, object] | Error, string]>([
    ['cannot be reached', new Error('offline'), 'reach'],
    ['fails', [500, {}], 'reach'],
    ['has heard too much from this address', [429, { ok: false, error: 'busy' }], 'busy'],
    ['wants a newer app', [400, { ok: false, error: 'version' }], 'old'],
    ['says something that is not an answer', [200, { ok: 'yes' }], 'reach'],
  ])('says why nothing was deleted when the server %s', async (_what, answer, why) => {
    expect(await forgetOnServer(KEY, server(answer).send)).toBe(why);
    expect(await moveOut('{}', server(answer).send)).toBe(why);
    expect(await moveIn('12345678', server(answer).send)).toBe(why);
  });

  it('hands a player over and brings back the number for the new phone', async () => {
    const { send, asked } = server([200, { ok: true, code: '12345678', ms: 600_000 }]);
    expect(await moveOut('packed', send)).toEqual({ code: '12345678', ms: 600_000 });
    expect(asked[0]).toEqual({ url: 'https://game.example/move', body: { v: PROTOCOL, data: 'packed' } });
    // A number that is not eight digits is not a number to show anybody.
    expect(await moveOut('packed', server([200, { ok: true, code: '1234', ms: 600_000 }]).send)).toBe('reach');
  });

  it('fetches the player with the number, digits only whatever was typed', async () => {
    const { send, asked } = server([200, { ok: true, data: 'packed' }]);
    expect(await moveIn(' 1234-5678 ', send)).toEqual({ data: 'packed' });
    expect(asked[0].url).toBe('https://game.example/move/12345678');
  });

  it('tells a wrong number from a server that could not be reached', async () => {
    expect(await moveIn('12345678', server([404, { ok: false, error: 'gone' }]).send)).toBe('wrong');
  });
});
