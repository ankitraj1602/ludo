// The players' records, in the database.
//
// Two tables, and nothing is kept of any single game:
//
//   tallies   one row for each player and game (Ludo, Snakes & Ladders): how
//             many they played against people and how many they won, in all
//             and broken down by who it was with and by the table.
//   pairs     one row for each two people who have played in a room together:
//             how many games, and how many each won when the other did not.
//
// A finished game is one batch: a row for each person in it, and for a game
// among friends a row for each two of them. Every statement adds to what is
// there in one step, so two games that end at the same moment both count, and
// every statement names its game, so a game written twice counts once.
//
// At a million players the cost is what a game costs today (see the README):
// rows written, of which this is one for each player and game.

import {
  type About,
  type Cell,
  FAMILIES,
  type Family,
  type FriendRecord,
  MOST_FRIENDS,
  type Standing,
  TABLE_KEYS,
  type TableKey,
  type Versus,
} from '../../src/table/protocol';
import type { Played } from '../../src/table/table';

/** The columns that count games at each kind of table: played and won. `t` is a game in teams. */
const TABLE_COLUMNS: Record<TableKey, [played: string, won: string]> = {
  '2': ['p2', 'w2'],
  '3': ['p3', 'w3'],
  '4': ['p4', 'w4'],
  '5': ['p5', 'w5'],
  '6': ['p6', 'w6'],
  teams: ['pt', 'wt'],
};
const COUNTS = ['played', 'won', 'streak', 'best', 'ap', 'aw', 'fp', 'fw', ...TABLE_KEYS.flatMap((key) => TABLE_COLUMNS[key])];

// ?1 player, ?2 game family, ?3 won (0 or 1), ?4 now, ?5 the game's name, ?6 with strangers (0 or 1),
// ?7 walked out (0 or 1), ?8 to ?13 one for the table it was played at and nought for the others.
//
// A game already counted (`last`) changes nothing and returns no row. Nor does the game of a player who has
// just had their data deleted: it was still on when they asked, and is not written back.
const TALLY = `
  INSERT INTO tallies (pid, family, played, won, streak, best, ap, aw, fp, fw,
    ${TABLE_KEYS.flatMap((key) => TABLE_COLUMNS[key]).join(', ')}, quits, at, last)
  SELECT ?1, ?2, 1, ?3, ?3, ?3, ?6, ?6 * ?3, 1 - ?6, (1 - ?6) * ?3,
    ${TABLE_KEYS.map((_, i) => `?${8 + i}, ?${8 + i} * ?3`).join(', ')}, ?7, ?4, ?5
  WHERE NOT EXISTS (SELECT 1 FROM forgotten WHERE pid = ?1)
  ON CONFLICT (pid, family) DO UPDATE SET
    played = played + 1,
    won = won + ?3,
    streak = CASE WHEN ?3 = 1 THEN streak + 1 ELSE 0 END,
    best = MAX(best, CASE WHEN ?3 = 1 THEN streak + 1 ELSE 0 END),
    ap = ap + ?6, aw = aw + ?6 * ?3,
    fp = fp + 1 - ?6, fw = fw + (1 - ?6) * ?3,
    ${TABLE_KEYS.map((key, i) => `${TABLE_COLUMNS[key][0]} = ${TABLE_COLUMNS[key][0]} + ?${8 + i}, ${TABLE_COLUMNS[key][1]} = ${TABLE_COLUMNS[key][1]} + ?${8 + i} * ?3`).join(',\n    ')},
    quits = quits + ?7,
    at = ?4,
    last = ?5
  WHERE last IS NOT ?5
  RETURNING ${COUNTS.join(', ')}`;

const PAIR_COUNTS = 'a, b, a_name, b_name, lg, la, lb, sg, sa, sb, at';

// The two are kept in one order, `a` before `b`, so that there is one row for them whoever is asking.
// ?1 a, ?2 b, ?3 and ?4 their names, ?5 Ludo (1) or Snakes & Ladders (0), ?6 a won and b did not,
// ?7 b won and a did not, ?8 now, ?9 the game's name.
const PAIR = `
  INSERT INTO pairs (a, b, a_name, b_name, lg, la, lb, sg, sa, sb, at, last)
  SELECT ?1, ?2, ?3, ?4, ?5, ?5 * ?6, ?5 * ?7, 1 - ?5, (1 - ?5) * ?6, (1 - ?5) * ?7, ?8, ?9
  WHERE NOT EXISTS (SELECT 1 FROM forgotten WHERE pid IN (?1, ?2))
  ON CONFLICT (a, b) DO UPDATE SET
    a_name = ?3, b_name = ?4,
    lg = lg + ?5, la = la + ?5 * ?6, lb = lb + ?5 * ?7,
    sg = sg + 1 - ?5, sa = sa + (1 - ?5) * ?6, sb = sb + (1 - ?5) * ?7,
    at = ?8,
    last = ?9
  WHERE last IS NOT ?9
  RETURNING ${PAIR_COUNTS}`;

type TallyRow = Record<string, number>;
interface PairRow {
  a: string;
  b: string;
  a_name: string;
  b_name: string;
  lg: number;
  la: number;
  lb: number;
  sg: number;
  sa: number;
  sb: number;
  at: number;
}

const cell = (row: TallyRow, played: string, won: string): Cell => [row[played] ?? 0, row[won] ?? 0];

