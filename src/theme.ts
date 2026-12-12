// The three looks of the game. A look changes colours and materials and
// nothing else: every screen is laid out the same way in all of them, and the
// colours and marks that tell the players apart never change.
//
// The colours of the screens are in ui/styles.css, one block of values for
// each look, chosen by the `data-theme` attribute this module sets. What the
// 3D table needs to know is here, because it is drawn by code.

import { store } from './storage';

export const THEME_IDS = ['jewel', 'modern', 'royal'] as const;
export type ThemeId = (typeof THEME_IDS)[number];
export const FIRST_THEME: ThemeId = 'jewel';

/** How the table and what stands on it are made in one look. */
export interface TableLook {
  /** The colour behind the status bar and of the app's window before anything is drawn. */
  window: string;
  /** The body of the board, and how it takes the light. */
  base: string;
  baseRough: number;
  baseMetal: number;
  /** The sunk floor the squares lie on. */
  floor: string;
  /** The line of inlay between the two. */
  trim: string;
  /** How strongly the inlay shines by itself: a metal inlay does not, a lit one does. */
  trimGlow: number;
  /** A square nobody owns. */
  square: string;
  /** The light from above, and what comes back up from the table. */
  sky: number;
  ground: number;
  /** The gloss on the pieces: 0 is matt, 1 is lacquer. */
  gloss: number;
}

export const TABLES: Record<ThemeId, TableLook> = {
  // Dark lacquer with a line of brass, pieces like polished stones.
  jewel: {
    window: '#0e1513',
    base: '#143a31',
    baseRough: 0.28,
    baseMetal: 0.25,
    floor: '#0a1d19',
    trim: '#d9a441',
    trimGlow: 0,
    square: '#f7f1e3',
    sky: 0xfff6e6,
    ground: 0x16332c,
    gloss: 1,
  },
  // Deep blue acrylic with a lit edge.
  modern: {
    window: '#100f26',
    base: '#1b1e52',
    baseRough: 0.2,
    baseMetal: 0.35,
    floor: '#0c0e2c',
    trim: '#6ff5d6',
    trimGlow: 0.9,
    square: '#f3f5ff',
    sky: 0xffffff,
    ground: 0x2a2550,
    gloss: 1,
  },
  // White marble, lapis and gold, in daylight.
  royal: {
    window: '#fbf5e6',
    base: '#f4ecdb',
    baseRough: 0.35,
    baseMetal: 0.05,
    floor: '#1f3f8f',
    trim: '#c9962e',
    trimGlow: 0,
    square: '#fffaf0',
    sky: 0xffffff,
    ground: 0xcbb98f,
    gloss: 0.75,
  },
};

export const isTheme = (value: unknown): value is ThemeId => THEME_IDS.includes(value as ThemeId);

type Listener = (id: ThemeId) => void;
const listeners = new Set<Listener>();

/** The look chosen on this phone. */
export function theme(): ThemeId {
  const saved = store.get('theme');
  return isTheme(saved) ? saved : FIRST_THEME;
}

export const table = (): TableLook => TABLES[theme()];

/** Put the chosen look on the page. Safe to call where there is no page. */
function show(id: ThemeId): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', TABLES[id].window);
}

/** Choose a look. It is kept on this phone, and everything that is drawn by code is told. */
export function setTheme(id: ThemeId): void {
  if (id === theme()) return;
  store.set('theme', id);
  show(id);
  for (const listener of listeners) listener(id);
}

/** Be told when the look changes. */
export function onTheme(listener: Listener): void {
  listeners.add(listener);
}

/** Before the first screen: show the look that was chosen last. */
export function startTheme(): void {
  show(theme());
}
