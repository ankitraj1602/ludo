// The picture of Ludo: four pieces and a die on a corner of the board.

import { backdrop, die, drawing, fresh, lying, pawn, TONES } from './kit';

/** A square of the board, from its edge to the edge of the next. */
const CELL = 14;
/** From the middle of the board to its edge: seven and a half squares. */
const HALF = 7.5 * CELL;
const ARM = 1.5 * CELL;
const YARD = 6 * CELL;

/** The board drawn straight on, with its middle at 0,0. The yard nearest to whoever looks is red. */
function board(): string {
  const { red, teal, amber, violet } = TONES;
  const yard = (x: number, y: number, fill: string) => {
    const spots = [
      [28, 28],
      [56, 28],
      [28, 56],
      [56, 56],
    ]
      .map(([dx, dy]) => `<circle cx="${x + dx}" cy="${y + dy}" r="8" fill="${fill}"/>`)
      .join('');
    return `<rect x="${x}" y="${y}" width="${YARD}" height="${YARD}" rx="5" fill="${fill}"/><rect x="${x + 12}" y="${y + 12}" width="60" height="60" rx="10" fill="#fffaf0"/>${spots}`;
  };
  // The lines between the squares of the four arms.
  let lines = '';
  for (let k = -HALF; k <= HALF; k += CELL) {
    if (Math.abs(k) < ARM + 1) continue;
    lines += `M${-ARM} ${k}H${ARM}M${k} ${-ARM}V${ARM}`;
  }
  for (const k of [-ARM, -ARM + CELL, ARM - CELL, ARM]) {
    lines += `M${k} ${-HALF}V${-ARM}M${k} ${ARM}V${HALF}M${-HALF} ${k}H${-ARM}M${ARM} ${k}H${HALF}`;
  }
  const run = 5 * CELL;
  return `
<rect x="${-HALF}" y="${-HALF}" width="${2 * HALF}" height="${2 * HALF}" rx="4" fill="#fbf6ea"/>
${yard(-HALF, -HALF, amber.base)}${yard(ARM, -HALF, violet.base)}${yard(ARM, ARM, teal.base)}${yard(-HALF, ARM, red.base)}
<rect x="${-HALF + CELL}" y="${-CELL / 2}" width="${run}" height="${CELL}" fill="${amber.base}"/><rect x="${-HALF + CELL}" y="${-ARM}" width="${CELL}" height="${CELL}" fill="${amber.base}"/>
<rect x="${-CELL / 2}" y="${-HALF + CELL}" width="${CELL}" height="${run}" fill="${violet.base}"/><rect x="${CELL / 2}" y="${-HALF + CELL}" width="${CELL}" height="${CELL}" fill="${violet.base}"/>
<rect x="${ARM}" y="${-CELL / 2}" width="${run}" height="${CELL}" fill="${teal.base}"/><rect x="${HALF - 2 * CELL}" y="${CELL / 2}" width="${CELL}" height="${CELL}" fill="${teal.base}"/>
<rect x="${-CELL / 2}" y="${ARM}" width="${CELL}" height="${run}" fill="${red.base}"/><rect x="${-ARM}" y="${HALF - 2 * CELL}" width="${CELL}" height="${CELL}" fill="${red.base}"/>
<path d="${lines}" fill="none" stroke="#3b2f14" stroke-opacity=".22"/>
<path d="M${-ARM} ${-ARM}L0 0L${-ARM} ${ARM}z" fill="${amber.base}"/><path d="M${-ARM} ${-ARM}L0 0L${ARM} ${-ARM}z" fill="${violet.base}"/>
<path d="M${ARM} ${-ARM}L0 0L${ARM} ${ARM}z" fill="${teal.base}"/><path d="M${-ARM} ${ARM}L0 0L${ARM} ${ARM}z" fill="${red.base}"/>`;
}

export function ludoArt(whole = false): SVGSVGElement {
  const id = fresh();
  return drawing(
    backdrop(id, 236, 112) +
      lying(`${id}l`, board(), HALF, 236, 152) +
      // From the back of the table to the front, so that each piece stands before the ones behind it.
      pawn(`${id}v`, TONES.violet, 244, 112, 0.66) +
      pawn(`${id}y`, TONES.amber, 158, 150, 0.8) +
      pawn(`${id}t`, TONES.teal, 318, 156, 0.8) +
      pawn(`${id}r`, TONES.red, 238, 198, 1.14) +
      die(`${id}d`, 150, 180, 0.62),
    'ludo',
    whole,
  );
}
