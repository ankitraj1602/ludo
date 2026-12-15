// The pictures a player can choose for themselves: sixteen people, women and
// men, young and old, from all over the country and dressed for their day.
// All of them are grown up: the game is for players of 13 and over, and its
// pictures must not say otherwise.
//
// Each is a few choices from the lists below (a skin, a wall, hair, what is
// worn) and, for some, something of their own on top.

import type { FaceId } from '../../table/protocol';
import {
  ADULT,
  blush,
  both,
  brow,
  defs,
  eye,
  framed,
  GOLD,
  head,
  lashed,
  laughing,
  line,
  type Mouth,
  mouth,
  neck,
  nose,
  shoulders,
  spectacles,
} from './head';
import type { Tone } from './kit';

const SKIN = {
  fair: { light: '#f8d3b0', base: '#e4b084', dark: '#b37d55' },
  wheat: { light: '#efc59c', base: '#d29a68', dark: '#98643d' },
  brown: { light: '#d7a277', base: '#b0764c', dark: '#774a2c' },
  deep: { light: '#b27b55', base: '#875436', dark: '#54311d' },
} satisfies Record<string, Tone>;

const HAIR = {
  black: { light: '#57505a', base: '#231d24', dark: '#0d0a0e' },
  brown: { light: '#8a6248', base: '#4a2f20', dark: '#24150d' },
  grey: { light: '#e6e6ec', base: '#a5a5b1', dark: '#6c6c79' },
  white: { light: '#ffffff', base: '#dfdfe6', dark: '#a6a6b3' },
} satisfies Record<string, Tone>;

const CLOTH = {
  red: { light: '#ff7c74', base: '#d8313a', dark: '#8c1522' },
  green: { light: '#6fdba2', base: '#1d9a63', dark: '#0c5a38' },
  blue: { light: '#7fb2ff', base: '#2f66d8', dark: '#173a8a' },
  amber: { light: '#ffdb76', base: '#f0a313', dark: '#a56506' },
  violet: { light: '#bda2ff', base: '#7a4fd6', dark: '#452688' },
  pink: { light: '#ff9cc4', base: '#e0447f', dark: '#96204f' },
  teal: { light: '#7fe8de', base: '#1aa79c', dark: '#0b625c' },
  white: { light: '#ffffff', base: '#f0ead9', dark: '#c3b896' },
  night: { light: '#5c6488', base: '#2b3152', dark: '#13172c' },
} satisfies Record<string, Tone>;

const WALL: Record<string, [string, string]> = {
  sun: ['#ffeebd', '#f2b04c'],
  sky: ['#c4ecff', '#4f9fe0'],
  leaf: ['#d5f7d5', '#4fb47a'],
  rose: ['#ffdbe2', '#e8788f'],
  lilac: ['#e6dcff', '#8d72e0'],
  sea: ['#c9f7f1', '#33a9ab'],
  sand: ['#f8ead0', '#cda56c'],
  dusk: ['#ffd9c2', '#d9725a'],
};

/** Hair, or what is worn on the head. `back` is behind the head, `front` over it. `f` is the hair's paint, `c` the cloth's. */
interface Crown {
  back?: (f: string, c: string) => string;
  front: (f: string, c: string, hair: Tone, cloth: Tone) => string;
}

const shine = (d: string): string => line(d, '#fff', 1.4, 0.28);

