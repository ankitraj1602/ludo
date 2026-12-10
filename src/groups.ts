// Groups: the people someone has played with in a room, remembered so that the
// same people can play again with one tap, and their scoreboard.
//
// A group is made the first time its people start a game in a room. The game
// server keeps it, with its scoreboard, in a room of the group's own: tap the
// group and the phone goes straight there, and so do the others when they tap
// it on theirs. Nobody has to pass a number round again, and only the group's
// members are let in.
//
// What is kept here is this phone's copy, so that the groups and their scores
// can be shown without asking the server. The server's word replaces it
// whenever the phone hears from the group's room.

import { MAX_PLAYERS } from './engine/game';
import { isId } from './matchmaking/protocol';
import { playerId } from './player';
import { load, save } from './storage';
import { type Cell, cleanName, cleanSettings, type GroupWire, type Member } from './table/protocol';

export type { GroupWire, Member };

export interface Group extends GroupWire {
  /** When this phone last played in the group, for listing the most recent first. */
  used: number;
}

export interface Standing extends Member {
  games: number;
  wins: number;
}

/** A phone keeps this many groups, dropping the ones unused for longest. */
export const MAX_GROUPS = 12;
const MOST = 1_000_000;
const KEY = 'groups';

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const count = (x: unknown): number => (Number.isInteger(x) && (x as number) > 0 ? Math.min(x as number, MOST) : 0);

/** Check a group that came from the server or from storage. Returns null unless it is sound. */
export function parseGroup(raw: unknown): GroupWire | null {
  if (!isObject(raw) || !isId(raw.id) || !Array.isArray(raw.members)) return null;
  if (raw.members.length < 2 || raw.members.length > MAX_PLAYERS) return null;
  const members: Member[] = [];
  for (const m of raw.members as unknown[]) {
    if (!isObject(m) || !isId(m.pid) || members.some((known) => known.pid === m.pid)) return null;
    members.push({ pid: m.pid, name: cleanName(m.name) });
  }
  // Only the scores of members are kept, so the board cannot be made to grow without bound.
  const score: Record<string, Cell> = {};
  if (isObject(raw.score)) {
    for (const m of members) {
      const cell = raw.score[m.pid];
      if (!Array.isArray(cell)) continue;
      const games = count(cell[0]);
      if (games) score[m.pid] = [games, Math.min(games, count(cell[1]))];
    }
  }
  return { id: raw.id, members, table: cleanSettings(raw.table, members.length), score };
}

/** The members with their games and wins, the one with the most wins first. */
export function standings(group: GroupWire): Standing[] {
  return group.members
    .map((m): Standing => ({ ...m, games: group.score[m.pid]?.[0] ?? 0, wins: group.score[m.pid]?.[1] ?? 0 }))
    .sort((a, b) => b.wins - a.wins || a.games - b.games || a.name.localeCompare(b.name));
}

/** Games the group has played: the most any member has taken part in. */
export const gamesOf = (group: GroupWire): number => Math.max(0, ...standings(group).map((s) => s.games));

// ------------------------------------------------------------------ on the device

/** The groups kept on this phone that its player is a member of, the most recently used first. */
export function groups(): Group[] {
  const raw = load(KEY);
  if (!Array.isArray(raw)) return [];
  const me = playerId();
  const list: Group[] = [];
  for (const item of raw as unknown[]) {
    const group = parseGroup(item);
    if (!group || list.some((g) => g.id === group.id) || !group.members.some((m) => m.pid === me)) continue;
    list.push({ ...group, used: count((item as { used?: unknown }).used) });
  }
  return list.sort((a, b) => b.used - a.used);
}

export const findGroup = (id: string): Group | null => groups().find((g) => g.id === id) ?? null;

export function removeGroup(id: string): void {
  save(
    KEY,
    groups().filter((g) => g.id !== id),
  );
}

/**
 * Keep a group, in place of the copy this phone has. `scores` says whether
 * what came with it is the group's scoreboard as its own room knows it. A
 * game that is just starting in a room with a number cannot say that yet, so
 * the scores this phone had are kept until the real ones arrive.
 */
export function keepGroup(group: GroupWire, scores = true, now = Date.now()): Group {
  const known = groups();
  const old = known.find((g) => g.id === group.id);
  const { id, members, table } = group;
  const kept: Group = { id, members, table, score: scores || !old ? group.score : old.score, used: now };
  save(KEY, [kept, ...known.filter((g) => g.id !== id)].slice(0, MAX_GROUPS));
  return kept;
}
