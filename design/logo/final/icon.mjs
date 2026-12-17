// The app icon, put together from the parts of the logo: its four pieces and
// its lettering, on the same board. The whole logo is far too wide for an icon.
//
//   node design/logo/final/icon.mjs      needs logo.png (logo.mjs)
//
// It is drawn at 1536, as Android wants it: in two layers of 108 units, of
// which a phone shows the middle 72 or less, cut to a shape of its own.
import sharp from 'sharp';
import { board, here, paint, SEEN, toBoard } from './board.mjs';

const SIZE = 1536;

const { data: logo, info } = await sharp(here('logo.png')).raw().toBuffer({ resolveWithObject: true });
const W = info.width;
const H = info.height;
const at = (x, y) => y * W + x;

/** The letters: everything of their colour that hangs together with one of these points. The dice touch two of them and are cut off. */
const LETTERS = {
  ludo: [[300, 550], [450, 560], [790, 560], [860, 570]],
  baithak: [[1300, 452]],
};
const DIE = [[1792, 540], [1784, 574], [1776, 587], [1769, 602], [1760, 627], [1755, 647], [1753, 662], [1753, 800], [1983, 800], [1983, 500]];

const inside = (poly, x, y) => {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
};

function letters(points) {
  const mask = new Uint8Array(W * H);
  const own = (x, y) => {
    const o = at(x, y) * 4;
    const [red, , blue, alpha] = logo.subarray(o, o + 4);
    // Its colour, or the white light on it.
    return alpha > 128 && ((red > 84 && red - blue > 22) || (red > 190 && red >= blue - 6)) && !inside(DIE, x, y);
  };
  const queue = points.map(([x, y]) => [x, y]);
  for (const [x, y] of queue) if (!own(x, y)) throw new Error(`No letter at ${x}, ${y}`);
  while (queue.length) {
    const [x, y] = queue.pop();
    if (x < 0 || y < 0 || x >= W || y >= H || mask[at(x, y)] || !own(x, y)) continue;
    mask[at(x, y)] = 1;
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return mask;
}

/** How far every pixel is from the nearest one that is set (Felzenszwalb and Huttenlocher). */
function distance(mask, w, h) {
  const FAR = 1e12;
  const d = Float64Array.from(mask, (m) => (m ? 0 : FAR));
  const pass = (n, index) => {
    const f = new Float64Array(n);
    const v = new Int32Array(n);
    const z = new Float64Array(n + 1);
    for (let q = 0; q < n; q++) f[q] = d[index(q)];
    let k = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      const meet = () => (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      let s = meet();
      while (s <= z[k]) {
        k--;
        s = meet();
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      d[index(q)] = (q - v[k]) ** 2 + f[v[k]];
    }
  };
  for (let x = 0; x < w; x++) pass(h, (q) => q * w + x);
  for (let y = 0; y < h; y++) pass(w, (q) => y * w + q);
  return d.map(Math.sqrt);
}

const clamp = (t) => Math.min(1, Math.max(0, t));
/** Lays colour c with strength a over what is in buffer o at k. */
function over(o, k, c, a) {
  const under = (o[k + 3] / 255) * (1 - a);
  const all = a + under;
  if (all === 0) return;
  for (let n = 0; n < 3; n++) o[k + n] = Math.round((c[n] * a + o[k + n] * under) / all);
  o[k + 3] = Math.round(all * 255);
}

/** The letters of one word, cut out of the logo. */
function word(points) {
  const mask = letters(points);
  let [x0, y0, x1, y1] = [W, H, 0, 0];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!mask[at(x, y)]) continue;
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
  }
  const pad = 4;
  const w = x1 - x0 + 1 + 2 * pad;
  const h = y1 - y0 + 1 + 2 * pad;
  const cut = new Uint8Array(w * h);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cut[(y - y0 + pad) * w + x - x0 + pad] = mask[at(x, y)];
  const far = distance(cut, w, h);
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [fromX, fromY] = [x - pad + x0, y - pad + y0];
      const s = at(fromX, fromY) * 4;
      const reach = inside(DIE, fromX, fromY) ? 0 : 2.5;
      over(out, (y * w + x) * 4, [logo[s], logo[s + 1], logo[s + 2]], clamp(reach - far[y * w + x]));
    }
  }
  return sharp(out, { raw: { width: w, height: h, channels: 4 } });
}

/** One dark plate under all the words, as in the logo: it follows their shape and closes the gaps between them. */
async function plateUnder(words) {
  const REACH = 25;
  const CLOSE = 34;
  const alpha = await sharp(await sharp(empty).composite(words).png().toBuffer()).extractChannel(3).raw().toBuffer();
  const far = distance(alpha.map((a) => (a > 128 ? 1 : 0)), SIZE, SIZE);
  const within = distance(Uint8Array.from(far, (d) => (d > REACH + CLOSE ? 1 : 0)), SIZE, SIZE);
  // Holes that are left, inside a letter, belong to the plate.
  const open = new Uint8Array(SIZE * SIZE);
  const queue = [0];
  while (queue.length) {
    const i = queue.pop();
    if (open[i] || within[i] > CLOSE) continue;
    open[i] = 1;
    const x = i % SIZE;
    if (x > 0) queue.push(i - 1);
    if (x < SIZE - 1) queue.push(i + 1);
    if (i >= SIZE) queue.push(i - SIZE);
    if (i < SIZE * (SIZE - 1)) queue.push(i + SIZE);
  }
  // Rounded off, so that it looks cut by hand and not by a computer.
  const SOFT = 7;
  const solid = Buffer.from(open.map((o) => (o ? 0 : 255)));
  const field = await sharp(solid, { raw: { width: SIZE, height: SIZE, channels: 1 } }).blur(SOFT).extractChannel(0).raw().toBuffer();
  const slope = 255 / (SOFT * 2.5);
  const out = Buffer.alloc(SIZE * SIZE * 4);
  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      const i = y * SIZE + x;
      const d = (field[i] - 127.5) / slope;
      if (d < -1) continue;
      // Lit from above along its rim.
      const across = field[i + 1] - field[i - 1];
      const down = field[i + SIZE] - field[i - SIZE];
      const rim = clamp(1 - Math.abs(d - 5.5) / 3.2) * clamp(down / (Math.hypot(across, down) || 1));
      over(out, i * 4, [4 + 90 * rim, 40 + 120 * rim, 54 + 160 * rim], clamp(d + 0.5));
    }
  }
  return sharp(out, { raw: { width: SIZE, height: SIZE, channels: 4 } }).png().toBuffer();
}

