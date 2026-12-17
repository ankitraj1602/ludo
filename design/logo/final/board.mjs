// A true Ludo board, seen from above one corner and painted like the logo.
// Positions are pixels of received.webp.
import { fileURLToPath } from 'node:url';

export const here = (name) => fileURLToPath(new URL(name, import.meta.url));

/** The playing surface as far as it can be seen: inside the tray, round the pieces, above the letters. */
export const SEEN = [
  // The left corner of the tray and its far edge.
  [652, 327], [653, 321], [657, 316], [665, 312.5], [700, 298], [740, 281], [783, 262.5],
  // Round the feet of the pieces: green, red, blue, yellow.
  [784.5, 268], [787, 278], [790, 284], [797, 289], [808, 293], [825, 296], [845, 297.5], [865, 296.5], [880, 293.5], [893, 288], [900, 282], [904, 273],
  [915, 275], [930, 277.5], [950, 278.5], [970, 277.5], [985, 275.5], [1000, 272.5],
  [1005, 273], [1010, 278], [1020, 282.5], [1035, 285.5], [1055, 286.5], [1075, 285], [1088, 282.5], [1094, 281.5],
  [1096, 285], [1101, 289.5], [1110, 294], [1125, 297.5], [1140, 299], [1155, 298.5], [1170, 296], [1182, 291], [1189, 284], [1191, 276], [1190.5, 269],
  // The far edge on the right and the right corner.
  [1200, 272.5], [1250, 296], [1290, 313.5], [1302, 320], [1308, 327], [1308, 334], [1303, 339.5], [1295, 343.5], [1285, 348.5], [1272, 355],
  // Along the outline of the Hindi letters.
  [1261.5, 342], [1249, 330.5], [1239.5, 323], [1229.5, 318.5], [1215, 315], [1200, 313.5], [1185, 314], [1170, 316.5], [1160.5, 320], [1151, 324.5], [1143, 331],
  [1136, 338], [1131, 345], [1130, 352], [1131, 358.5], [1120, 363.5], [1112, 368], [1106, 373], [1101, 380], [1098, 390], [1098, 400], [1101, 409],
  [1105, 416], [1109, 420], [1090, 420], [1080, 421], [1070, 426], [1060, 435], [1052, 447], [1047, 460],
  // The near edge, and along the "o" and the "d".
  [1021, 471], [1014, 471.5], [1000, 458], [990, 451], [980, 446.5], [970, 442.5], [955, 438.5], [940, 435.5], [925, 434.5], [910, 435.5], [895, 438],
  [880, 442.5], [868, 448.5], [861, 451.5], [842, 442], [842, 430], [843, 415], [846, 400], [847.5, 385], [847, 380], [844, 371], [838, 363], [830, 357.5],
  [820, 355], [812, 355], [800, 357.5], [775, 363], [750, 369], [737, 371.5], [727, 373.5], [716, 367.5], [700, 357.5], [680, 345.5], [660, 333.5],
];

/** Where the corners of the board are, if its edges are drawn on until they meet: left, far, right, near. */
export const CORNERS = [[641, 323], [987.6, 176], [1322, 330], [950, 508]];

const CREAM = [250, 226, 186];
const GREEN = [24, 112, 18];
const YELLOW = [250, 176, 10];
const BLUE = [0, 78, 162];
const RED = [186, 14, 16];
const LINE = [38, 26, 16];

/** The colour of a true Ludo board at (x, y), both from 0 to 15. Green is the house at 0, 0; then clockwise yellow, blue, red. */
export function board(x, y) {
  const houses = [[0, 0, GREEN], [9, 0, YELLOW], [9, 9, BLUE], [0, 9, RED]];
  const edge = (d) => Math.abs(d) < 0.05;
  for (const [left, top, color] of houses) {
    const u = x - left;
    const v = y - top;
    if (u < 0 || v < 0 || u > 6 || v > 6) continue;
    for (const [cx, cy] of [[1.9, 1.9], [4.1, 1.9], [1.9, 4.1], [4.1, 4.1]]) {
      const r = Math.hypot(u - cx, v - cy);
      if (r < 0.74) return CREAM;
      if (r < 0.82) return LINE;
    }
    return edge(x - 6) || edge(x - 9) || edge(y - 6) || edge(y - 9) ? LINE : color;
  }
  if (x > 6 && x < 9 && y > 6 && y < 9) {
    const a = x - 7.5;
    const b = y - 7.5;
    if (edge(x - 6) || edge(x - 9) || edge(y - 6) || edge(y - 9) || Math.abs(Math.abs(a) - Math.abs(b)) < 0.06) return LINE;
    return Math.abs(a) > Math.abs(b) ? (a < 0 ? GREEN : BLUE) : b < 0 ? YELLOW : RED;
  }
  if (edge(x - Math.round(x)) || edge(y - Math.round(y))) return LINE;
  const c = Math.floor(x);
  const r = Math.floor(y);
  // The way home of each colour, and the square it starts on.
  if ((r === 7 && c >= 1 && c <= 5) || (c === 1 && r === 6)) return GREEN;
  if ((c === 7 && r >= 1 && r <= 5) || (c === 8 && r === 1)) return YELLOW;
  if ((r === 7 && c >= 9 && c <= 13) || (c === 13 && r === 8)) return BLUE;
  if ((c === 7 && r >= 9 && r <= 13) || (c === 6 && r === 13)) return RED;
  return CREAM;
}

/** Solves a small set of linear equations. */
function solve(m) {
  const n = m.length;
  for (let i = 0; i < n; i++) {
    const p = m.slice(i).reduce((best, row, k) => (Math.abs(row[i]) > Math.abs(m[best][i]) ? k + i : best), i);
    [m[i], m[p]] = [m[p], m[i]];
    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      const f = m[k][i] / m[i][i];
      for (let j = i; j <= n; j++) m[k][j] -= f * m[i][j];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/** From a pixel of the picture to a place on the board. */
export function toBoard(corners = CORNERS) {
  const on = [[0, 0], [15, 0], [15, 15], [0, 15]];
  const h = solve(
    corners.flatMap(([x, y], i) => {
      const [u, v] = on[i];
      return [
        [x, y, 1, 0, 0, 0, -u * x, -u * y, u],
        [0, 0, 0, x, y, 1, -v * x, -v * y, v],
      ];
    }),
  );
  return (x, y) => {
    const w = h[6] * x + h[7] * y + 1;
    return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
  };
}

/** Soft, uneven paint, as in the rest of the picture. */
const speck = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export function paint(x, y) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const f = (t) => t * t * (3 - 2 * t);
  const [a, b] = [f(x - i), f(y - j)];
  return (speck(i, j) * (1 - a) + speck(i + 1, j) * a) * (1 - b) + (speck(i, j + 1) * (1 - a) + speck(i + 1, j + 1) * a) * b;
}
