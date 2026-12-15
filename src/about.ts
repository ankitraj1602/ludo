// What the game says about a player, worked out from how they have done. It is
// the one line on the card that opens when their picture is tapped. Nobody
// writes it, so there is nothing in it to report, and it is made of the two
// numbers that stand beside it and of which game they play.

import type { About } from './table/protocol';

export const LINES = ['first', 'starter', 'strong', 'veteran', 'snakes', 'ludo', 'steady'] as const;
export type Line = (typeof LINES)[number];

export interface Summary {
  played: number;
  won: number;
  line: Line;
}

const STARTER = 5;
const VETERAN = 100;
/** Enough games for winning half of them to mean something. */
const PROVEN = 10;

const whole = (n: unknown): number => (Number.isFinite(n) ? Math.max(0, Math.floor(n as number)) : 0);

/** Both games together, and the first line that fits. Nothing unkind is ever said. */
export function summary(about: About): Summary {
  const ludo = whole(about.ludo[0]);
  const snakes = whole(about.snakes[0]);
  const played = ludo + snakes;
  const won = Math.min(played, whole(about.ludo[1]) + whole(about.snakes[1]));
  return { played, won, line: lineOf(ludo, snakes, won) };
}

function lineOf(ludo: number, snakes: number, won: number): Line {
  const played = ludo + snakes;
  if (!played) return 'first';
  if (played < STARTER) return 'starter';
  if (played >= PROVEN && won * 2 >= played) return 'strong';
  if (played >= VETERAN) return 'veteran';
  if (snakes > ludo * 2) return 'snakes';
  if (ludo > snakes * 2) return 'ludo';
  return 'steady';
}
