// The faces of the computer players.
//
// Each is a head and shoulders in a round frame, drawn in code: a light side
// and a dark side, and a gloss where the light strikes. Who they are is in the catalogue of words and
// how they play is in ai/; this file is only what they look like.
//
// A face is put together from the same few parts (a head, eyes, brows, a nose,
// a mouth) so that the eight belong together, and then given what is its own:
// the hair, what is worn, and what the face is doing.

import type { BotId } from '../../ai/cast';
import {
  ADULT,
  blush,
  both,
  brow,
  CHILD,
  defs,
  eye,
  framed,
  GOLD,
  head,
  LIP,
  lashed,
  laughing,
  line,
  mouth,
  n,
  neck,
  nose,
  type Paints,
  shoulders,
  spectacles,
} from './head';

// ---------------------------------------------------------------- the eight

/** Dadi: silver hair parted in the middle under the end of her sari, round gold spectacles, a bindi. */
function dadi(id: string): string {
  const p: Paints = {
    wall: ['#ffe9c4', '#f0a45a'],
    skin: { light: '#f4cba6', base: '#dba677', dark: '#a9704a' },
    hair: { light: '#ffffff', base: '#dcdce4', dark: '#a3a3b2' },
    cloth: { light: '#f0679a', base: '#c9286a', dark: '#8a1548' },
  };
  const k = ADULT;
  return `${defs(id, p)}
<path d="M13 100C15 62 22 16 50 11c28 5 35 51 37 89z" fill="url(#${id}c)"/>
${line('M26 100C25 60 31 22 50 18.5 69 22 75 60 74 100', GOLD, 2.2)}
<path d="M30 100C29 62 34 26 50 23c16 3 21 39 20 77z" fill="#5d0d31" opacity=".55"/>
${shoulders('#1f7a63')}
<path d="M58 73.5c14 3 27 9 34 22v4.5H49z" fill="url(#${id}c)"/>${line('M58.5 74 49.5 100', GOLD, 2)}
${neck(p.skin)}${head(id, k, p.skin)}
<path d="M33 44.5C31.5 30 40 22 50 22s18.5 8 17 22.5C64 35.5 57.5 30 50 28.5 42.5 30 36 35.5 33 44.5z" fill="url(#${id}h)"/>${line('M50 22.3v6', p.hair.dark, 0.9)}
${line('M36.5 37c2-3.5 5-6 9-7.5', '#fff', 1.2, 0.7)}
<circle cx="50" cy="36.8" r="1.8" fill="#c8202f"/>
${both(k, brow('#b9b3b0', 1.7, -1.2))}${both(k, eye(0.92))}
${line('M36.8 49.5l-2 1.2M63.2 49.5l2 1.2', p.skin.dark, 0.9, 0.7)}
${nose(k, p.skin)}<circle cx="47.4" cy="53.5" r="1" fill="${GOLD}"/>
${line('M41.5 53q-1.8 3.2 0 6.2M58.5 53q1.8 3.2 0 6.2', p.skin.dark, 1, 0.55)}
${blush(k)}${mouth(k, 'soft')}
${spectacles(k, GOLD, 1.3, true)}`;
}

