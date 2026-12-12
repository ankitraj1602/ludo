import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Played } from '../../src/table/table';
import { forgetStatements, readRecord, sweepStatements, writeGame } from './records';

// The statements are run for real, against SQLite as D1 is, with the tables
// the migrations make. Only the wrapping is pretended: what D1 calls a
// prepared statement, a batch and a result.

type Value = string | number | null;

function database(): { db: D1Database; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  const folder = join(dirname(fileURLToPath(import.meta.url)), '../migrations');
  for (const file of readdirSync(folder).sort()) raw.exec(readFileSync(join(folder, file), 'utf8'));

  const statement = (sql: string, values: Value[] = []) => ({
    bind: (...bound: Value[]) => statement(sql, bound),
    run: () => {
      const prepared = raw.prepare(sql);
      // A statement that returns rows is read; one that does not is run, and says how many rows it changed.
      if (/^\s*SELECT|RETURNING/i.test(sql)) return { results: prepared.all(...values), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(prepared.run(...values).changes) } };
    },
  });
  const db = {
    prepare: (sql: string) => statement(sql),
    // A batch is one transaction: all of it happens or none of it.
    batch: async (statements: { run(): unknown }[]) => {
      raw.exec('BEGIN');
      try {
        const results = statements.map((s) => s.run());
        raw.exec('COMMIT');
        return results;
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      }
    },
  };
  return { db: db as unknown as D1Database, raw };
}

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const C = 'c'.repeat(32);
const NAMES: Record<string, string> = { [A]: 'Asha', [B]: 'Ravi', [C]: 'Mina' };

/** A finished game: who was in it, and which of them won. */
function game(id: string, pids: string[], winners: string[], more: Partial<Played> = {}, quitters: string[] = []): Played {
  return {
    game: id,
    family: 'ludo',
    who: 'friends',
    table: '2',
    players: pids.map((pid) => ({ pid, name: NAMES[pid], won: winners.includes(pid), quit: quitters.includes(pid) })),
    ...more,
  };
}

let db: D1Database;
let raw: DatabaseSync;
let now: number;
const write = (played: Played) => writeGame(db, played, ++now);

beforeEach(() => {
  ({ db, raw } = database());
  now = 1000;
});

describe("the players' records", () => {
  it('are empty for a player nobody has counted a game for', async () => {
    expect(await readRecord(db, A)).toEqual({ standings: {}, friends: [] });
  });

  it('count a game for everyone in it, a win for the winner, and tell each how they now stand', async () => {
    const counted = await write(game('g1', [A, B], [A]));
    expect(counted.get(A)).toMatchObject({ family: 'ludo', standing: { played: 1, won: 1, streak: 1, best: 1 } });
    expect(counted.get(B)).toMatchObject({ family: 'ludo', standing: { played: 1, won: 0, streak: 0, best: 0 } });
    expect((await readRecord(db, A)).standings.ludo).toEqual(counted.get(A)!.standing);
  });

  it('break the count down by who it was with and by the table, each adding up to the whole', async () => {
    await write(game('g1', [A, B], [A]));
    await write(game('g2', [A, B], [B], { who: 'anyone' }));
    await write(game('g3', [A, B, C], [A], { table: '4' }));
    await write(game('g4', [A, B], [A], { table: 'teams' }));
    const { ludo } = (await readRecord(db, A)).standings;
    expect(ludo).toEqual({
      played: 4,
      won: 3,
      streak: 2,
      best: 2,
      anyone: [1, 0],
      friends: [3, 3],
      table: { '2': [2, 1], '3': [0, 0], '4': [1, 1], '5': [0, 0], '6': [0, 0], teams: [1, 1] },
    });
    const sum = (cells: [number, number][]) => cells.reduce(([p, w], [played, won]) => [p + played, w + won], [0, 0]);
    expect(sum(Object.values(ludo!.table))).toEqual([ludo!.played, ludo!.won]);
    expect(sum([ludo!.anyone, ludo!.friends])).toEqual([ludo!.played, ludo!.won]);
  });

  it('keep the run of wins, end it at a loss, and remember the longest', async () => {
    for (const [i, won] of [true, true, true, false, true].entries()) await write(game(`g${i}`, [A, B], won ? [A] : [B]));
    expect((await readRecord(db, A)).standings.ludo).toMatchObject({ played: 5, won: 4, streak: 1, best: 3 });
    expect((await readRecord(db, B)).standings.ludo).toMatchObject({ played: 5, won: 1, streak: 0, best: 1 });
  });

  it('count Ludo and Snakes & Ladders apart', async () => {
    await write(game('g1', [A, B], [A]));
    await write(game('g2', [A, B], [B], { family: 'snakes' }));
    const { standings, friends } = await readRecord(db, A);
    expect(standings.ludo).toMatchObject({ played: 1, won: 1 });
    expect(standings.snakes).toMatchObject({ played: 1, won: 0 });
    expect(friends).toEqual([{ pid: B, name: 'Ravi', ludo: [1, 1, 0], snakes: [1, 0, 1], at: now }]);
  });

  it('count a game once, however often it is written', async () => {
    const first = await write(game('g1', [A, B], [A]));
    const second = await write(game('g1', [A, B], [A]));
    expect(first.size).toBe(2);
    // Nobody is told twice either.
    expect(second.size).toBe(0);
    const { standings, friends } = await readRecord(db, A);
    expect(standings.ludo).toMatchObject({ played: 1, won: 1, streak: 1 });
    expect(friends[0].ludo).toEqual([1, 1, 0]);
  });

  it('count against a player who walks out on strangers, where nobody sees it', async () => {
    await write(game('g1', [A, B], [A], { who: 'anyone' }, [B]));
    const row = raw.prepare('SELECT quits, played, won FROM tallies WHERE pid = ?').get(B);
    expect(row).toEqual({ quits: 1, played: 1, won: 0 });
    expect(JSON.stringify(await readRecord(db, B))).not.toContain('quit');
  });
});

