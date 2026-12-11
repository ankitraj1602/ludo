// The drawings on the squares of a Snakes & Ladders board, and which square
// gets which. They tell the game's old lesson without a word: a ladder stands
// on something good and leads to what it brings, a snake's head lies on a bad
// habit and its tail on what that costs. The drawings themselves are the SVG
// files in ./art; design/board-art-preview.html shows them all together.

import { lastSquare, type Track } from '../engine/snakes';

/** A ladder's two drawings, foot first; a snake's, head first. */
const UP = [
  ['study', 'graduate'],
  ['sapling', 'tree'],
  ['brush', 'smile'],
  ['piggy', 'bicycle'],
  ['gift', 'heart'],
  ['play', 'trophy'],
  ['apple', 'strong'],
] as const;
const DOWN = [
  ['sleep', 'latebus'],
  ['sweets', 'toothache'],
  ['phone', 'lowbattery'],
  ['litter', 'dirty'],
  ['fight', 'sad'],
  ['tap', 'dry'],
] as const;
/** For squares that send a pawn nowhere: there to be looked at. */
const PLAIN = ['sun', 'book', 'kite', 'butterfly', 'flower', 'house', 'rainbow', 'moon', 'balloon', 'clock'] as const;
/** One plain square in about this many has a drawing: enough to make the board lively, not so many that the stories are lost among them. */
const ONE_IN = 6.5;

export type ArtId = (typeof UP)[number][number] | (typeof DOWN)[number][number] | (typeof PLAIN)[number];

/** What a drawing shows, in a word or two, for the card a tap on its square brings up. */
export const ART_LABEL: Record<ArtId, string> = {
  study: 'Study',
  graduate: 'Pass with honours',
  sapling: 'Plant a tree',
  tree: 'Fruit for everyone',
  brush: 'Brush your teeth',
  smile: 'A bright smile',
  piggy: 'Save your coins',
  bicycle: 'A bicycle',
  gift: 'Share',
  heart: 'Loved by friends',
  play: 'Play outside',
  trophy: 'Win the cup',
  apple: 'Eat fruit',
  strong: 'Grow strong',
  sleep: 'Oversleep',
  latebus: 'Miss the bus',
  sweets: 'Too many sweets',
  toothache: 'Toothache',
  phone: 'Too much phone',
  lowbattery: 'No energy left',
  litter: 'Litter',
  dirty: 'A dirty street',
  fight: 'Fight',
  sad: 'A broken heart',
  tap: 'Waste water',
  dry: 'Nothing grows',
  sun: 'Sun',
  book: 'Book',
  kite: 'Kite',
  butterfly: 'Butterfly',
  flower: 'Flower',
  house: 'Home',
  rainbow: 'Rainbow',
  moon: 'Moon',
  balloon: 'Balloons',
  clock: 'Clock',
};

export const ART_IDS = Object.keys(ART_LABEL) as ArtId[];

// Each drawing is a file of its own beside the app, fetched when a board first needs it: none of them weighs on the start of the app.
const files = import.meta.glob<string>('./art/*.svg', { eager: true, query: '?no-inline', import: 'default' });

/** Where a drawing is to be had, for an <img> or a texture. */
export const artUrl = (id: ArtId): string => files[`./art/${id}.svg`] ?? '';

/** The drawing on each square of a board that has one. The same board always gets the same drawings. */
export function artOf(track: Track): Map<number, ArtId> {
  const out = new Map<number, ArtId>();
  track.ladders.forEach(([from, to], k) => {
    const [foot, top] = UP[k % UP.length];
    out.set(from, foot).set(to, top);
  });
  track.snakes.forEach(([from, to], k) => {
    const [head, tail] = DOWN[k % DOWN.length];
    out.set(from, head).set(to, tail);
  });
  // The rest are spread evenly over the squares that are left, leaving the first and the last square alone.
  const free: number[] = [];
  for (let n = 2; n < lastSquare(track); n++) if (!out.has(n)) free.push(n);
  const count = Math.min(PLAIN.length, Math.round(free.length / ONE_IN));
  for (let k = 0; k < count; k++) out.set(free[Math.floor(((k + 0.5) * free.length) / count)], PLAIN[k]);
  return out;
}

export interface Link {
  kind: 'ladder' | 'snake';
  from: number;
  to: number;
}

/** The ladder or snake that starts or ends on a square, if one does. */
export function linkOf(track: Track, square: number): Link | null {
  for (const [from, to] of track.ladders) if (from === square || to === square) return { kind: 'ladder', from, to };
  for (const [from, to] of track.snakes) if (from === square || to === square) return { kind: 'snake', from, to };
  return null;
}

const pictures = new Map<ArtId, Promise<HTMLImageElement | null>>();

/** A drawing, ready to be painted. Null if it could not be had: a board without one drawing is still a board. */
export function picture(id: ArtId): Promise<HTMLImageElement | null> {
  let wait = pictures.get(id);
  if (!wait) {
    wait = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => {
        // Not kept: the next board asks again, in case it was the network.
        pictures.delete(id);
        resolve(null);
      };
      img.src = artUrl(id);
    });
    pictures.set(id, wait);
  }
  return wait;
}