/** Rocky: a quiff, heavy brows, a day's stubble and a half smile, in a rider's jacket. */
function rocky(id: string): string {
  const p: Paints = {
    wall: ['#a9ecff', '#2f8fd6'],
    skin: { light: '#ecc097', base: '#cd935f', dark: '#93603a' },
    hair: { light: '#565064', base: '#221d28', dark: '#0d0b10' },
    cloth: { light: '#5a5d6c', base: '#2c2e39', dark: '#14151b' },
  };
  const k = ADULT;
  return `${defs(id, p)}
${shoulders(`url(#${id}c)`)}
<path d="M40.5 73q9.5 9 19 0l4 5.5q-13.5 13 -27 0z" fill="#e23b44"/>
<path d="M39 73.5l-10 5 13 15 4.5-13z" fill="#70748a"/><path d="M61 73.5l10 5-13 15-4.5-13z" fill="#4b4e60"/>
${line('M20 88c3-3 7-5 11-6.5', '#fff', 1.4, 0.25)}
${neck(p.skin)}${head(id, k, p.skin)}
<path d="M34.5 50c1 10 7 16 15.5 16s14.5-6 15.5-16c-2 5.5-4.5 7.5-7.5 8-2.5-3-13.5-3-16 0-3-.5-5.5-2.5-7.5-8z" fill="#1a1212" opacity=".3"/>
<path d="M33.2 45c-.6-5.5 0-9 1.8-12.5l2 9.5zM66.8 45c.6-5.5 0-9-1.8-12.5l-2 9.5z" fill="${p.hair.base}" opacity=".75"/>
<path d="M34 36.5C31 22 40 13 53 13.5c10 .5 16 8 14 22C64.5 31 61 28.5 56 28c-7-2-15 0-19 3.5-1.5 1.5-2.5 3-3 5z" fill="url(#${id}h)"/>
${line('M39.5 22.5c5-5 13-6.5 20-3.5', '#8d86a0', 1.6, 0.55)}${line('M43 26c4-2.5 9-3.5 14-2.5', '#8d86a0', 1.1, 0.35)}
${both(k, brow(p.hair.dark, 2.5, 1.4))}${both(k, eye())}
${nose(k, p.skin)}${mouth(k, 'smirk')}
<circle cx="${50 - k.w - 0.4}" cy="51" r="1.2" fill="#e8e8f0"/>`;
}

/** Meera: a high ponytail under a sports band, bright eyes and a quick grin, in a track jacket. */
function mei(id: string): string {
  const p: Paints = {
    wall: ['#ded3ff', '#7b5fe0'],
    skin: { light: '#f3c8a2', base: '#d79d6f', dark: '#a16842' },
    hair: { light: '#5b4a52', base: '#2a1f25', dark: '#120c10' },
    cloth: { light: '#7df0e0', base: '#16bfae', dark: '#0b7f76' },
  };
  const k = ADULT;
  return `${defs(id, p)}
<path d="M58 20c11-9 26-2 26 13 0 11-6 19-10 28 0-11-3-21-12-27z" fill="url(#${id}h)"/>${line('M66 21c7-2 13 3 13 11', '#8a7480', 1.5, 0.45)}
${shoulders(`url(#${id}c)`)}
${line('M13 92c5-8 14-13 26-16M87 92c-5-8-14-13-26-16', '#fff', 2.2, 0.85)}
<path d="M39.5 72.5q10.5 9 21 0l3 6q-13.5 11 -27 0z" fill="#f4fbfb"/>${line('M50 81v19', '#f4fbfb', 1.6)}
${neck(p.skin)}${head(id, k, p.skin)}
<path d="M32.5 46C30.5 29 39 19 50 19s19.5 10 17.5 27c-1.5-7-4-11-8-13.5C53 34.5 44 36 37 33.5c-2.5 3-4 7-4.5 12.5z" fill="url(#${id}h)"/>
${line('M33.5 31.5C40 24 60 24 66.5 31.5', '#ff5a8a', 3.4)}${line('M36 29.5c4-3 9-4.5 14-4.5', '#fff', 1, 0.6)}
${line('M40 22.5c4-2 9-2.5 14-1.5', '#8a7480', 1.3, 0.5)}
${both(k, brow(p.hair.base, 1.8, 0.2, 0.3))}${both(k, lashed)}
${nose(k, p.skin)}${blush(k)}${mouth(k, 'grin')}
<circle cx="${50 - k.w - 0.4}" cy="51.5" r="1.3" fill="${GOLD}"/><circle cx="${50 + k.w + 0.4}" cy="51.5" r="1.3" fill="${GOLD}"/>`;
}

/** Prof: thinning grey hair combed to one side, squared spectacles and a full moustache, in a sleeveless pullover. */
function prof(id: string): string {
  const p: Paints = {
    wall: ['#fbeecb', '#cfa55c'],
    skin: { light: '#cf9c76', base: '#a8714b', dark: '#74482c' },
    hair: { light: '#9a9aa6', base: '#55555f', dark: '#2c2c33' },
    cloth: { light: '#58b3b6', base: '#23797f', dark: '#11484d' },
  };
  const k = ADULT;
  return `${defs(id, p)}
${shoulders(`url(#${id}c)`)}
<path d="M40.5 73.5l9.5 15 9.5-15-3-2q-6.5 5.5 -13 0z" fill="#fbfbf7"/>
<path d="M41 72l-5 4.5 9.5 8.5 4.5-6.5zM59 72l5 4.5-9.5 8.5-4.5-6.5z" fill="#e6e6df"/>
${line('M36.5 76.5l13.5 22 13.5-22', '#0c3539', 1.4, 0.6)}
${neck(p.skin)}${head(id, k, p.skin)}
<path d="M33.5 41C32 28 40 20.5 50 20.5S68 28 66.5 41c-1.5-6-4-9.5-7.5-11-6 2.5-14 1-18.5-3-3.5 2.5-5.5 7-7 14z" fill="url(#${id}h)"/>
${line('M34.5 38c.5-4 2-7 4.5-9.5M65.5 38c-.5-4-2-6.5-4-8.5', '#d9d9e0', 1.5, 0.8)}${line('M43 23.5c4-1.5 9-1.5 13 .5', '#b9b9c4', 1.2, 0.6)}
${line('M43 35.5q7-1.5 14 0M44.5 32.5q5.5-1 11 0', p.skin.dark, 0.9, 0.5)}
${both(k, brow('#3a3a42', 2.1, 0.3))}${both(k, eye(0.9))}
${nose(k, p.skin)}
<path d="M41.5 56.8c2.5-4 6-4.5 8.5-2 2.5-2.5 6-2 8.5 2-3 1.5-6 1.5-8.5-.2-2.5 1.7-5.5 1.7-8.5.2z" fill="#5c5c66"/>${line('M44 56c2-1.5 4-1.8 5.5-.8', '#c9c9d2', 0.8, 0.7)}
${line('M46 60.3q4 2 8 0', LIP, 1.5)}
${spectacles(k, '#22242c', 1.5, false)}`;
}

/** Jinx: the child at the table, in a conjuror's hat too big for him, one brow up and a grin with a gap in it. */
function jinx(id: string): string {
  const p: Paints = {
    wall: ['#ffd0f0', '#b352d6'],
    skin: { light: '#f8d4ae', base: '#e3ad7e', dark: '#b47b50' },
    hair: { light: '#5a4a58', base: '#241a24', dark: '#0e090e' },
    cloth: { light: '#7a5bd0', base: '#4a2f9a', dark: '#291760' },
  };
  const k = CHILD;
  return `${defs(id, p)}
${shoulders(`url(#${id}c)`)}
<path d="M38 76l-9-13 13 7zM62 76l9-13-13 7z" fill="#35207a"/>
<path d="M42 73.5q8 7 16 0l2.5 5.5q-10.5 9 -21 0z" fill="#fbfbff"/>
<path d="M50 79.5l-8.5-4.5v9zM50 79.5l8.5-4.5v9z" fill="#e8324a"/><circle cx="50" cy="79.5" r="2.2" fill="#b81f37"/>
${neck(p.skin)}${head(id, k, p.skin)}
<path d="M31 47.5C28.5 32 38 22 50 22s21.5 10 19 25.5c-1.5-4-3-6.5-5-8l-3 4.5-3.5-6.5-4 5.5-4-6.5-4 6-3.5-5-3 4.5c-1 1.5-1.7 3.5-2 6z" fill="url(#${id}h)"/>
<g transform="rotate(-11 50 24)">
  <rect x="36" y="3" width="28" height="21" rx="2.5" fill="#23232d"/><rect x="36" y="3" width="9" height="21" rx="2.5" fill="#4b4b5c" opacity=".7"/>
  <rect x="36" y="17" width="28" height="5" fill="#f04a86"/>
  <ellipse cx="50" cy="24.5" rx="22" ry="4.6" fill="#16161d"/><path d="M29 23.5c8-2.5 34-2.5 42 0" fill="none" stroke="#5a5a6e" stroke-width="1" opacity=".8"/>
</g>
<path d="M79 12l1.3 3.7 3.7 1.3-3.7 1.3L79 22l-1.3-3.7-3.7-1.3 3.7-1.3z" fill="#ffe27a"/>
<path d="M${50 - k.eyeX + 4.6} ${k.eyeY - 6.4}Q${50 - k.eyeX} ${k.eyeY - 8} ${50 - k.eyeX - 4.4} ${k.eyeY - 6.2}" fill="none" stroke="${p.hair.base}" stroke-width="1.9" stroke-linecap="round"/>
<path d="M${50 + k.eyeX - 4.4} ${k.eyeY - 8.2}Q${50 + k.eyeX + 0.5} ${k.eyeY - 11.5} ${50 + k.eyeX + 4.8} ${k.eyeY - 8}" fill="none" stroke="${p.hair.base}" stroke-width="1.9" stroke-linecap="round"/>
${both(k, eye(1.28))}
${line(`M50.5 ${k.eyeY + 4.5}q1.8 2.5 -.8 3.3`, p.skin.dark, 1.2)}
${[-1, 1].map((s) => [0, 1, 2].map((i) => `<circle cx="${n(50 + s * (9.5 + i * 2.1))}" cy="${n(k.eyeY + 6.2 + (i % 2) * 1.3)}" r=".650" fill="${p.skin.dark}" opacity=".7"/>`).join('')).join('')}
${blush(k)}${mouth(k, 'grin')}<rect x="50.4" y="${k.chin - 8.8}" width="1.9" height="2.3" fill="#6a1c22"/>`;
}

/** Bikash: white hair combed back from a high brow, heavy black spectacles, a mouth that gives nothing away, a shawl over his kurta. */
function viktor(id: string): string {
  const p: Paints = {
    wall: ['#dbe6f3', '#6e86aa'],
    skin: { light: '#f1c7a1', base: '#d6a276', dark: '#9d6a45' },
    hair: { light: '#ffffff', base: '#d6d6de', dark: '#9c9cab' },
    cloth: { light: '#b84358', base: '#8a2238', dark: '#541021' },
  };
  const k = ADULT;
  return `${defs(id, p)}
${shoulders('#f4ecdb')}
<path d="M44 73.5h12v26.5H44z" fill="#fffaf0"/>${line('M50 76v24', '#cdbf9f', 1)}<circle cx="50" cy="83" r="1.1" fill="#b9a67c"/><circle cx="50" cy="91" r="1.1" fill="#b9a67c"/>
<path d="M7 100C7 85 21 78 39 74l5 3.5L34 100zM93 100C93 85 79 78 61 74l-5 3.5L66 100z" fill="url(#${id}c)"/>
${line('M42.5 78.5 33 100M57.5 78.5 67 100', GOLD, 1.6)}
${neck(p.skin)}<path d="M40.5 72q9.5 6 19 0v3.5q-9.5 6 -19 0z" fill="#fffaf0"/>
${head(id, k, p.skin)}
<path d="M32.8 45C30.5 29 39.5 19.5 50 19.5S69.5 29 67.2 45c-1.2-7.5-3.7-11.5-7.2-13.5-5.5-2.5-14.5-2.5-20 0-3.5 2-6 6-7.2 13.5z" fill="url(#${id}h)"/>
${line('M40 24.5c1 3 1.5 5 1.5 7M46 22c.5 3 .5 5.5.2 8M54 22c-.5 3-.5 5.5-.2 8M60 24.5c-1 3-1.5 5-1.5 7', p.hair.dark, 0.9, 0.7)}
${line('M43.5 36q6.5-1.5 13 0', p.skin.dark, 0.9, 0.5)}
${both(k, brow('#8d8d9a', 2.6, 1.5))}${both(k, eye(0.88))}
${nose(k, p.skin)}
${line('M41 52.5q-2 4 0 8M59 52.5q2 4 0 8', p.skin.dark, 1.1, 0.6)}
${mouth(k, 'flat')}
${spectacles(k, '#17181d', 2.1, false)}`;
}

/** Captain Leela: a ship's master's white cap over dark hair with one grey streak, a level look, gold on her shoulders. */
function captain(id: string): string {
  const p: Paints = {
    wall: ['#c6f4f1', '#27a2b6'],
    skin: { light: '#dfae84', base: '#bf865b', dark: '#885636' },
    hair: { light: '#5d5560', base: '#231c22', dark: '#0f0b0e' },
    cloth: { light: '#3d5591', base: '#1d2b53', dark: '#0e1530' },
  };
  const k = ADULT;
  return `${defs(id, p)}
<path d="M31 50C27 30 37 19 50 19s23 11 19 31c2 8 0 15-6 18H37c-6-3-8-10-6-18z" fill="url(#${id}h)"/>
${shoulders(`url(#${id}c)`)}
<path d="M41 73.5l9 11 9-11-3-2q-6 5 -12 0z" fill="#fbfbff"/><path d="M48.3 80h3.4l1.3 14-3 4-3-4z" fill="#12182f"/>
<path d="M41.5 72l-6 5 9 9 5.5-7zM58.5 72l6 5-9 9-5.5-7z" fill="#eceef6"/>
<g fill="${GOLD}"><path d="M13 86l14-7.5 3 5.5-15 8z"/><path d="M87 86l-14-7.5-3 5.5 15 8z"/></g>
${line('M17.5 87.5l10-5.5M82.5 87.5l-10-5.5', '#8a6417', 1)}
${neck(p.skin)}${head(id, k, p.skin)}
<path d="M32.7 47C31 33 38 27.5 50 27.5S69 33 67.3 47c-1-4.5-2.5-7.5-4.5-9.5-4 1-9-.5-12.8-4-3.8 3.5-8.8 5-12.8 4-2 2-3.5 5-4.5 9.5z" fill="url(#${id}h)"/>
${line('M38.5 37c3 .5 7-1 10-3.5', '#c9c9d6', 1.7, 0.85)}
<path d="M29.5 27C29 14 38.5 8.5 50 8.5S71 14 70.5 27c-6-3-13-4.5-20.5-4.5S35.5 24 29.5 27z" fill="#fff"/><path d="M52 9c10 .5 18.5 6 18.5 18-4-2-8.5-3.3-13.5-4z" fill="#c9cfdd" opacity=".7"/>
<path d="M29.5 27c6-3 13-4.5 20.5-4.5S64.5 24 70.5 27v5c-6-3-13-4.5-20.5-4.5S35.5 29 29.5 32z" fill="#1d2b53"/>
<circle cx="50" cy="25.8" r="3.4" fill="${GOLD}"/>${line('M50 23.8v4M48.3 26.5q1.7 1.6 3.4 0M48.8 24.8h2.4', '#7a5612', 0.8)}
<path d="M30.5 32c6-3.5 12.5-5 19.5-5s13.5 1.5 19.5 5c-3.5 3-10 4.5-19.5 4.5S34 35 30.5 32z" fill="#10162c"/>${line('M36 31.5c4.5-2 9-2.8 14-2.8', '#5d6a94', 1.1, 0.8)}
<circle cx="50" cy="40.3" r="1.3" fill="#8a1530"/>
${both(k, brow(p.hair.base, 1.9, 0.6))}${both(k, lashed)}
${nose(k, p.skin)}${blush(k)}
<path d="M44 ${k.chin - 8.5}q6 5 12 0q-6 2.2 -12 0z" fill="#a8383f"/>${mouth(k, 'smile')}
<circle cx="${50 - k.w - 0.4}" cy="51.5" r="1.4" fill="${GOLD}"/><circle cx="${50 + k.w + 0.4}" cy="51.5" r="1.4" fill="${GOLD}"/>`;
}

/** Bunty: a bright turban, a full beard with the moustache turned up, and a laugh that shuts his eyes. A drum's strap over his kurta. */
function bruno(id: string): string {
  const p: Paints = {
    wall: ['#d2f8dc', '#37b07a'],
    skin: { light: '#f2c59c', base: '#d99f6e', dark: '#a1683e' },
    hair: { light: '#4e434c', base: '#1f181d', dark: '#0c080b' },
    cloth: { light: '#ff7fa8', base: '#e0306e', dark: '#941547' },
  };
  const k = ADULT;
  return `${defs(id, p)}
${shoulders('#ffc928')}
<path d="M40 73.5q10 9 20 0l2.5 4q-12.5 11 -25 0z" fill="#fff3bf"/>${line('M50 82v18', '#d99a10', 1.3)}
<path d="M27 100l30-24.5 7 4.5-25 20z" fill="#d42a3c"/>${line('M30.5 100l29-23.5M36.5 100l25.5-20.5', GOLD, 1.1)}
${neck(p.skin)}${head(id, k, p.skin)}
<path d="M33.2 46c0 15 7 25.5 16.8 25.5S66.8 61 66.8 46c-1.8 5.5-4.3 8-7.3 8.5-3-3.5-16-3.5-19 0-3-.5-5.5-3-7.3-8.5z" fill="url(#${id}h)"/>
${line('M40 63c3 3.5 6.5 5 10 5', '#6d5f68', 1.3, 0.5)}
<path d="M43.5 ${k.chin - 8.5}q6.5 1.5 13 0q-1 6.5 -6.5 6.5t-6.5 -6.5z" fill="#6a1c22"/><path d="M44.8 ${n(k.chin - 7.9)}q5.2 1.2 10.4 0l-.6 2q-4.6 1.1 -9.2 0z" fill="#fff"/>
<path d="M50 54.3c-2.5-2.3-6.5-2.3-9.3 1-1.5.3-2.7-.5-3.4-2 .2 3.3 2 5.2 4.7 4.9 3 .1 5.8-.7 8-2.1 2.2 1.4 5 2.2 8 2.1 2.7.3 4.5-1.6 4.7-4.9-.7 1.5-1.9 2.3-3.4 2-2.8-3.3-6.8-3.3-9.3-1z" fill="url(#${id}h)"/>
<path d="M30 41C25 19 38 6.5 50 6.5S75 19 70 41L50 25.5z" fill="url(#${id}c)"/>
${line('M31 36.5C36 27 43 23 50 25.5M69 36.5C64 27 57 23 50 25.5M33 25c6-6 12-6 17 .5M67 25c-6-6-12-6-17 .5M39.5 14.5c5-2.5 8-.5 10.5 11M60.5 14.5c-5-2.5-8-.5-10.5 11', p.cloth.dark, 1.3, 0.75)}
${line('M36 17c4-5 9-7.5 14-7.5', '#ffd0e0', 1.6, 0.6)}
<path d="M46.3 28.4L50 25.5l3.7 2.9L50 31.3z" fill="#ffd23c"/>
${both(k, brow(p.hair.base, 2.4, -1.4, 0.8))}${both(k, laughing)}
${nose(k, p.skin)}${blush(k)}`;
}

const FACES: Record<BotId, (id: string) => string> = { dadi, rocky, mei, prof, jinx, viktor, captain, bruno };

/** The face of a computer player, as an element. It fills its place, which rounds it. */
export const portrait = (id: BotId): SVGSVGElement => framed(FACES[id]);