/** The four pieces, cut out of the logo. */
async function pieces() {
  const first = SEEN.findIndex(([x]) => x === 784.5);
  const last = SEEN.findIndex(([x]) => x === 1190.5);
  const feet = SEEN.slice(first, last + 1);
  const outline = [[770, 0], [770, 200], [803, 212], [794, 226], [791, 232], [788, 242], [785.5, 252], [784, 260], ...feet, [1189.5, 262], [1186, 252], [1183, 245], [1177, 236], [1172, 224], [1200, 205], [1200, 0]];
  const shape = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><path fill="#fff" d="M${outline.map((p) => p.join(' ')).join('L')}Z"/></svg>`,
  );
  const cut = await sharp(here('logo.png')).composite([{ input: shape, blend: 'dest-in' }]).png().toBuffer();
  return sharp(cut).extract({ left: 776, top: 0, width: 424, height: 304 });
}

/** The back layer: the colour of the logo's plate, and the board running out of the picture. */
async function back() {
  const out = Buffer.alloc(SIZE * SIZE * 4);
  const place = toBoard([[60, 900], [768, 560], [1476, 900], [768, 1500]]);
  const FINE = 3;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const glow = clamp(1 - Math.hypot(x - 768, (y - 560) * 1.15) / 820) ** 1.4;
      const base = [3 + 22 * glow, 44 + 104 * glow, 56 + 98 * glow];
      const sum = [0, 0, 0];
      for (let i = 0; i < FINE * FINE; i++) {
        const [u, v] = place(x + ((i % FINE) + 0.5) / FINE, y + (Math.floor(i / FINE) + 0.5) / FINE);
        const off = Math.max(-u, -v, u - 15, v - 15);
        let c = base;
        if (off < 0) c = board(u, v);
        else if (off < 0.22) c = [70, 34, 14];
        else if (off < 0.5) c = [240 - 260 * Math.abs(off - 0.34), 182 - 260 * Math.abs(off - 0.34), 62];
        else if (off < 1.25) c = [112 - 34 * (off - 0.5), 58 - 20 * (off - 0.5), 30];
        for (let n = 0; n < 3; n++) sum[n] += c[n] / (FINE * FINE);
      }
      // Quieter behind the words.
      const quiet = 1 - 0.34 * clamp(1.25 - Math.hypot((x - 768) / 560, (y - 960) / 330));
      const tone = quiet * (0.93 + 0.08 * paint(x / 40, y / 22) + 0.05 * paint(x / 11, y / 7));
      const k = (y * SIZE + x) * 4;
      for (let n = 0; n < 3; n++) out[k + n] = Math.min(255, Math.round(sum[n] * tone));
      out[k + 3] = 255;
    }
  }
  return sharp(out, { raw: { width: SIZE, height: SIZE, channels: 4 } }).png().toBuffer();
}

const scaled = async (image, width) => {
  const { data, info: size } = await sharp(await image.png().toBuffer()).resize({ width, kernel: 'lanczos3' }).png().toBuffer({ resolveWithObject: true });
  return { input: data, width: size.width, height: size.height };
};

const LAYOUT = { pieces: [590, 300], words: [['ludo', 610, 668], ['baithak', 610, 868]] };

const empty = { create: { width: SIZE, height: SIZE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } };
const four = await scaled(await pieces(), LAYOUT.pieces[0]);
const left = Math.round((SIZE - four.width) / 2);
const shade = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><filter id="b"><feGaussianBlur stdDeviation="14"/></filter><ellipse cx="768" cy="${LAYOUT.pieces[1] + four.height * 0.93}" rx="${four.width * 0.52}" ry="${four.height * 0.1}" fill="#000" opacity=".5" filter="url(#b)"/></svg>`,
);
const front = [{ input: shade, left: 0, top: 0 }, { input: four.input, left, top: LAYOUT.pieces[1] }];
const texts = [];
for (const [name, width, top] of LAYOUT.words) {
  const w = await scaled(word(LETTERS[name]), width);
  texts.push({ input: w.input, left: Math.round((SIZE - w.width) / 2), top });
}
front.push({ input: await plateUnder(texts), left: 0, top: 0 }, ...texts);
await sharp(await back()).toFile(here('icon-back.png'));
await sharp(empty).composite(front).png().toFile(here('icon-front.png'));
// As a shop shows it: the middle of the two together.
const whole = await sharp(here('icon-back.png')).composite([{ input: here('icon-front.png') }]).png().toBuffer();
await sharp(whole).extract({ left: 256, top: 256, width: 1024, height: 1024 }).removeAlpha().png().toFile(here('icon.png'));
