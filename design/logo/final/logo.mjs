// Puts a true Ludo board into the logo as it was received. Only the playing
// surface is replaced: the letters, the pieces and the tray stay as they were.
//
//   node design/logo/final/logo.mjs      writes logo.png beside this file
import sharp from 'sharp';
import { board, here, paint, SEEN, toBoard } from './board.mjs';

const { data, info } = await sharp(here('received.webp')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = info;
const shape = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><path fill="#fff" d="M${SEEN.map((p) => p.join(' ')).join('L')}Z"/></svg>`,
);
const one = (image) => image.extractChannel(0).raw().toBuffer();
const black = { background: '#000' };
const seen = await one(sharp(shape).flatten(black).blur(0.6));
// Whatever stands round the surface keeps some light from it.
const light = await one(sharp(await sharp(shape).flatten(black).png().toBuffer()).blur(6));

const place = toBoard();
const FINE = 5;
for (let y = 170; y < 520; y++) {
  for (let x = 630; x < 1330; x++) {
    const k = y * width + x;
    const cover = seen[k] / 255;
    if (cover === 0) continue;
    const sum = [0, 0, 0];
    for (let i = 0; i < FINE * FINE; i++) {
      const [u, v] = place(x + ((i % FINE) + 0.5) / FINE, y + (Math.floor(i / FINE) + 0.5) / FINE);
      const c = board(u, v);
      for (let n = 0; n < 3; n++) sum[n] += c[n] / (FINE * FINE);
    }
    const open = Math.min(1, Math.max(0, (light[k] / 255 - 0.45) / 0.5));
    const tone = (0.62 + 0.38 * open) * (0.9 + 0.12 * paint(x / 17, y / 9) + 0.08 * paint(x / 5, y / 3));
    for (let n = 0; n < 3; n++) data[k * 4 + n] = Math.round(data[k * 4 + n] * (1 - cover) + Math.min(255, sum[n] * tone) * cover);
  }
}
// A speck of the old red house shows between the blue and the yellow piece; the far house is yellow.
for (let y = 229; y < 241; y++) {
  for (let x = 1101; x < 1112; x++) {
    const k = (y * width + x) * 4;
    if (data[k] > 110 && data[k + 1] < 0.62 * data[k] && data[k + 2] > 0.2 * data[k]) {
      data[k + 1] = Math.round(data[k] * 0.66);
      data[k + 2] = Math.round(data[k] * 0.1);
    }
  }
}
await sharp(data, { raw: { width, height, channels: 4 } }).png().toFile(here('logo.png'));
