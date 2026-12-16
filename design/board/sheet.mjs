// Cuts the photographs to the phone's width, puts them side by side on one
// sheet, and draws the templates for whoever makes a board or a logo instead.
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

const dir = 'design/board/';
const names = ['1-classic', '2-royal', '3-festival', '4-glossy', '5-classic-longer', '6-glossy-longer'];
const titles = ['1  Classic', '2  Royal', '3  Festival', '4  Glossy', '5  Classic, longer', '6  Glossy, longer'];
const shots = [];
for (const n of names) {
  const cut = await sharp(readFileSync(`${dir}${n}.png`)).extract({ left: 0, top: 0, width: 780, height: 1688 }).png().toBuffer();
  await sharp(cut).toFile(`${dir}${n}.png`);
  shots.push(await sharp(cut).resize(600).png().toBuffer());
}
const [w, h, gap, cap] = [600, 1298, 40, 90];
const label = (t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${cap}"><text x="${w / 2}" y="62" font-family="Arial" font-weight="700" font-size="44" text-anchor="middle" fill="#fff">${t}</text></svg>`);
await sharp({ create: { width: 3 * w + 4 * gap, height: 2 * (h + cap) + 3 * gap, channels: 3, background: '#1b1d24' } })
  .composite(shots.flatMap((input, i) => {
    const left = gap + (i % 3) * (w + gap);
    const top = gap + Math.floor(i / 3) * (h + cap + gap);
    return [{ input: label(titles[i]), left, top }, { input, left, top: top + cap }];
  }))
  .jpeg({ quality: 88 })
  .toFile(`${dir}options.jpg`);

// The board, 200 pixels to a square.
const S = 200;
const COLORS = { red: '#f08a8a', green: '#8fd6a4', yellow: '#fbe08a', blue: '#8fb5f5' };
const at = (c, r, cw = 1, rh = 1, fill = '#fff') => `<rect x="${c * S}" y="${r * S}" width="${cw * S}" height="${rh * S}" fill="${fill}" stroke="#333" stroke-width="4"/>`;
const text = (c, r, t, size = 34) => `<text x="${c * S}" y="${r * S + size / 3}" font-family="Arial" font-weight="700" font-size="${size}" text-anchor="middle" fill="#222">${t}</text>`;
let svg = '';
for (let r = 0; r < 15; r++) for (let c = 0; c < 15; c++) svg += at(c, r);
for (const [name, c, r] of [['green', 0, 0], ['yellow', 9, 0], ['red', 0, 9], ['blue', 9, 9]]) {
  svg += at(c, r, 6, 6, COLORS[name]) + at(c + 1, r + 1, 4, 4) + text(c + 3, r + 0.5, `${name.toUpperCase()} HOUSE  6 x 6 squares`, 56);
  for (const [a, b] of [[2, 2], [4, 2], [2, 4], [4, 4]]) svg += `<circle cx="${(c + a) * S}" cy="${(r + b) * S}" r="110" fill="${COLORS[name]}" stroke="#333" stroke-width="4"/>${text(c + a, r + b, 'piece')}`;
}
const lane = (name, cells) => cells.forEach(([c, r]) => (svg += at(c, r, 1, 1, COLORS[name])));
lane('green', [1, 2, 3, 4, 5].map((c) => [c, 7]));
lane('yellow', [1, 2, 3, 4, 5].map((r) => [7, r]));
lane('blue', [9, 10, 11, 12, 13].map((c) => [c, 7]));
lane('red', [9, 10, 11, 12, 13].map((r) => [7, r]));
for (const [name, c, r] of [['green', 1, 6], ['yellow', 8, 1], ['blue', 13, 8], ['red', 6, 13]]) svg += at(c, r, 1, 1, COLORS[name]) + text(c + 0.5, r + 0.5, 'START ★');
for (const [c, r] of [[2, 8], [6, 2], [12, 6], [8, 12]]) svg += text(c + 0.5, r + 0.5, 'SAFE ★');
for (const [c, r, a] of [[0, 7, '→'], [7, 0, '↓'], [14, 7, '←'], [7, 14, '↑']]) svg += text(c + 0.5, r + 0.5, a, 110);
svg += at(6, 6, 3, 3);
for (const [name, p] of [['green', '6,6 6,9'], ['yellow', '6,6 9,6'], ['blue', '9,6 9,9'], ['red', '6,9 9,9']]) {
  const pts = `${p} 7.5,7.5`.split(' ').map((q) => q.split(',').map((v) => v * S).join(',')).join(' ');
  svg += `<polygon points="${pts}" fill="${COLORS[name]}" stroke="#333" stroke-width="4"/>`;
}
const page = (size, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="100%" height="100%" fill="#fff"/>${body}</svg>`);
await sharp(page(3000, svg)).png({ palette: true }).toFile('design/brief/board-template-3000.png');

// The icon: what a phone may cut away, and what it never does.
await sharp(page(1024, `<rect width="1024" height="1024" fill="#f6d6d6"/><circle cx="512" cy="512" r="341" fill="#fff3c9"/><circle cx="512" cy="512" r="312" fill="#c9efd2" stroke="#1d7a38" stroke-width="5"/>
  <g font-family="Arial" font-weight="700" text-anchor="middle" fill="#222"><text x="512" y="500" font-size="44">Keep everything important</text><text x="512" y="556" font-size="44">inside the green circle</text><text x="512" y="110" font-size="36">Background only: phones cut the corners</text></g>`)).png({ palette: true }).toFile('design/brief/icon-template-1024.png');