const CROWN = {
  /** Long hair over both shoulders, parted at the side. */
  long: {
    back: (f) =>
      `<path d="M29 46C25 26 36 16 50 16s25 10 21 30c1 14 4 27 8 38-9 3-16 1-20-4H41c-4 5-11 7-20 4 4-11 7-24 8-38z" fill="${f}"/>`,
    front: (f) =>
      `<path d="M32.6 47C30.5 30 39 19.5 50 19.5S69.5 30 67.4 47c-1.5-7.5-4.5-12-9.4-15-4 4-12 7-20.5 6.500C35 40.500 33.300 43.500 32.600 47z" fill="${f}"/>${shine('M39 25c4-3 9-4 14-3')}`,
  },
  /** Drawn back into a knot, with a middle parting. */
  bun: {
    back: (f) => `<circle cx="50" cy="15.500" r="8.500" fill="${f}"/>${shine('M45 12.500c2-2 5-3 8-2')}`,
    front: (f, _c, hair) =>
      `<path d="M32.800 46C31 30 39 20.500 50 20.500S69 30 67.200 46C65 37 58.500 31 50 28.500 41.500 31 35 37 32.800 46z" fill="${f}"/>${line('M50 20.800v7.500', hair.dark, 0.9)}${shine('M38 30c2-3 5-5 8-6')}`,
  },
  /** A plait over one shoulder, with flowers in it. */
  plait: {
    back: (f) => `<path d="M30 48C27 28 37 17 50 17s23 11 20 31c0 6-2 10-5 13H35c-3-3-5-7-5-13z" fill="${f}"/>`,
    front: (f, _c, hair) =>
      `<path d="M32.800 46C31 30 39 20 50 20S69 30 67.200 46C65 37 58.500 31 50 28.500 41.500 31 35 37 32.800 46z" fill="${f}"/>${line('M50 20.500v8', hair.dark, 0.9)}
<path d="M67 56c7 3 8 9 5 14 4 5 3 11-1 15 2 5 1 10-2 15h-8c-2-5-1-10 1-14-4-5-4-10-1-15-2-5 0-11 6-15z" fill="${f}"/>${line('M63 69q5 3 9 1M62 84q5 3 9 1', hair.light, 1.2, 0.6)}
${[0, 1, 2, 3, 4].map((i) => `<circle cx="${64.5 + i * 1.6}" cy="${50 + i * 2.6}" r="2.300" fill="#fffdf2"/>`).join('')}`,
  },
  /** Short to the jaw, with a fringe. */
  bob: {
    back: (f) =>
      `<path d="M29.500 46C26.500 27 37 16.500 50 16.500S73.500 27 70.500 46c.8 7 .8 13-1 18-4 2.500-9 2.500-12 0H42.500c-3 2.500-8 2.500-12 0-1.800-5-1.800-11-1-18z" fill="${f}"/>`,
    front: (f) =>
      `<path d="M32.600 45C30.500 29 39 19 50 19s19.500 10 17.400 26c-.8-3-1.600-5-2.900-6.500-9 2-20 2-29 0-1.300 1.500-2.100 3.500-2.900 6.500z" fill="${f}"/>${shine('M38 27c4-4 12-5.500 18-4')}`,
  },
  /** A loose cloud of curls. */
  curls: {
    back: (f) =>
      `<g fill="${f}">${[
        [50, 18, 12],
        [36, 22, 11],
        [64, 22, 11],
        [28, 34, 10],
        [72, 34, 10],
        [26, 47, 9],
        [74, 47, 9],
        [29, 59, 8],
        [71, 59, 8],
      ]
        .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`)
        .join('')}</g>`,
    front: (f) =>
      `<g fill="${f}">${[
        [38, 28, 6],
        [46, 25, 6.5],
        [55, 25, 6.5],
        [62.5, 28.5, 6],
        [34.5, 36, 4.5],
        [65.5, 36, 4.5],
      ]
        .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`)
        .join('')}</g>${shine('M40 17c4-4 11-6 17-4')}${shine('M30 30c1-4 3-6 5-8')}`,
  },
  /** Short at the sides, longer and combed up on top. */
  crop: {
    front: (f, _c, hair) =>
      `<path d="M33 45c-.8-6 0-10 2-13l2 10zM67 45c.8-6 0-10-2-13l-2 10z" fill="${hair.base}" opacity=".8"/><path d="M34 36.500C31.500 23 40 15 51 15c11 0 17.500 8 15 21.500C64 31 59 29.500 50 29.500S36 31 34 36.500z" fill="${f}"/>${shine('M40 21.500c5-3.500 13-4 19-1.500')}`,
  },
  /** Parted at the side and combed flat. */
  side: {
    front: (f) =>
      `<path d="M33 44C30.500 28 39 19 51 19c11 0 18 9 16 25-1.200-6-3-9.500-6-12-7 1.500-15 .5-21-3.500-3.500 3-5.800 8-7 15.500z" fill="${f}"/>${shine('M44 23c5-1.500 11-1 15 2')}`,
  },
  /** Not much left but at the sides. */
  thin: {
    front: (f) =>
      `<path d="M32.700 47c-1-7 0-13 3-17 1 4 .8 9-.5 13zM67.300 47c1-7 0-13-3-17-1 4-.8 9 .5 13z" fill="${f}"/>${line('M42 23.500q8-3 16 0M44 26.500q6-2 12 0', '#fff', 0.9, 0.25)}`,
  },
  /** A turban, wound. */
  turban: {
    front: (_f, c, _hair, cloth) =>
      `<path d="M30 41C25 19 38 7 50 7s25 12 20 34L50 26z" fill="${c}"/>${line('M31 36.500C36 27 43 23.500 50 26M69 36.500C64 27 57 23.500 50 26M33 25c6-6 12-6 17 1M67 25c-6-6-12-6-17 1M39.500 15c5-2.500 8-.5 10.500 11M60.500 15c-5-2.500-8-.5-10.500 11', cloth.dark, 1.2, 0.6)}${shine('M37 16c4-4 8-6 13-6')}`,
  },
  /** The end of a sari over silver or dark hair. */
  sari: {
    back: (_f, c) =>
      `<path d="M14 100C16 62 23 16 50 11.500 77 16 84 62 86 100z" fill="${c}"/>${line('M26.500 100C25.500 60 31 22.500 50 19c19 3.500 24.500 41 23.500 81', GOLD, 1.8)}`,
    front: (f, _c, hair) =>
      `<path d="M33 44.500C31.500 30 40 22 50 22s18.500 8 17 22.500C64 35.500 57.500 30 50 28.500 42.500 30 36 35.500 33 44.500z" fill="${f}"/>${line('M50 22.300v6', hair.dark, 0.9)}`,
  },
  /** A headscarf, close round the face. */
  scarf: {
    back: (_f, c) => `<path d="M25 62C21 32 33 13 50 13s29 19 25 49c2 9 5 16 10 22H15c5-6 8-13 10-22z" fill="${c}"/>`,
    front: (_f, c, _hair, cloth) =>
      `<path d="M50 14C35 14 27 28 29.500 50c.8 9 8 20 20.500 21.500C62.500 70 69.700 59 70.500 50 73 28 65 14 50 14zm0 13c9.500 0 16 8 15.800 20C65.500 58 58 66 50 66s-15.500-8-15.800-19C34 35 40.500 27 50 27z" fill="${c}"/><path d="M33 64c8 9 24 10 35 1 4 5 5 10 4 15-13 6-31 5-41-3-.5-5 0-9 2-13z" fill="${c}"/>${line('M35 68c9 8 23 8.500 32 2M34 74c10 7 25 7 36 2', cloth.dark, 1.1, 0.45)}${shine('M34 27c4-6 9-9 15-9')}`,
  },
  /** A cap with a peak, worn straight. */
  cap: {
    front: (f, c) =>
      `<path d="M33 46c-1-6-.5-11 1-14h32c1.500 3 2 8 1 14-1-4-2-6.500-3.500-8.500h-27C35 39.500 34 42 33 46z" fill="${f}"/><path d="M31 33C29.500 19 38 11.500 50 11.500S70.500 19 69 33c-6-2-12-3-19-3s-13 1-19 3z" fill="${c}"/><path d="M33 33.500c5-3.500 11-5 17-5s12 1.500 17 5c3 2 4 4 3 5-6-2.500-13-3.500-20-3.500s-14 1-20 3.500c-1-1 0-3 3-5z" fill="${c}"/><path d="M33 33.500c5-3.500 11-5 17-5s12 1.500 17 5c-5-1.500-11-2.200-17-2.200s-12 .7-17 2.200z" fill="#000" opacity=".28"/>${shine('M38 20c3-3 7-4.500 12-4.500')}`,
  },
  /** A topi, the boat-shaped cap. */
  topi: {
    front: (f, _c, hair) =>
      `<path d="M32.800 46c-1-6-.3-11 2-14.500h30.400c2.300 3.500 3 8.500 2 14.500-1-4.500-2.300-7.500-4-9.500H36.800c-1.700 2-3 5-4 9.500z" fill="${f}"/><path d="M30.500 33.500C33 22 40 15.500 52 13c9 4 15.500 11 17.500 20.500-12-3-27-3-39 0z" fill="#fffdf6"/>${line('M33 30.500C40 22 47 17 52 13M30.500 33.500c12-3 27-3 39 0', '#cfc6ae', 1.1)}${line('M36 41l1.500 4', hair.dark, 0.8, 0.5)}`,
  },
} satisfies Record<string, Crown>;

