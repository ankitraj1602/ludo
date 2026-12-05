// How each member of the cast plays at each level: what it values and how it behaves at the table.
// Written by scripts/tune.ts (npm run tune -- --write). Do not edit by hand.

import type { Character, Level } from './bots';
import type { BotId } from './cast';

export const CHARACTER: Record<BotId, Record<Level, Character>> = {
  dadi: {
    easy: { eval: { base: 12, step: 1, column: 14, home: 15, safe: 6, riskBase: 12.8, riskStep: 1.04, rival: 0.225, spare: 1 }, depth: 0, insight: 0, focus: 0.5, slip: 36, pressure: 0.3, nerve: 9, grudge: 0.3, plans: { hunt: 0.3, guard: 1.2, sprint: 0.4 }, commit: 0.8, tell: 0.3, bluff: 0 },
    pro: { eval: { base: 12, step: 1, column: 14, home: 15, safe: 6, riskBase: 16, riskStep: 1.3, rival: 0.45, spare: 1 }, depth: 1, insight: 15, focus: 1, slip: 12, pressure: 0.6, nerve: 9, grudge: 0.3, plans: { hunt: 0.3, guard: 1.2, sprint: 0.4 }, commit: 0.8, tell: 0.3, bluff: 0 },
    legend: { eval: { base: 12, step: 1, column: 14, home: 15, safe: 6, riskBase: 16, riskStep: 1.3, rival: 0.45, spare: 1 }, depth: 1, insight: 100, focus: 2, slip: 6, pressure: 0.75, nerve: 3.6, grudge: 0.3, plans: { hunt: 0.3, guard: 1.2, sprint: 0.4 }, commit: 0.8, tell: 0.3, bluff: 0 },
  },
  rocky: {
    easy: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 2, riskBase: 4.8, riskStep: 0.4, rival: 0.5, spare: 1 }, depth: 0, insight: 0, focus: 0.5, slip: 42, pressure: 0.9, nerve: 10.8, grudge: 1, plans: { hunt: 1.5, guard: 0.2, sprint: 0.5 }, commit: 1, tell: 0.8, bluff: 0 },
    pro: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 2, riskBase: 6, riskStep: 0.5, rival: 1, spare: 1 }, depth: 1, insight: 15, focus: 1, slip: 14, pressure: 1.8, nerve: 10.8, grudge: 1, plans: { hunt: 1.5, guard: 0.2, sprint: 0.5 }, commit: 1, tell: 0.8, bluff: 0 },
    legend: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 2, riskBase: 6, riskStep: 0.5, rival: 1, spare: 1 }, depth: 1, insight: 100, focus: 2, slip: 7, pressure: 2.25, nerve: 4.32, grudge: 1, plans: { hunt: 1.5, guard: 0.2, sprint: 0.5 }, commit: 1, tell: 0.8, bluff: 0 },
  },
  mei: {
    easy: { eval: { base: 8, step: 1.3, column: 12, home: 25, safe: 2, riskBase: 5.6, riskStep: 0.48, rival: 0.15, spare: 1 }, depth: 0, insight: 0, focus: 0.5, slip: 30, pressure: 0.2, nerve: 14.4, grudge: 0.2, plans: { hunt: 0.4, guard: 0.3, sprint: 1.5 }, commit: 0.8, tell: 0.6, bluff: 0 },
    pro: { eval: { base: 8, step: 1.3, column: 12, home: 25, safe: 2, riskBase: 7, riskStep: 0.6, rival: 0.3, spare: 1 }, depth: 1, insight: 15, focus: 1, slip: 10, pressure: 0.4, nerve: 14.4, grudge: 0.2, plans: { hunt: 0.4, guard: 0.3, sprint: 1.5 }, commit: 0.8, tell: 0.6, bluff: 0 },
    legend: { eval: { base: 8, step: 1.3, column: 12, home: 25, safe: 2, riskBase: 7, riskStep: 0.6, rival: 0.3, spare: 1 }, depth: 1, insight: 100, focus: 2, slip: 5, pressure: 0.5, nerve: 5.76, grudge: 0.2, plans: { hunt: 0.4, guard: 0.3, sprint: 1.5 }, commit: 0.8, tell: 0.6, bluff: 0 },
  },
  prof: {
    easy: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 3, riskBase: 8, riskStep: 0.64, rival: 0.3, spare: 1 }, depth: 0, insight: 0, focus: 1.2, slip: 24, pressure: 0.6, nerve: 7.2, grudge: 0.2, plans: { hunt: 0.4, guard: 0.4, sprint: 0.4 }, commit: 0.6, tell: 0.15, bluff: 0 },
    pro: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 3, riskBase: 10, riskStep: 0.8, rival: 0.6, spare: 1 }, depth: 1, insight: 15, focus: 2.4, slip: 8, pressure: 1.2, nerve: 7.2, grudge: 0.2, plans: { hunt: 0.4, guard: 0.4, sprint: 0.4 }, commit: 0.6, tell: 0.15, bluff: 0 },
    legend: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 3, riskBase: 10, riskStep: 0.8, rival: 0.6, spare: 1 }, depth: 1, insight: 100, focus: 4.8, slip: 4, pressure: 1.5, nerve: 2.88, grudge: 0.2, plans: { hunt: 0.4, guard: 0.4, sprint: 0.4 }, commit: 0.6, tell: 0.15, bluff: 0 },
  },
  jinx: {
    easy: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 3, riskBase: 8, riskStep: 0.64, rival: 0.35, spare: 1 }, depth: 0, insight: 0, focus: 0.6, slip: 36, pressure: 0.5, nerve: 10, grudge: 0.5, plans: { hunt: 1.4, guard: 1.4, sprint: 1.4 }, commit: 1.3, tell: 0.9, bluff: 0.4 },
    pro: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 3, riskBase: 10, riskStep: 0.8, rival: 0.7, spare: 1 }, depth: 1, insight: 15, focus: 1.2, slip: 12, pressure: 1, nerve: 10, grudge: 0.5, plans: { hunt: 1.4, guard: 1.4, sprint: 1.4 }, commit: 1.3, tell: 0.9, bluff: 0.4 },
    legend: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 3, riskBase: 10, riskStep: 0.8, rival: 0.7, spare: 1 }, depth: 1, insight: 100, focus: 2.4, slip: 6, pressure: 1.25, nerve: 4, grudge: 0.5, plans: { hunt: 1.4, guard: 1.4, sprint: 1.4 }, commit: 1.3, tell: 0.9, bluff: 0.4 },
  },
  viktor: {
    easy: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 4, riskBase: 9.6, riskStep: 0.8, rival: 0.3, spare: 1 }, depth: 0, insight: 0, focus: 0.8, slip: 30, pressure: 0.2, nerve: 8, grudge: 2.5, plans: { hunt: 0.6, guard: 0.8, sprint: 0.3 }, commit: 0.8, tell: 0.2, bluff: 0 },
    pro: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 4, riskBase: 12, riskStep: 1, rival: 0.6, spare: 1 }, depth: 1, insight: 15, focus: 1.6, slip: 10, pressure: 0.4, nerve: 8, grudge: 2.5, plans: { hunt: 0.6, guard: 0.8, sprint: 0.3 }, commit: 0.8, tell: 0.2, bluff: 0 },
    legend: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 4, riskBase: 12, riskStep: 1, rival: 0.6, spare: 1 }, depth: 1, insight: 100, focus: 3.2, slip: 5, pressure: 0.5, nerve: 3.2, grudge: 2.5, plans: { hunt: 0.6, guard: 0.8, sprint: 0.3 }, commit: 0.8, tell: 0.2, bluff: 0 },
  },
  captain: {
    easy: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 3, riskBase: 8, riskStep: 0.64, rival: 0.375, spare: 1 }, depth: 0, insight: 0, focus: 0.7, slip: 30, pressure: 1.5, nerve: 9, grudge: 0.3, plans: { hunt: 1, guard: 0.6, sprint: 0.5 }, commit: 0.8, tell: 0.5, bluff: 0.1 },
    pro: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 3, riskBase: 10, riskStep: 0.8, rival: 0.75, spare: 1 }, depth: 1, insight: 15, focus: 1.4, slip: 10, pressure: 3, nerve: 9, grudge: 0.3, plans: { hunt: 1, guard: 0.6, sprint: 0.5 }, commit: 0.8, tell: 0.5, bluff: 0.1 },
    legend: { eval: { base: 12, step: 1, column: 12, home: 15, safe: 3, riskBase: 10, riskStep: 0.8, rival: 0.75, spare: 1 }, depth: 1, insight: 100, focus: 2.8, slip: 5, pressure: 3.75, nerve: 3.6, grudge: 0.3, plans: { hunt: 1, guard: 0.6, sprint: 0.5 }, commit: 0.8, tell: 0.5, bluff: 0.1 },
  },
  bruno: {
    easy: { eval: { base: 15, step: 1, column: 12, home: 15, safe: 2, riskBase: 5.6, riskStep: 0.44, rival: 0.35, spare: 1 }, depth: 0, insight: 0, focus: 0.5, slip: 42, pressure: 0.5, nerve: 12, grudge: 0.6, plans: { hunt: 1, guard: 0.2, sprint: 1 }, commit: 1, tell: 0.9, bluff: 0 },
    pro: { eval: { base: 15, step: 1, column: 12, home: 15, safe: 2, riskBase: 7, riskStep: 0.55, rival: 0.7, spare: 1 }, depth: 1, insight: 15, focus: 1, slip: 14, pressure: 1, nerve: 12, grudge: 0.6, plans: { hunt: 1, guard: 0.2, sprint: 1 }, commit: 1, tell: 0.9, bluff: 0 },
    legend: { eval: { base: 15, step: 1, column: 12, home: 15, safe: 2, riskBase: 7, riskStep: 0.55, rival: 0.7, spare: 1 }, depth: 1, insight: 100, focus: 2, slip: 7, pressure: 1.25, nerve: 4.8, grudge: 0.6, plans: { hunt: 1, guard: 0.2, sprint: 1 }, commit: 1, tell: 0.9, bluff: 0 },
  },
};
