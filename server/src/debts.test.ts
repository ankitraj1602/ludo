import { describe, expect, it } from 'vitest';
import { type Debt, Debts, type Ledger, MOST_OWED, RETRY_MS } from './debts';

function ledger(): Ledger & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async <T>(key: string) => structuredClone(data.get(key)) as T | undefined,
    put: async (key, value) => void data.set(key, structuredClone(value)),
    delete: async (key) => data.delete(key),
  };
}

const debt = (game: string): Debt => ({
  type: 'result',
  game,
  family: 'ludo',
  who: 'anyone',
  table: '2',
  at: 1,
  players: [{ pid: 'p', name: 'P', won: true, quit: false }],
});

/** A place results are written to that can be made to fail. */
function setup(storage = ledger()) {
  const world = { down: true, paid: [] as string[], lost: [] as string[], storage };
  const debts = new Debts(
    storage,
    async (d) => {
      if (world.down) throw new Error('down');
      world.paid.push(d.game);
    },
    (d) => void world.lost.push(d.game),
  );
  return { world, debts };
}

describe('results that could not be written', () => {
  it('owes nothing to begin with', async () => {
    const { debts, world } = setup();
    expect(await debts.next()).toBeNull();
    await debts.settle(1_000_000);
    expect(world.paid).toEqual([]);
  });

  it('are tried again when their time comes, and not before', async () => {
    const { debts, world } = setup();
    expect(await debts.owe(debt('g1'), 1000)).toBe(1000 + RETRY_MS[0]);
    expect(await debts.next()).toBe(1000 + RETRY_MS[0]);
    world.down = false;
    await debts.settle(1000 + RETRY_MS[0] - 1);
    expect(world.paid).toEqual([]);
    await debts.settle(1000 + RETRY_MS[0]);
    expect(world.paid).toEqual(['g1']);
    expect(await debts.next()).toBeNull();
    expect(world.storage.data.size).toBe(0);
  });

  it('wait longer after each failure, and are given up in the end', async () => {
    const { debts, world } = setup();
    let now = 0;
    let due = await debts.owe(debt('g1'), now);
    for (let tries = 1; tries < RETRY_MS.length; tries++) {
      now = due;
      await debts.settle(now);
      due = (await debts.next())!;
      expect(due - now).toBe(RETRY_MS[tries]);
    }
    expect(world.lost).toEqual([]);
    await debts.settle(due);
    expect(world.lost).toEqual(['g1']);
    expect(await debts.next()).toBeNull();
  });

  it('are still owed after the server has slept', async () => {
    const first = setup();
    await first.debts.owe(debt('g1'), 0);
    const second = setup(first.world.storage);
    second.world.down = false;
    expect(await second.debts.next()).toBe(RETRY_MS[0]);
    await second.debts.settle(RETRY_MS[0]);
    expect(second.world.paid).toEqual(['g1']);
  });

  it('are each tried on their own', async () => {
    const { debts, world } = setup();
    await debts.owe(debt('g1'), 0);
    await debts.owe(debt('g2'), 10_000);
    world.down = false;
    await debts.settle(RETRY_MS[0]);
    expect(world.paid).toEqual(['g1']);
    expect(await debts.next()).toBe(10_000 + RETRY_MS[0]);
  });

  it('cannot pile up without end', async () => {
    const { debts, world } = setup();
    for (let i = 0; i <= MOST_OWED; i++) await debts.owe(debt(`g${i}`), i);
    expect(world.lost).toEqual(['g0']);
    world.down = false;
    await debts.settle(1e12);
    expect(world.paid).toHaveLength(MOST_OWED);
  });
});
