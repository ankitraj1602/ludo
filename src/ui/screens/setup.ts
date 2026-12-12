// A new game on this phone, and the cards of the computer players in it.

import { LEVEL_IDS, type Level } from '../../ai/bots';
import { BOT_IDS, type BotId, CAST } from '../../ai/cast';
import { canTeam, MAX_PLAYERS, seatsFor } from '../../engine/game';
import { isPlay, type PlayId } from '../../engine/play';
import { isTrack } from '../../engine/snakes';
import { m } from '../../i18n';
import { botSeat, type SeatInfo } from '../../session';
import { cleanName, type Family, familyOf, NAME_LENGTH } from '../../table/protocol';
import { sfx } from '../../view/audio';
import { SEAT_COLORS } from '../../view/scene';
import { portrait } from '../art/faces';
import { type Child, h, store } from '../dom';
import { icon } from '../icons';
import { recordOf } from '../records';
import type { Shell } from '../shell';
import { button, check, FIRST, levelChoices, medal, modePicker, numbers, PLAYER_COUNTS, segmented, teamLabel } from '../widgets';

/** What the player last chose on the new-game screen. */
interface Table {
  mode: PlayId;
  /** Seats at the table. */
  count: number;
  /** How many of them are people sharing this phone; computer players take the rest. */
  people: number;
  level: Level;
  teams: boolean;
}

function lastTable(): Table {
  const table: Table = { mode: 'classic', count: 4, people: 1, level: 'pro', teams: false };
  try {
    const saved = JSON.parse(store.get('table', '{}')) as Partial<Table>;
    if (isPlay(saved.mode)) table.mode = saved.mode;
    if (Number.isInteger(saved.count) && saved.count! >= 2 && saved.count! <= MAX_PLAYERS) table.count = saved.count!;
    if (Number.isInteger(saved.people) && saved.people! >= 1 && saved.people! <= table.count) table.people = saved.people!;
    if (LEVEL_IDS.includes(saved.level as Level)) table.level = saved.level!;
    table.teams = saved.teams === true && canTeam(table.count) && !isTrack(table.mode);
  } catch {
    /* nothing usable saved */
  }
  return table;
}

export function shuffled<T>(items: readonly T[]): T[] {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [list[i], list[k]] = [list[k], list[i]];
  }
  return list;
}

/** Who sits where. People are spread evenly round the table, so two of them in a team game are partners. */
function seating(table: Table, lineup: BotId[], names: string[]): SeatInfo[] {
  const taken = new Set(Array.from({ length: table.people }, (_, i) => Math.floor((i * table.count) / table.people)));
  let person = 0;
  let bot = 0;
  return seatsFor(table.count).map(
    (seat, i): SeatInfo =>
      taken.has(i) ? { seat, name: cleanName(names[person++]), kind: 'human', owner: 'local' } : botSeat(seat, lineup[bot++], table.level),
  );
}

/**
 * New game on this phone, of the game the player came here for. Against the
 * computer there is one person and the rest are computer players; with
 * friends, any number of people share the phone and computer players can
 * fill more seats.
 */
