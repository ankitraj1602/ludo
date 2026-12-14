// The app's words, in the language of whoever holds the phone.
//
// All of them are in one catalogue for each language (en.ts is the first, and
// the pattern for the rest; hi.ts is Hindi). Nothing else in the app contains
// a word a player reads. To add a language: write its catalogue, and name it
// in LANGUAGES below. The compiler then points at every word it is missing.
// The first screen and the settings offer every language named there.
//
// The screens read `m` at the moment they draw something and never keep what
// they read, so a change of language shows on the next screen.

import { store } from '../storage';
import { en } from './en';
import { hi } from './hi';

export type Messages = typeof en;

const LANGUAGES = { en, hi } satisfies Record<string, Messages>;

export type Language = keyof typeof LANGUAGES;
export const LANGUAGE_IDS = Object.keys(LANGUAGES) as Language[];
const FIRST: Language = 'en';
const KEY = 'language';

/** The words to use now. */
export let m: Messages = LANGUAGES[FIRST];
let current: Language = FIRST;

export const language = (): Language => current;
/** Whether the player has said which language they want. Until they have, the app speaks the phone's. */
export const languageChosen = (): boolean => choose([store.get(KEY)], LANGUAGE_IDS) !== null;
/** A language's own name for itself, for a list to choose from. */
export const languageName = (id: Language): string => LANGUAGES[id].language.name;

/**
 * The first of the languages somebody wants that is one of `known`. A phone
 * says what it wants as, for instance, `hi-IN`; that is met by `hi-IN` itself
 * or else by `hi`, and a wish for `hi` is met by any kind of it.
 */
export function choose<T extends string>(wanted: readonly string[], known: readonly T[]): T | null {
  const lower = known.map((id) => id.toLowerCase());
  for (const wish of wanted) {
    const tag = String(wish).toLowerCase();
    const exact = lower.indexOf(tag);
    if (exact >= 0) return known[exact];
    const base = tag.split('-')[0];
    const near = lower.findIndex((id) => id === base || id.split('-')[0] === base);
    if (near >= 0) return known[near];
  }
  return null;
}

/** Speak this language from now on. `remember` keeps it as the player's own choice, over what the phone is set to. */
export function setLanguage(id: Language, remember = true): void {
  current = id;
  m = LANGUAGES[id];
  if (remember) store.set(KEY, id);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = id;
    document.documentElement.dir = m.language.dir;
    document.title = m.title;
  }
}

/** Called once, before anything is shown: the player's own choice if they made one, else the phone's language, else English. */
export function startLanguage(
  wanted: readonly string[] = typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]),
): void {
  const saved = choose([store.get(KEY)], LANGUAGE_IDS);
  setLanguage(saved ?? choose(wanted, LANGUAGE_IDS) ?? FIRST, false);
}
