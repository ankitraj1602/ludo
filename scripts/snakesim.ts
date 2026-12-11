// How long a game of Snakes & Ladders takes on each board, and how much rolling
// first is worth. A board is changed only with these numbers in hand.
//
//   npm run snakesim                    every board, two to six players
//   npm run snakesim -- --games 50000   more games per line (default 20000)
//
// For each board and number of players the report shows:
//   rolls     rolls by all players together until somebody wins: the middle game, and the slowest tenth
//   minutes   the same as time, at the pace the app plays a roll (see ROLL_MS)
//   first     how often the player who rolls first wins; an even share would be 1 in the number of players
//   snakes    how many times a game sends somebody down a snake, on average

import { seatsFor } from '../src/engine/game';
import { actSnakes, createSnakes, TRACK_IDS, TRACKS } from '../src/engine/snakes';

/** About what one roll takes on screen: the die, the walk, and now and then a ladder or a snake. */
const ROLL_MS = 2100;

function option(name: string, fallback: number): number {
  const at = process.argv.indexOf(`--${name}`);
  const value = at >= 0 ? Number(process.argv[at + 1]) : Number.NaN;
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const games = option('games', 20000);
const minutes = (rolls: number): string => ((rolls * ROLL_MS) / 60000).toFixed(1);

console.log(`${games} games per line\n`);
for (const id of TRACK_IDS) {
  console.log(
    `${id}: ${TRACKS[id].cols * TRACKS[id].rows} squares, ${TRACKS[id].ladders.length} ladders, ${TRACKS[id].snakes.length} snakes`,
  );
  console.log('  players   rolls (middle / slowest tenth)   minutes        first wins   snakes');
  for (let players = 2; players <= 6; players++) {
    const seats = seatsFor(players);
    const lengths: number[] = [];
    let firstWins = 0;
    let slides = 0;
    for (let game = 0; game < games; game++) {
      // Seeds spread over the whole range, so that neighbouring games share nothing.
      let state = createSnakes({ mode: id, seats, seed: Math.imul(game + 1, 2654435761) });
      let rolls = 0;
      while (state.phase !== 'over') {
        const result = actSnakes(state, { type: 'roll' });
        state = result.state;
        rolls++;
        if (result.events.some((e) => e.type === 'jump' && e.kind === 'snake')) slides++;
      }
      lengths.push(rolls);
      if (state.winners[0] === seats[0]) firstWins++;
    }
    lengths.sort((a, b) => a - b);
    const middle = lengths[Math.floor(games / 2)];
    const slow = lengths[Math.floor(games * 0.9)];
    console.log(
      `  ${players}         ${String(middle).padStart(3)} / ${String(slow).padEnd(3)}                        ` +
        `${minutes(middle).padStart(4)} / ${minutes(slow).padEnd(4)}    ${((100 * firstWins) / games).toFixed(1).padStart(4)}%        ${(slides / games).toFixed(1)}`,
    );
  }
  console.log('');
}
