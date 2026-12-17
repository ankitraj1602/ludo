// The two large pictures, Ludo and Snakes & Ladders, in each of the three
// looks. They were made with a picture generator, as was the lettering of the
// logo as far as we know: everything else is drawn in this repository. That has to be
// said in the Play Console wherever one of them, or a screenshot that shows
// one, is put in the store (see the README, "Looks and pictures").

import type { Family } from '../../table/protocol';
import { type ThemeId, theme } from '../../theme';
import { h } from '../dom';
import { LOGO_SRC } from './logo';
import jewelLudo from './pictures/jewel-ludo.webp';
import jewelSnakes from './pictures/jewel-snakes.webp';
import modernLudo from './pictures/modern-ludo.webp';
import modernSnakes from './pictures/modern-snakes.webp';
import royalLudo from './pictures/royal-ludo.webp';
import royalSnakes from './pictures/royal-snakes.webp';

const PICTURES: Record<ThemeId, Record<Family, string>> = {
  jewel: { ludo: jewelLudo, snakes: jewelSnakes },
  modern: { ludo: modernLudo, snakes: modernSnakes },
  royal: { ludo: royalLudo, snakes: royalSnakes },
};

/** The longest the first screen waits for its pictures. A browser may put off decoding for as long as it likes, as it does for a tab nobody is looking at. */
const PATIENCE_MS = 1200;

/** Kept, so that the browser keeps them too. */
const ready: HTMLImageElement[] = [];

/**
 * Have the pictures of a look ready, so that a page that shows one shows it
 * from its first frame. Never fails and never takes long: a picture that will
 * not load is a page without a picture.
 */
export async function readyPictures(look: ThemeId = theme()): Promise<void> {
  const decoded = [LOGO_SRC, ...Object.values(PICTURES[look])].map((src) => {
    const image = new Image();
    image.src = src;
    ready.push(image);
    return image.decode().catch(() => {});
  });
  await Promise.race([Promise.all(decoded), new Promise((resolve) => setTimeout(resolve, PATIENCE_MS))]);
}

/** The picture of a game. The name of the game always stands beside it, so it says nothing to a screen reader. */
export const picture = (family: Family, look: ThemeId = theme()): HTMLElement =>
  h('img', { class: `art ${look}`, src: PICTURES[look][family], alt: '', draggable: 'false', decoding: 'sync' });
