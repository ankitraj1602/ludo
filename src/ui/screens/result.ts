// What goes on the card at the end of a game, beside the standings: what the
// winner says, the group's scores, how the dice fell, and whether they check out.

import { type Group, standings } from '../../groups';
import { m } from '../../i18n';
import { playerId } from '../../player';
import type { SeatInfo } from '../../session';
import { SEAT_COLORS } from '../../view/scene';
import { h } from '../dom';
import { icon } from '../icons';

/** A computer player's word on the result: the winner's if one of them won, else a loser's when the player did. */
export function lastWord(rivals: SeatInfo[], winner: number | undefined, playerWon: boolean): HTMLElement | null {
  const victor = rivals.find((seat) => seat.seat === winner);
  const speaker = victor ?? (playerWon ? rivals[Math.floor(Math.random() * rivals.length)] : undefined);
  if (!speaker?.bot) return null;
  const words = m.cast[speaker.bot];
  return h('p', { class: 'quote' }, `“${victor ? words.win : words.lose}”`, h('span', {}, ` — ${speaker.name}`));
}

/** How the dice fell for each seat: how many rolls, how many sixes, and the average. */
export function diceReport(seats: SeatInfo[], rolled: Record<number, number[]>): HTMLElement {
  return h(
    'div',
    { class: 'dice-stats' },
    h(
      'div',
      { class: 'ds-head' },
      h('span', {}, m.game.dice),
      h('span', {}, m.game.rolls),
      h('span', {}, m.game.sixes),
      h('span', {}, m.game.average),
    ),
    ...seats.map((info) => {
      const rolls = rolled[info.seat] ?? [];
      const average = rolls.length ? rolls.reduce((a, b) => a + b, 0) / rolls.length : 0;
      return h(
        'div',
        { class: 'ds-row', style: `--c:${SEAT_COLORS[info.seat]}` },
        h('span', {}, h('i', { class: 'dot' }), info.name),
        h('span', {}, String(rolls.length)),
        h('span', {}, String(rolls.filter((roll) => roll === 6).length)),
        h('span', {}, average.toFixed(2)),
      );
    }),
  );
}

/** A group's scoreboard, drawn into `node`. The new scores come from the server a moment after the game ends, and are drawn over the old. */
export function fillScores(node: HTMLElement, group: Group): void {
  const me = playerId();
  node.replaceChildren(
    h(
      'div',
      { class: 'ds-head' },
      h('span', {}, m.game.ourScores),
      h('span', {}, ''),
      h('span', {}, icon('trophy')),
      h('span', {}, icon('die')),
    ),
    ...standings(group).map((s) =>
      h(
        'div',
        { class: 'ds-row' },
        h('span', {}, s.pid === me ? m.you(s.name) : s.name),
        h('span', {}, ''),
        h('span', {}, String(s.wins)),
        h('span', {}, String(s.games)),
      ),
    ),
  );
}

/** What the check of the dice found. `sinceBack` says it covers the rolls since this phone connected again, not the whole game. */
export const verdict = (ok: boolean, sinceBack: boolean, rolls: number): string =>
  !ok ? m.game.unverified : sinceBack ? m.game.verifiedSince(rolls) : m.game.verifiedAll(rolls);