describe('two friends', () => {
  it('have one count between them, which each sees from their own side', async () => {
    await write(game('g1', [A, B], [A]));
    await write(game('g2', [B, A], [B]));
    await write(game('g3', [A, B], [A]));
    const [mine, theirs] = [await readRecord(db, A), await readRecord(db, B)];
    expect(mine.friends).toEqual([{ pid: B, name: 'Ravi', ludo: [3, 2, 1], snakes: [0, 0, 0], at: now }]);
    expect(theirs.friends).toEqual([{ pid: A, name: 'Asha', ludo: [3, 1, 2], snakes: [0, 0, 0], at: now }]);
    expect(raw.prepare('SELECT COUNT(*) AS n FROM pairs').get()).toEqual({ n: 1 });
  });

  it('are not counted against each other when both won, as team-mates do, or when neither did', async () => {
    await write(game('g1', [A, B, C], [A, B], { table: 'teams' }));
    await write(game('g2', [A, B, C], [], { table: '4' }));
    const { friends } = await readRecord(db, A);
    const of = (pid: string) => friends.find((f) => f.pid === pid)!.ludo;
    // Asha and Ravi won together: two games together, and neither beat the other.
    expect(of(B)).toEqual([2, 0, 0]);
    // Mina was beaten by both in the first.
    expect(of(C)).toEqual([2, 1, 0]);
  });

  it('are told about each other when the game is counted, and are known by the names they last played under', async () => {
    await write(game('g1', [A, B, C], [C], { table: '3' }));
    NAMES[B] = 'Ravindra';
    const counted = await write(game('g2', [A, B], [B]));
    NAMES[B] = 'Ravi';
    expect(counted.get(A)!.friends).toEqual([{ pid: B, name: 'Ravindra', ludo: [2, 0, 1], snakes: [0, 0, 0], at: now }]);
    const { friends } = await readRecord(db, A);
    // The latest first.
    expect(friends.map((f) => f.name)).toEqual(['Ravindra', 'Mina']);
  });

  it('are not kept track of when they are strangers', async () => {
    const counted = await write(game('g1', [A, B], [A], { who: 'anyone' }));
    expect(counted.get(A)!.friends).toEqual([]);
    expect((await readRecord(db, A)).friends).toEqual([]);
  });
});

describe('deleting', () => {
  it('removes a player from the records and from every pair, and leaves the others as they were', async () => {
    await write(game('g1', [A, B, C], [A], { table: '3' }));
    await db.batch(forgetStatements(db, A));
    expect(await readRecord(db, A)).toEqual({ standings: {}, friends: [] });
    const left = await readRecord(db, B);
    expect(left.standings.ludo).toMatchObject({ played: 1 });
    expect(left.friends.map((f) => f.name)).toEqual(['Mina']);
  });

  it('is not undone by a game that was still on: nothing is written back, for them or about them', async () => {
    await write(game('g1', [A, B], [A]));
    await db.batch(forgetStatements(db, A));
    raw.prepare('INSERT INTO forgotten (pid, at) VALUES (?, ?)').run(A, now);
    const counted = await write(game('g2', [A, B], [A]));
    expect(counted.has(A)).toBe(false);
    expect(await readRecord(db, A)).toEqual({ standings: {}, friends: [] });
    // The other player's game still counts, and names nobody.
    expect(counted.get(B)).toMatchObject({ standing: { played: 2 }, friends: [] });
    expect((await readRecord(db, B)).friends).toEqual([]);
  });

  it('happens by itself to what nobody has added to for a long time', async () => {
    await write(game('g1', [A, B], [A]));
    const old = now;
    await write(game('g2', [A, C], [A]));
    await db.batch(sweepStatements(db, old));
    expect((await readRecord(db, B)).standings).toEqual({});
    expect((await readRecord(db, A)).standings.ludo).toMatchObject({ played: 2 });
    expect((await readRecord(db, A)).friends.map((f) => f.name)).toEqual(['Mina']);
  });
});
