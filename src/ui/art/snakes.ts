// The picture of Snakes & Ladders: a snake wound round a ladder.

import { backdrop, drawing, fresh, lying } from './kit';

type Spot = [x: number, y: number];

/** The squares of the board drawn straight on, with their middle at 0,0. */
const SQUARE = 30;
const SQUARES = 6;
const HALF = (SQUARE * SQUARES) / 2;
const TINTS = ['#ffdca3', '#bfe9c9', '#ffc9bd', '#fff2cf'];

function board(): string {
  let squares = '';
  for (let row = 0; row < SQUARES; row++)
    for (let col = 0; col < SQUARES; col++)
      squares += `<rect x="${-HALF + col * SQUARE + 1}" y="${-HALF + row * SQUARE + 1}" width="${SQUARE - 2}" height="${SQUARE - 2}" rx="3" fill="${TINTS[(row * 3 + col * 2) % TINTS.length]}"/>`;
  return `<rect x="${-HALF}" y="${-HALF}" width="${2 * HALF}" height="${2 * HALF}" rx="4" fill="#8a6a2a"/>${squares}`;
}

/** The ladder leans from its foot to its top; its rungs are this far apart and this wide. */
const FOOT: Spot = [197, 214];
const TOP: Spot = [266, -8];
const RUNG_GAP = 27;
const HALF_WIDTH = 19;

function ladder(id: string): string {
  const [dx, dy] = [TOP[0] - FOOT[0], TOP[1] - FOOT[1]];
  const length = Math.hypot(dx, dy);
  const along: Spot = [dx / length, dy / length];
  const across: Spot = [-along[1], along[0]];
  const rail = (side: number) => {
    const x = side * HALF_WIDTH * across[0];
    const y = side * HALF_WIDTH * across[1];
    const d = `M${(FOOT[0] + x).toFixed(1)} ${(FOOT[1] + y).toFixed(1)}L${(TOP[0] + x).toFixed(1)} ${(TOP[1] + y).toFixed(1)}`;
    return `<path d="${d}" stroke="#6b430c" stroke-width="11"/><path d="${d}" stroke="url(#${id}r)" stroke-width="8"/><path d="${d}" stroke="#fff6c8" stroke-opacity=".7" stroke-width="1.6" transform="translate(-2 -.6)"/>`;
  };
  let rungs = '';
  for (let at = 16; at < length - 6; at += RUNG_GAP) {
    const [x, y] = [FOOT[0] + along[0] * at, FOOT[1] + along[1] * at];
    const d = `M${(x - HALF_WIDTH * across[0]).toFixed(1)} ${(y - HALF_WIDTH * across[1]).toFixed(1)}L${(x + HALF_WIDTH * across[0]).toFixed(1)} ${(y + HALF_WIDTH * across[1]).toFixed(1)}`;
    rungs += `<path d="${d}" stroke="#6b430c" stroke-width="8"/><path d="${d}" stroke="url(#${id}r)" stroke-width="5.4"/>`;
  }
  return `
<defs><linearGradient id="${id}r" gradientUnits="userSpaceOnUse" x1="170" y1="0" x2="300" y2="40">
  <stop offset="0" stop-color="#ffe9a6"/><stop offset=".5" stop-color="#e9ad3a"/><stop offset="1" stop-color="#a86a14"/>
</linearGradient></defs>
<g fill="none" stroke-linecap="round">${rungs}${rail(-1)}${rail(1)}</g>`;
}

/**
 * Where the snake goes, from its tail (off the picture) to its head: across
 * the ladder and back, a little higher each time. Each stretch from one spot
 * to the next crosses the ladder once.
 */
const COILS: Spot[] = [
  [352, 214],
  [282, 192],
  [156, 168],
  [288, 138],
  [172, 108],
  [300, 78],
  [196, 40],
];
/** How round the turns are: 1 is the gentlest curve through the spots. */
const ROUND = 1.5;
const BODY = 22;

/** The stretch of the snake from spot `i` to the next, as the rest of a path that has reached spot `i`. */
function stretch(i: number): string {
  const at = (k: number): Spot => COILS[Math.max(0, Math.min(COILS.length - 1, k))];
  const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  const k = ROUND / 6;
  const c1: Spot = [p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k];
  const c2: Spot = [p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k];
  return `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0]} ${p2[1]}`;
}