/** What is worn below: the drawing over the shoulders. */
const WORN = {
  kurta: (dark: string) =>
    `${line('M50 77v23', dark, 1.2, 0.6)}<path d="M41 73.500q9 8 18 0l2.500 3.500q-11.500 10 -23 0z" fill="#fff" opacity=".35"/><circle cx="50" cy="85" r="1.200" fill="${GOLD}"/><circle cx="50" cy="93" r="1.200" fill="${GOLD}"/>`,
  shirt: (dark: string) =>
    `<path d="M41 73l9 11 9-11-3-2q-6 5 -12 0z" fill="#00000030"/><path d="M41.500 71.500l-6 5 9.500 9 5-7zM58.500 71.500l6 5-9.500 9-5-7z" fill="#fff" opacity=".55"/>${line('M50 84v16', dark, 1.1, 0.6)}`,
  tee: (dark: string) => line('M40.500 74q9.500 9 19 0', dark, 2.4, 0.55),
  hood: (dark: string) =>
    `<path d="M37 76c-4 2-7 6-8 11 12 7 30 7 42 0-1-5-4-9-8-11-6 8-20 8-26 0z" fill="${dark}" opacity=".45"/>${line('M44 86v9M56 86v9', '#fff', 1.6, 0.8)}`,
  drape: () =>
    `<path d="M58 73.500c14 3 27 9 34 22v4.500H46z" fill="#fff" opacity=".22"/>${line('M58 74 45.500 100', GOLD, 2)}${line('M41.500 73q8.500 8.500 17 0', GOLD, 1.3)}<circle cx="50" cy="78.500" r="1.800" fill="${GOLD}"/>`,
} satisfies Record<string, (dark: string) => string>;

