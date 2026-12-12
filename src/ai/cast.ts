// The cast: the characters a player meets when playing against bots.
//
// This file is only who they are, and that without words: their stories are in
// the catalogue of words (i18n) and their faces in ui/art/faces.ts. How each
// of them plays is in tuned.ts, and the two are kept in step by hand: if a
// character's play changes, check that its `traits` here and its `style` line
// in the catalogue still describe it.
//
// A `BotId` is a key, not a name. It is kept in the records on players' phones
// and goes between phone and server, so it stays as it is when the character
// it stands for is given another name: `viktor` is Bikash, `bruno` is Bunty
// and `mei` is Meera.

export type BotId = 'dadi' | 'rocky' | 'mei' | 'prof' | 'jinx' | 'viktor' | 'captain' | 'bruno';

export interface Profile {
  /**
   * Short name. This is the name the game server gives a computer player in a
   * game it runs; what a phone shows is the name in its own language (i18n),
   * with the rest of what there is to say about them.
   */
  name: string;
  age: number;
  /** A rough picture of their play for the profile card, each from 1 to 5. */
  traits: { attack: number; defence: number; speed: number; guile: number };
}

export const CAST: Record<BotId, Profile> = {
  dadi: {
    name: 'Dadi',
    age: 71,
    traits: { attack: 2, defence: 5, speed: 2, guile: 2 },
  },
  rocky: {
    name: 'Rocky',
    age: 24,
    traits: { attack: 5, defence: 1, speed: 3, guile: 2 },
  },
  mei: {
    name: 'Meera',
    age: 19,
    traits: { attack: 2, defence: 2, speed: 5, guile: 2 },
  },
  prof: {
    name: 'Prof',
    age: 58,
    traits: { attack: 3, defence: 4, speed: 3, guile: 3 },
  },
  jinx: {
    name: 'Jinx',
    age: 12,
    traits: { attack: 3, defence: 3, speed: 3, guile: 5 },
  },
  viktor: {
    name: 'Bikash',
    age: 64,
    traits: { attack: 3, defence: 4, speed: 2, guile: 3 },
  },
  captain: {
    name: 'Captain',
    age: 52,
    traits: { attack: 4, defence: 3, speed: 3, guile: 3 },
  },
  bruno: {
    name: 'Bunty',
    age: 33,
    traits: { attack: 4, defence: 1, speed: 4, guile: 3 },
  },
};

export const BOT_IDS = Object.keys(CAST) as BotId[];
