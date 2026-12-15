// The cast: the characters a player meets when playing against bots.
//
// This file is only who they are, and that without words: what is said of them
// is in the catalogue of words (i18n), their faces are in ui/art/faces.ts, and
// how each of them plays is in tuned.ts.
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
}

export const CAST: Record<BotId, Profile> = {
  dadi: {
    name: 'Dadi',
  },
  rocky: {
    name: 'Rocky',
  },
  mei: {
    name: 'Meera',
  },
  prof: {
    name: 'Prof',
  },
  jinx: {
    name: 'Jinx',
  },
  viktor: {
    name: 'Bikash',
  },
  captain: {
    name: 'Captain',
  },
  bruno: {
    name: 'Bunty',
  },
};

export const BOT_IDS = Object.keys(CAST) as BotId[];
