// D1 for the tests: the statements are run for real, against SQLite as D1 is,
// with the tables the migrations make. Only the wrapping is pretended: what D1
// calls a prepared statement, a batch and a result.

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

type Value = string | number | null;

export function database(): { db: D1Database; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  const folder = join(dirname(fileURLToPath(import.meta.url)), '../migrations');
  for (const file of readdirSync(folder).sort()) raw.exec(readFileSync(join(folder, file), 'utf8'));

  const statement = (sql: string, values: Value[] = []) => {
    const run = () => {
      const prepared = raw.prepare(sql);
      // A statement that returns rows is read; one that does not is run, and says how many rows it changed.
      if (/^\s*SELECT|RETURNING/i.test(sql)) return { results: prepared.all(...values), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(prepared.run(...values).changes) } };
    };
    return {
      bind: (...bound: Value[]) => statement(sql, bound),
      run,
      all: async () => run(),
      first: async () => run().results[0] ?? null,
    };
  };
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