const BEARD = (f: string): string =>
  `<path d="M33.200 46c0 14 7 24 16.800 24S66.800 60 66.800 46c-1.800 5.500-4.300 8-7.300 8.500-3-3.500-16-3.500-19 0-3-.5-5.500-3-7.300-8.500z" fill="${f}"/>`;
const MOUSTACHE = (f: string): string =>
  `<path d="M50 54.500c-2.500-2.200-6.500-2-9.500 1.800 3 1.200 6.800 1 9.500-.6 2.700 1.600 6.500 1.800 9.500.6-3-3.800-7-4-9.500-1.800z" fill="${f}"/>`;
const BINDI = '<circle cx="50" cy="38" r="1.500" fill="#b81530"/>';
const RINGS = `<circle cx="32.600" cy="52.500" r="1.600" fill="${GOLD}"/><circle cx="67.400" cy="52.500" r="1.600" fill="${GOLD}"/>`;
const WRINKLES = (skin: Tone): string =>
  line('M41.500 53q-1.800 3.200 0 6M58.500 53q1.800 3.200 0 6M44 34q6-1.300 12 0', skin.dark, 0.9, 0.45);

interface Person {
  wall: keyof typeof WALL;
  skin: Tone;
  hair: Tone;
  cloth: Tone;
  crown: Crown;
  worn: keyof typeof WORN;
  mouth: Mouth;
  /** A woman's lashes, or eyes shut by a laugh. */
  eyes?: 'lashed' | 'laughing';
  brow?: number;
  /** Over the face and under the hair. */
  face?: (f: string, skin: Tone) => string;
  /** Over everything. */
  over?: string;
}