function standingOf(row: TallyRow): Standing {
  return {
    played: row.played ?? 0,
    won: row.won ?? 0,
    streak: row.streak ?? 0,
    best: row.best ?? 0,
    anyone: cell(row, 'ap', 'aw'),
    friends: cell(row, 'fp', 'fw'),
    table: Object.fromEntries(TABLE_KEYS.map((key) => [key, cell(row, ...TABLE_COLUMNS[key])])) as Record<TableKey, Cell>,
  };
}

/** The two as one of them sees it: the other one, and the wins the right way round. */
function friendOf(row: PairRow, me: string): FriendRecord {
  const first = row.a === me;
  const versus = (games: number, a: number, b: number): Versus => (first ? [games, a, b] : [games, b, a]);
  return {
    pid: first ? row.b : row.a,
    name: first ? row.b_name : row.a_name,
    ludo: versus(row.lg, row.la, row.lb),
    snakes: versus(row.sg, row.sa, row.sb),
    at: row.at,
  };
}

/** What a player is told when a game of theirs has been counted. */
export interface Counted {
  family: Family;
  standing: Standing;
  friends: FriendRecord[];
}

/**
 * Write a finished game into the records of the people who played it, in one
 * batch. Returns, by player, their record as it now stands; a player is
 * missing from it if this game had been counted for them before, or if they
 * have had their data deleted. Throws if the database could not be written.
 */
export async function writeGame(db: D1Database, game: Played, at: number): Promise<Map<string, Counted>> {
  const tally = db.prepare(TALLY);
  const pair = db.prepare(PAIR);
  const ludo = game.family === 'ludo' ? 1 : 0;
  const statements = game.players.map((p) =>
    tally.bind(
      p.pid,
      game.family,
      p.won ? 1 : 0,
      at,
      game.game,
      game.who === 'anyone' ? 1 : 0,
      p.quit ? 1 : 0,
      ...TABLE_KEYS.map((key) => (key === game.table ? 1 : 0)),
    ),
  );
  // Strangers are not kept track of against each other: they never meet again.
  if (game.who === 'friends') {
    for (const [i, x] of game.players.entries()) {
      for (const y of game.players.slice(i + 1)) {
        if (x.pid === y.pid) continue;
        const [a, b] = x.pid < y.pid ? [x, y] : [y, x];
        statements.push(pair.bind(a.pid, b.pid, a.name, b.name, ludo, a.won && !b.won ? 1 : 0, b.won && !a.won ? 1 : 0, at, game.game));
      }
    }
  }
  const results = await db.batch<TallyRow | PairRow>(statements);
  const pairs = results.slice(game.players.length).flatMap((result) => (result.results ?? []) as PairRow[]);
  const counted = new Map<string, Counted>();
  game.players.forEach((p, i) => {
    const row = results[i]?.results?.[0] as TallyRow | undefined;
    if (!row) return;
    const friends = pairs.filter((row) => row.a === p.pid || row.b === p.pid).map((row) => friendOf(row, p.pid));
    counted.set(p.pid, { family: game.family, standing: standingOf(row), friends });
  });
  return counted;
}

/** Everything the records hold about one player: their record in each game they have played, and their friends, the latest first. */
export async function readRecord(
  db: D1Database,
  pid: string,
): Promise<{ standings: Partial<Record<Family, Standing>>; friends: FriendRecord[] }> {
  const [tallies, pairs] = await db.batch<TallyRow | PairRow>([
    db.prepare(`SELECT family, ${COUNTS.join(', ')} FROM tallies WHERE pid = ?1`).bind(pid),
    // Two halves, each found by an index, rather than one search of the whole table.
    db
      .prepare(
        `SELECT ${PAIR_COUNTS} FROM (
           SELECT ${PAIR_COUNTS} FROM pairs WHERE a = ?1
           UNION ALL
           SELECT ${PAIR_COUNTS} FROM pairs WHERE b = ?1
         ) ORDER BY at DESC LIMIT ?2`,
      )
      .bind(pid, MOST_FRIENDS),
  ]);
  const standings: Partial<Record<Family, Standing>> = {};
  for (const row of (tallies.results ?? []) as (TallyRow & { family?: unknown })[]) {
    const family = FAMILIES.find((name) => name === row.family);
    if (family) standings[family] = standingOf(row);
  }
  return { standings, friends: ((pairs.results ?? []) as PairRow[]).map((row) => friendOf(row, pid)) };
}

/** What others at a table may know of a player: games against people and how many were won, and nothing else of the record. */
export async function readAbout(db: D1Database, pid: string): Promise<About> {
  const rows = await db
    .prepare('SELECT family, played, won FROM tallies WHERE pid = ?1')
    .bind(pid)
    .all<{ family: string; played: number; won: number }>();
  const of = (family: Family): Cell => {
    const row = rows.results.find((x) => x.family === family);
    return row ? [row.played, row.won] : [0, 0];
  };
  return { ludo: of('ludo'), snakes: of('snakes') };
}

/** The statements that remove a player from the records: their own rows, and every pair they are one of. */
export function forgetStatements(db: D1Database, pid: string): D1PreparedStatement[] {
  return [
    db.prepare('DELETE FROM tallies WHERE pid = ?1').bind(pid),
    db.prepare('DELETE FROM pairs WHERE a = ?1').bind(pid),
    db.prepare('DELETE FROM pairs WHERE b = ?1').bind(pid),
  ];
}

/** The statements that remove what nobody has added to since `before`. */
export function sweepStatements(db: D1Database, before: number): D1PreparedStatement[] {
  return [db.prepare('DELETE FROM tallies WHERE at <= ?1').bind(before), db.prepare('DELETE FROM pairs WHERE at <= ?1').bind(before)];
}
