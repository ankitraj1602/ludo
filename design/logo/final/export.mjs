// Puts the logo and the icon wherever the app and the store need them, each in
// the size and the format asked for there.
//
//   node design/logo/final/logo.mjs && node design/logo/final/icon.mjs && node design/logo/final/export.mjs
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { here } from './board.mjs';

const root = (path) => here(`../../../${path}`);
const res = (path) => root(`android/app/src/main/res/${path}`);
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

const logo = await sharp(here('logo.png')).trim({ background: CLEAR, threshold: 4 }).png().toBuffer();
// Three times the width it is shown at on a phone.
await sharp(logo).resize({ width: 1000 }).webp({ quality: 88, alphaQuality: 95, effort: 6 }).toFile(root('src/ui/art/pictures/logo.webp'));
await sharp(logo).resize({ width: 800 }).webp({ quality: 86, effort: 6 }).toFile(root('site/ludo/logo.webp'));

// In a browser. The larger two are for a home screen.
for (const size of [64, 192, 512]) await sharp(here('icon.png')).resize(size).png({ palette: size === 64 }).toFile(root(`public/icon-${size}.png`));
// Google Play: 512, square, not transparent.
await sharp(here('icon.png')).resize(512).removeAlpha().png().toFile(root('docs/store/icon-512.png'));

// Android: the icon in two layers of 108 units, and the logo for the moment the app takes to open.
// A phone cuts that one to a circle of 192 units in a picture of 288.
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [name, dots] of Object.entries(DENSITIES)) {
  await mkdir(res(`mipmap-${name}`), { recursive: true });
  await mkdir(res(`drawable-${name}`), { recursive: true });
  for (const [layer, file] of [['background', 'icon-back.png'], ['foreground', 'icon-front.png']]) {
    await sharp(here(file)).resize(108 * dots).webp({ quality: 90, effort: 6 }).toFile(res(`mipmap-${name}/ic_launcher_${layer}.webp`));
  }
  const small = await sharp(logo).resize({ width: Math.round(176 * dots) }).png().toBuffer();
  await sharp({ create: { width: 288 * dots, height: 288 * dots, channels: 4, background: CLEAR } })
    .composite([{ input: small }])
    .webp({ quality: 90, effort: 6 })
    .toFile(res(`drawable-${name}/opening.webp`));
}