export function setupScreen(app: Shell, kind: 'computer' | 'phone', family: Family): void {
  const table = lastTable();
  // What was chosen last is offered again, if it was of this game.
  if (familyOf(table.mode) !== family) table.mode = FIRST[family];
  if (isTrack(table.mode)) table.teams = false;
  table.people = kind === 'computer' ? 1 : Math.max(2, table.people);
  table.count = Math.max(table.count, table.people);
  if (!canTeam(table.count)) table.teams = false;
  const lineup = shuffled(BOT_IDS);
  // Snakes & Ladders has no teams, and nothing a computer player could be better or worse at.
  const snakes = () => isTrack(table.mode);
  const names = Array.from({ length: MAX_PLAYERS }, (_, i) => (i === 0 && app.name) || m.playerNumber(i + 1));

  const render = () => {
    const bots = table.count - table.people;
    const seats = seating(table, lineup, names);
    const resize = (people: number, computers: number) => {
      table.people = people;
      table.count = Math.min(MAX_PLAYERS, people + computers);
      if (!canTeam(table.count)) table.teams = false;
      render();
    };
    const sizes: Child[] =
      kind === 'computer'
        ? [h('label', {}, m.setup.players), segmented<number>(PLAYER_COUNTS, table.count, (n) => resize(1, n - 1))]
        : [
            h('label', {}, m.setup.people),
            segmented<number>(PLAYER_COUNTS, table.people, (n) => resize(n, bots)),
            table.people < MAX_PLAYERS && h('label', {}, m.setup.computers),
            table.people < MAX_PLAYERS && segmented<number>(numbers(0, MAX_PLAYERS - table.people), bots, (n) => resize(table.people, n)),
          ];

    // People sharing the phone can put their names in, but do not have to.
    const people =
      kind === 'phone' &&
      h(
        'div',
        { class: 'group' },
        h('label', {}, m.setup.names),
        ...seats
          .filter((info) => info.kind === 'human')
          .map((info, k) =>
            h(
              'div',
              { class: 'seat-row', style: `--c:${SEAT_COLORS[info.seat]}` },
              h('span', { class: 'dot' }),
              h('input', {
                class: 'input',
                maxlength: NAME_LENGTH,
                value: names[k],
                'aria-label': m.setup.nameOf(k + 1),
                oninput: (e: Event) => {
                  names[k] = (e.target as HTMLInputElement).value;
                },
              }),
            ),
          ),
      );

    // The computer players at the table: tap a face to read about one, or deal a different set.
    const rivals =
      bots > 0 &&
      h(
        'div',
        { class: 'group' },
        h('label', {}, kind === 'computer' ? m.setup.against : m.setup.also),
        h(
          'div',
          { class: 'faces' },
          ...seats
            .filter((info) => info.bot)
            .map((info) =>
              h(
                'button',
                {
                  class: 'pick',
                  style: `--c:${SEAT_COLORS[info.seat]}`,
                  title: m.setup.about(info.name),
                  onclick: () => app.profile(info.bot!, render),
                },
                h('span', { class: 'face' }, portrait(info.bot!)),
                info.name,
              ),
            ),
          h(
            'button',
            {
              class: 'pick',
              title: m.setup.othersHint,
              onclick: () => {
                sfx.click();
                lineup.push(...lineup.splice(0, bots));
                render();
              },
            },
            h('span', { class: 'face' }, icon('again')),
            m.setup.others,
          ),
        ),
        !snakes() && h('label', {}, m.setup.level),
        !snakes() &&
          segmented<Level>(levelChoices(), table.level, (level) => {
            table.level = level;
            render();
          }),
      );

    app.sheet(
      kind === 'computer' ? m.home.computer : m.home.phone,
      () => app.game(family),
      [
        h('div', { class: 'group' }, ...sizes),
        rivals,
        h(
          'div',
          { class: 'group' },
          h('label', {}, m.setup.game),
          modePicker(
            table.mode,
            table.count,
            (mode) => {
              table.mode = mode;
              render();
            },
            true,
          ),
          !snakes() &&
            canTeam(table.count) &&
            check(teamLabel(table.count), table.teams, (on) => {
              table.teams = on;
              render();
            }),
        ),
        people,
      ],
      button(
        m.play,
        () => {
          store.set('table', JSON.stringify(table));
          app.startLocal(table.mode, table.teams, seating(table, lineup, names));
        },
        'primary big',
      ),
    );
  };
  render();
}

const TRAITS = ['attack', 'defence', 'speed', 'guile'] as const;

/** One member of the cast: who they are, how they play and the player's record against them. */
export function profileScreen(app: Shell, id: BotId, back: () => void, dialog = false): void {
  const who = CAST[id];
  const words = m.cast[id];
  const body: Child[] = [
    h(
      'div',
      { class: 'profile-head' },
      h('span', { class: 'face big' }, portrait(id)),
      h('div', {}, h('h2', {}, words.fullName), h('p', { class: 'blurb' }, `${words.title} · ${who.age} · ${words.from}`)),
    ),
    h('p', { class: 'story' }, words.story),
    h('p', { class: 'quote' }, `“${words.quote}”`),
    h('label', {}, m.profile.how),
    h('p', { class: 'story' }, words.style),
    h(
      'div',
      { class: 'traits' },
      ...TRAITS.flatMap((trait) => [
        h('span', {}, m.profile.traits[trait]),
        h(
          'span',
          { class: 'bar', title: m.profile.outOf5(who.traits[trait]) },
          ...Array.from({ length: 5 }, (_, i) => h('i', { class: i < who.traits[trait] ? 'on' : '' })),
        ),
      ]),
    ),
    h('label', {}, m.profile.record),
    h(
      'div',
      { class: 'record' },
      ...LEVEL_IDS.flatMap((level) => {
        const tally = recordOf(id, level);
        return [
          h('span', { class: 'medal-line' }, medal(level, tally.won > 0), m.levels[level]),
          h(
            'span',
            { class: 'blurb' },
            tally.played ? m.profile.tally(tally.won, words.name, tally.lost, tally.played) : m.profile.unplayed,
          ),
        ];
      }),
    ),
  ];
  if (dialog) app.dialog(...body, button(m.close, back, 'ghost'));
  else app.sheet(words.name, back, body);
}