const PEOPLE: Record<FaceId, Person> = {
  // A student with long hair and a nose stud.
  p1: {
    wall: 'lilac',
    skin: SKIN.wheat,
    hair: HAIR.black,
    cloth: CLOTH.teal,
    crown: CROWN.long,
    worn: 'kurta',
    mouth: 'smile',
    eyes: 'lashed',
    face: () => '<circle cx="53" cy="54" r=".9" fill="#fff6c8"/>',
  },
  p2: { wall: 'sky', skin: SKIN.brown, hair: HAIR.black, cloth: CLOTH.red, crown: CROWN.crop, worn: 'shirt', mouth: 'smirk', brow: 2.2 },
  // A grandmother under the end of her sari.
  p3: {
    wall: 'dusk',
    skin: SKIN.fair,
    hair: HAIR.white,
    cloth: CLOTH.green,
    crown: CROWN.sari,
    worn: 'drape',
    mouth: 'soft',
    eyes: 'lashed',
    face: (_f, skin) => BINDI + WRINKLES(skin),
    over: RINGS,
  },
  // A grandfather in a topi.
  p4: {
    wall: 'sand',
    skin: SKIN.brown,
    hair: HAIR.white,
    cloth: CLOTH.white,
    crown: CROWN.topi,
    worn: 'kurta',
    mouth: 'soft',
    face: (f, skin) => MOUSTACHE(f) + WRINKLES(skin),
    over: spectacles(ADULT, '#2a2a32', 1.4, true),
  },
  p5: {
    wall: 'sun',
    skin: SKIN.deep,
    hair: HAIR.black,
    cloth: CLOTH.pink,
    crown: CROWN.plait,
    worn: 'drape',
    mouth: 'grin',
    eyes: 'lashed',
    face: () => BINDI,
    over: RINGS,
  },
  p6: {
    wall: 'sea',
    skin: SKIN.wheat,
    hair: HAIR.black,
    cloth: CLOTH.amber,
    crown: CROWN.turban,
    worn: 'shirt',
    mouth: 'smile',
    brow: 2.4,
    face: (f) => BEARD(f),
  },
  p7: {
    wall: 'leaf',
    skin: SKIN.fair,
    hair: HAIR.black,
    cloth: CLOTH.violet,
    crown: CROWN.scarf,
    worn: 'tee',
    mouth: 'smile',
    eyes: 'lashed',
  },
  p8: {
    wall: 'rose',
    skin: SKIN.brown,
    hair: HAIR.black,
    cloth: CLOTH.blue,
    crown: CROWN.side,
    worn: 'shirt',
    mouth: 'smile',
    face: (f) => MOUSTACHE(f),
  },
  p9: {
    wall: 'dusk',
    skin: SKIN.deep,
    hair: HAIR.brown,
    cloth: CLOTH.amber,
    crown: CROWN.curls,
    worn: 'tee',
    mouth: 'grin',
    eyes: 'laughing',
    over: RINGS,
  },
  p10: { wall: 'lilac', skin: SKIN.fair, hair: HAIR.black, cloth: CLOTH.night, crown: CROWN.cap, worn: 'hood', mouth: 'smirk' },
  p11: {
    wall: 'sky',
    skin: SKIN.fair,
    hair: HAIR.black,
    cloth: CLOTH.red,
    crown: CROWN.bob,
    worn: 'shirt',
    mouth: 'soft',
    eyes: 'lashed',
    over: spectacles(ADULT, '#7c2340', 1.4, true),
  },
  p12: {
    wall: 'leaf',
    skin: SKIN.deep,
    hair: HAIR.grey,
    cloth: CLOTH.green,
    crown: CROWN.thin,
    worn: 'shirt',
    mouth: 'grin',
    eyes: 'laughing',
    face: (f) => MOUSTACHE(f),
  },
  p13: {
    wall: 'sun',
    skin: SKIN.wheat,
    hair: HAIR.grey,
    cloth: CLOTH.violet,
    crown: CROWN.bun,
    worn: 'drape',
    mouth: 'smile',
    eyes: 'lashed',
    face: (_f, skin) => BINDI + WRINKLES(skin),
    over: spectacles(ADULT, GOLD, 1.2, true),
  },
  p14: {
    wall: 'sea',
    skin: SKIN.deep,
    hair: HAIR.black,
    cloth: CLOTH.white,
    crown: CROWN.crop,
    worn: 'kurta',
    mouth: 'smile',
    brow: 2.3,
    face: (f) => BEARD(f),
  },
  p15: {
    wall: 'rose',
    skin: SKIN.wheat,
    hair: HAIR.brown,
    cloth: CLOTH.teal,
    crown: CROWN.bun,
    worn: 'hood',
    mouth: 'smirk',
    eyes: 'lashed',
    over: RINGS,
  },
  p16: {
    wall: 'sand',
    skin: SKIN.wheat,
    hair: HAIR.white,
    cloth: CLOTH.red,
    crown: CROWN.turban,
    worn: 'kurta',
    mouth: 'soft',
    face: (f, skin) => BEARD(f) + WRINKLES(skin),
  },
};

function draw(id: string, p: Person): string {
  const k = ADULT;
  const [hair, cloth] = [`url(#${id}h)`, `url(#${id}c)`];
  const eyes = p.eyes === 'lashed' ? lashed : p.eyes === 'laughing' ? laughing : eye();
  return `${defs(id, { wall: WALL[p.wall], skin: p.skin, hair: p.hair, cloth: p.cloth })}
${p.crown.back?.(hair, cloth) ?? ''}${shoulders(cloth)}${WORN[p.worn](p.cloth.dark)}
${neck(p.skin)}${head(id, k, p.skin)}${p.face?.(hair, p.skin) ?? ''}
${both(k, brow(p.hair.base, p.brow ?? 1.8, p.eyes === 'laughing' ? -1 : 0.2))}${both(k, eyes)}${nose(k, p.skin)}${blush(k)}${mouth(k, p.mouth)}
${p.crown.front(hair, cloth, p.hair, p.cloth)}${p.over ?? ''}`;
}

/** One of the pictures a player can choose, as an element. */
export const personPicture = (id: FaceId): SVGSVGElement => framed((name) => draw(name, PEOPLE[id]));
