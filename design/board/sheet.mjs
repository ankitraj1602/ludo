// Cuts the photographs to the phone's width and puts them side by side on one sheet.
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
