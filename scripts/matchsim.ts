// Tries the matchmaking service against simulated crowds, on a simulated clock.
//
//   npm run matchsim                       every format, from a nearly empty game to a busy one
//   npm run matchsim -- --format table --rates 1,10 --players 50000
//   npm run matchsim -- --max 20000 --min 4000 --patience 2     try other waiting times (milliseconds)
//
// Players arrive at random at a steady rate (a Poisson process), ask the
// service for a game and then behave as phones do: each takes a moment to
// connect to the table it was sent to, and a few give up or lose their
// connection while waiting. For each rate the report shows:
//   wait      how long a player waited before the game started (average, and the slowest 5%)
//   people    how many of the seats went to people; the rest go to computer players
//   company   how many players had at least one other person in their game
//   cost      requests and database updates per player: what a server would be billed for
//
// Options: --abandon 0.05 (share of players who vanish while waiting)  --seed 1

import { FORMATS, type FormatId, PROTOCOL } from '../src/matchmaking/protocol';
import { Matchmaker, TUNING, type Tuning } from '../src/matchmaking/service';
import { MemoryStore } from '../src/matchmaking/store';
import { seeded } from './arena';

/** How long a phone takes to connect to its table. */
const CONNECT_MS: [number, number] = [150, 1200];

interface Table {
  startsAt: number;
  started: boolean;
  people: number;
  seats: number;
}

interface Player {
  arrived: number;
  requests: number;
  /** Set when the player's game starts. */
  started?: number;
  table?: Table;
}

type Event = { at: number; run: () => Promise<void> };

async function simulate(format: FormatId, perMinute: number, players: number, abandon: number, tuning: Tuning, seed: number) {
  const rand = seeded(seed);
  const store = new MemoryStore();
  const clock = { now: 0 };
  let ids = 0;
  const service = new Matchmaker(
    store,
    () => clock.now,
    tuning,
    () => `lobby${String(++ids).padStart(10, '0')}`,
  );
  const tables = new Map<string, Table>();
  const people: Player[] = [];
  const events: Event[] = [];
  const later = (at: number, run: () => Promise<void>): void => {
    events.push({ at, run });
  };
  const between = ([lo, hi]: [number, number]) => lo + rand() * (hi - lo);

  const ask = async (n: number, dead?: string): Promise<void> => {
    const player = people[n];
    player.requests++;
    const reply = await service.join({ v: PROTOCOL, format, peer: `player${String(n).padStart(10, '0')}`, ...(dead ? { dead } : {}) });
    if (!reply.ok) throw new Error(reply.error);
    let table = tables.get(reply.lobby);
    if (!table) {
      table = { startsAt: clock.now + reply.waitMs, started: false, people: 0, seats: reply.seats };
      tables.set(reply.lobby, table);
    }
    const at = table;
    const connected = clock.now + between(CONNECT_MS);
    later(connected, async () => {
      // Too late: the game has started without this player, who queues again. The table tells the service itself.
      if (at.started || clock.now > at.startsAt) {
        await service.close(format, reply.lobby);
        return ask(n);
      }
      at.people++;
      if (at.people === at.seats) at.startsAt = clock.now;
      // A few give up while they wait. The table sees them go and hands their place back.
      const quits = rand() < abandon ? clock.now + rand() * Math.max(0, at.startsAt - clock.now) : Infinity;
      if (quits < at.startsAt && at.people < at.seats) {
        later(quits, async () => {
          if (at.started) return;
          at.people--;
          await service.leave({ v: PROTOCOL, format, lobby: reply.lobby, peer: `player${String(n).padStart(10, '0')}` });
        });
        return;
      }
      const begin = async (): Promise<void> => {
        // The table may have filled, and so started, before the time first set for it.
        if (!at.started && clock.now < at.startsAt) return later(at.startsAt, begin);
        at.started = true;
        player.started ??= Math.max(connected, at.startsAt);
        player.table = at;
      };
      later(at.startsAt, begin);
    });
  };

  let at = 0;
  for (let n = 0; n < players; n++) {
    at += (-Math.log(1 - rand()) * 60_000) / perMinute;
    const arrived = at;
    later(arrived, () => {
      people.push({ arrived, requests: 0 });
      return ask(people.length - 1);
    });
  }
  // Run events in time order. New ones are added as it goes, so pick the earliest each time round.
  events.sort((a, b) => b.at - a.at);
  while (events.length) {
    const event = events.pop()!;
    clock.now = Math.max(clock.now, event.at);
    const before = events.length;
    await event.run();
    if (events.length !== before) events.sort((a, b) => b.at - a.at);
  }

  const played = people.filter((p) => p.started !== undefined && p.table);
  const waits = played.map((p) => p.started! - p.arrived).sort((a, b) => a - b);
  const started = [...tables.values()].filter((t) => t.started && t.people > 0);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  return {
    wait: mean(waits) / 1000,
    slow: (waits[Math.floor(waits.length * 0.95)] ?? 0) / 1000,
    people: mean(started.map((t) => t.people)),
    seats: FORMATS[format].seats,
    full: started.filter((t) => t.people === t.seats).length / Math.max(1, started.length),
    company: played.filter((p) => p.table!.people > 1).length / Math.max(1, played.length),
    requests: mean(people.map((p) => p.requests)),
    updates: store.updates / people.length,
    lost: 1 - played.length / people.length,
  };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const value = (name: string, fallback: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
  const formats = (args.includes('--format') ? [value('format', 'table')] : Object.keys(FORMATS)) as FormatId[];
  const rates = value('rates', '0.2,1,3,10,30,120').split(',').map(Number);
  const players = Number(value('players', '20000'));
  const abandon = Number(value('abandon', '0.05'));
  const tuning: Tuning = {
    ...TUNING,
    minWaitMs: Number(value('min', String(TUNING.minWaitMs))),
    maxWaitMs: Number(value('max', String(TUNING.maxWaitMs))),
    patience: Number(value('patience', String(TUNING.patience))),
  };
  console.log(
    `players=${players} per rate  abandon=${abandon}  wait ${tuning.minWaitMs / 1000}-${tuning.maxWaitMs / 1000}s  patience=${tuning.patience}`,
  );
  for (const format of formats) {
    if (!FORMATS[format]) throw new Error(`unknown format "${format}"; choose from ${Object.keys(FORMATS).join(', ')}`);
    console.log('');
    console.log(`${format} (${FORMATS[format].seats} seats)`);
    console.log('  arriving/min   wait avg / slowest 5%   people per game   full games   had company   requests   db updates');
    for (const rate of rates) {
      const r = await simulate(format, rate, players, abandon, tuning, Number(value('seed', '1')));
      console.log(
        `  ${String(rate).padStart(12)}   ${r.wait.toFixed(1).padStart(6)}s / ${r.slow.toFixed(1).padStart(5)}s      ` +
          `${r.people.toFixed(2)} of ${r.seats}         ${(r.full * 100).toFixed(0).padStart(3)}%          ${(r.company * 100).toFixed(0).padStart(3)}%` +
          `        ${r.requests.toFixed(2)}       ${r.updates.toFixed(2)}${r.lost > 0.001 ? `   (${(r.lost * 100).toFixed(1)}% gave up)` : ''}`,
      );
    }
  }
}

void main();
