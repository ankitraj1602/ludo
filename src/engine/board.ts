// Board geometry and track maths. Pure data, no rendering.
//
// A board has four arms (2-4 players) or six arms (5-6 players) around a centre.
// Every arm is three lanes wide and six squares long, so each arm adds thirteen
// squares to the shared track and one five-square home column.
//
// Each seat's token position is stored relative to that seat's own start square:
//   -1                 in the yard
//   0..lastTrack       on the shared track (0 = own start square)
//   lastTrack+1..+5    in the seat's private home column
//   home               home
// On the four-arm board that is 0..50, 51..55 and 56.
//
// Seats run clockwise. Coordinates are in squares, centred on the board, with
// x to the right and z towards the bottom of the board as seen from above.

export type Arms = 4 | 6;

export const YARD = -1;
export const TOKENS = 4;
export const ARM_SQUARES = 13;
const COLUMN_SQUARES = 5;
const ARM_LENGTH = 6;

export interface Point {
  x: number;
  z: number;
}

export interface Square extends Point {
  /** Direction of the arm the square lies on, in radians. */
  angle: number;
}

export interface Layout {
  arms: Arms;
  /** Squares on the shared track. */
  trackLen: number;
  /** Last seat-relative position on the shared track. */
  lastTrack: number;
  /** Seat-relative position of home. */
  home: number;
  /** Track squares where tokens cannot be captured: every start square and every star. */
  safe: ReadonlySet<number>;
  track: Square[];
  /** Home column of each seat, outermost square first. */
  column: Square[][];
  yard: Point[];
  /** Where each seat's four tokens wait in the yard. */
  pads: Point[][];
  /** Where each seat's four tokens rest once home. */
  finish: Point[][];
  /** Centre triangle of each seat. */
  wedge: Point[][];
  /** Distance from the centre to the inner end of an arm. */
  inner: number;
  /** Half-width of the square (four arms) or radius of the circle (six arms) that the board fits in. */
  extent: number;
}

function build(arms: Arms): Layout {
  const trackLen = ARM_SQUARES * arms;
  const lastTrack = trackLen - 2;
  const step = (2 * Math.PI) / arms;
  // The centre is a regular polygon whose sides are one arm (three squares) wide.
  const inner = 1.5 / Math.tan(Math.PI / arms);
  const angleOf = (arm: number) => Math.PI + (arm % arms) * step;

  /** Square `r` steps out along an arm, in the lane towards the next arm (+1), the middle (0) or the previous arm (-1). */
  const cell = (arm: number, lane: number, r: number): Square => {
    const angle = angleOf(arm);
    const along = inner + r + 0.5;
    return {
      x: Math.cos(angle) * along - Math.sin(angle) * lane,
      z: Math.sin(angle) * along + Math.cos(angle) * lane,
      angle,
    };
  };
  const polar = (angle: number, radius: number): Point => ({ x: Math.cos(angle) * radius, z: Math.sin(angle) * radius });
  const turned = (p: Point, angle: number, by: Point): Point => ({
    x: p.x + Math.cos(angle) * by.x - Math.sin(angle) * by.z,
    z: p.z + Math.sin(angle) * by.x + Math.cos(angle) * by.z,
  });

  const track: Square[] = [];
  const column: Square[][] = [];
  const yard: Point[] = [];
  const pads: Point[][] = [];
  const finish: Point[][] = [];
  const wedge: Point[][] = [];
  const safe = new Set<number>();
  const yardDistance = arms === 4 ? 4.5 * Math.SQRT2 : 7.35;
  const pad = arms === 4 ? 1.3 : 0.74;

  for (let seat = 0; seat < arms; seat++) {
    safe.add(seat * ARM_SQUARES).add(seat * ARM_SQUARES + 8);
    // In along the seat's own arm, out along the next arm, then across its tip.
    for (let r = ARM_LENGTH - 2; r >= 0; r--) track.push(cell(seat, 1, r));
    for (let r = 0; r < ARM_LENGTH; r++) track.push(cell(seat + 1, -1, r));
    track.push(cell(seat + 1, 0, ARM_LENGTH - 1), cell(seat + 1, 1, ARM_LENGTH - 1));

    column.push(Array.from({ length: COLUMN_SQUARES }, (_, i) => cell(seat, 0, ARM_LENGTH - 2 - i)));

    const angle = angleOf(seat);
    const centre = polar(angle + step / 2, yardDistance);
    yard.push(centre);
    pads.push(
      [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ].map(([a, b]) => turned(centre, angle, { x: a * pad, z: b * pad })),
    );
    finish.push([0, 1, 2, 3].map((i) => turned({ x: 0, z: 0 }, angle, { x: inner - 0.42, z: -0.75 + 0.5 * i })));
    wedge.push([turned({ x: 0, z: 0 }, angle, { x: inner, z: -1.5 }), { x: 0, z: 0 }, turned({ x: 0, z: 0 }, angle, { x: inner, z: 1.5 })]);
  }

  return {
    arms,
    trackLen,
    lastTrack,
    home: lastTrack + COLUMN_SQUARES + 1,
    safe,
    track,
    column,
    yard,
    pads,
    finish,
    wedge,
    inner,
    extent: arms === 4 ? 8.5 : 10.2,
  };
}

export const LAYOUT: Record<Arms, Layout> = { 4: build(4), 6: build(6) };

/** The board a number of players sits at. */
export const armsFor = (players: number): Arms => (players > 4 ? 6 : 4);

/** Absolute track index for a seat-relative position, or -1 if not on the shared track. */
export function absIndex(L: Layout, seat: number, pos: number): number {
  if (pos < 0 || pos > L.lastTrack) return -1;
  return (seat * ARM_SQUARES + pos) % L.trackLen;
}

/** Seat whose start square this is, or -1. */
export const startSeat = (abs: number): number => (abs % ARM_SQUARES === 0 ? abs / ARM_SQUARES : -1);

/** Where a token stands. */
export function spot(L: Layout, seat: number, pos: number, token: number): Point {
  if (pos < 0) return L.pads[seat][token];
  if (pos <= L.lastTrack) return L.track[absIndex(L, seat, pos)];
  if (pos < L.home) return L.column[seat][pos - L.lastTrack - 1];
  return L.finish[seat][token];
}