/** A length of the snake's body along the path `d`: its dark edge, its green, the shade under it, its gold bands and the light along its back. */
function body(id: string, d: string): string {
  return `
<g fill="none" stroke-linecap="butt" stroke-linejoin="round">
  <path d="${d}" stroke="#08351f" stroke-width="${BODY + 4}"/>
  <path d="${d}" stroke="url(#${id}b)" stroke-width="${BODY}"/>
  <path d="${d}" stroke="#04301c" stroke-opacity=".34" stroke-width="9" transform="translate(2.4 4.2)"/>
  <path d="${d}" stroke="#f7cf55" stroke-width="${BODY}" stroke-dasharray="5 21"/>
  <path d="${d}" stroke="#0a4a2a" stroke-opacity=".5" stroke-width="${BODY}" stroke-dasharray="1.5 24.5" stroke-dashoffset="-5.5"/>
  <path d="${d}" stroke="#d9ffe4" stroke-opacity=".5" stroke-width="5" stroke-linecap="round" transform="translate(-2 -4.4)"/>
</g>`;
}

function head(id: string): string {
  const [x, y] = COILS[COILS.length - 1];
  const [fromX, fromY] = COILS[COILS.length - 2];
  // The head lies the way the body arrives, and is kept the right way up when that is to the left.
  const turn = (Math.atan2(y - fromY, x - fromX) * 180) / Math.PI;
  const flip = x < fromX ? ' scale(1 -1)' : '';
  return `
<g transform="translate(${x} ${y}) rotate(${turn.toFixed(1)})${flip} scale(1.28)">
  <path d="M30 1.5l9-.5 5-4M39 1l5.5 3.5" fill="none" stroke="#e5383b" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M-12-13C0-19 20-16 31-5c3 3 3 7 0 9.5C20 15 0 19-12 13z" fill="#08351f"/>
  <path d="M-12-11C0-16.5 19-14 29-4c2 2.3 2 5 0 7C19 12.5 0 16.5-12 11z" fill="url(#${id}h)"/>
  <path d="M-8-9.5C2-14 16-12 24-5.5" fill="none" stroke="#d9ffe4" stroke-opacity=".6" stroke-width="3" stroke-linecap="round"/>
  <path d="M2-13.5l5.5 5.5-5.5 5.5-5.5-5.5z" fill="#f7cf55"/>
  <circle cx="14.5" cy="-6" r="4.6" fill="#fff6c2"/><ellipse cx="15" cy="-6" rx="1.7" ry="3.6" fill="#161616"/><circle cx="13.2" cy="-7.6" r="1.1" fill="#fff"/>
  <circle cx="27" cy="-1.5" r="1" fill="#04301c"/>
</g>`;
}

export function snakesArt(whole = false): SVGSVGElement {
  const id = fresh();
  const start = `M${COILS[0][0]} ${COILS[0][1]}`;
  const length =
    start +
    COILS.slice(0, -1)
      .map((_, i) => stretch(i))
      .join('');
  // The snake winds round the ladder: every second stretch passes in front of it, the others behind.
  let front = '';
  for (let i = 1; i < COILS.length - 1; i += 2) front += body(id, `M${COILS[i][0]} ${COILS[i][1]}${stretch(i)}`);
  return drawing(
    `${backdrop(id, 232, 104)}
<defs>
  <linearGradient id="${id}b" gradientUnits="userSpaceOnUse" x1="0" y1="20" x2="0" y2="210"><stop offset="0" stop-color="#4fe08f"/><stop offset=".5" stop-color="#1fae63"/><stop offset="1" stop-color="#0d7a43"/></linearGradient>
  <linearGradient id="${id}h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5fe89b"/><stop offset=".6" stop-color="#1fae63"/><stop offset="1" stop-color="#0d7a43"/></linearGradient>
</defs>
${lying(`${id}l`, board(), HALF, 236, 176)}${body(id, length)}${ladder(id)}${front}${head(id)}`,
    'snakes',
    whole,
  );
}
