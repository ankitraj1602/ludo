// The cast: the characters a player meets when playing against bots.
//
// This file is only who they are. How each of them plays is in tuned.ts, and
// the two are kept in step by hand: if a character's play changes, check that
// its `style` line and its `traits` here still describe it.

export type BotId = 'dadi' | 'rocky' | 'mei' | 'prof' | 'jinx' | 'viktor' | 'captain' | 'bruno';

export interface Profile {
  /** Short name shown beside the board. */
  name: string;
  fullName: string;
  title: string;
  avatar: string;
  age: number;
  from: string;
  /** Who they are. */
  story: string;
  /** How they play, in a line. */
  style: string;
  quote: string;
  /** What they say after winning, and after losing. */
  win: string;
  lose: string;
  /** A rough picture of their play for the profile card, each from 1 to 5. */
  traits: { attack: number; defence: number; speed: number; guile: number };
}

export const CAST: Record<BotId, Profile> = {
  dadi: {
    name: 'Dadi',
    fullName: 'Kamla “Dadi” Sharma',
    title: 'The Guardian',
    avatar: '☕',
    age: 71,
    from: 'Jaipur, India',
    story:
      'Has played every evening since 1962 on a cloth board her mother stitched. She raised four children and eleven grandchildren, and has not let one of them win.',
    style: 'Keeps her tokens in pairs and on the stars, and waits for you to get impatient.',
    quote: 'The goti that hurries goes home crying.',
    win: 'Come back after you have eaten something, beta.',
    lose: 'Hm. Who taught you that? I did, probably.',
    traits: { attack: 2, defence: 5, speed: 2, guile: 2 },
  },
  rocky: {
    name: 'Rocky',
    fullName: 'Rakesh “Rocky” Gill',
    title: 'The Hunter',
    avatar: '🏍️',
    age: 24,
    from: 'Ludhiana, India',
    story:
      'A delivery rider who plays at red lights and between orders. He counts a good game by the tokens he sent home, not by whether he won.',
    style: 'Chases anything within reach and remembers who captured him.',
    quote: 'Why run when you can chase?',
    win: 'Too slow, my friend. Too slow.',
    lose: 'I know where your tokens live.',
    traits: { attack: 5, defence: 1, speed: 3, guile: 2 },
  },
  mei: {
    name: 'Mei',
    fullName: 'Mei Lin Tan',
    title: 'The Racer',
    avatar: '⚡',
    age: 19,
    from: 'Singapore',
    story:
      'A speedcubing finalist who times everything, including this game. She believes any match longer than eight minutes is a design flaw.',
    style: 'Sprints one token home at a time and accepts the risk.',
    quote: 'Safe squares are for people with time.',
    win: 'New personal best.',
    lose: 'Again. I was not warmed up.',
    traits: { attack: 2, defence: 2, speed: 5, guile: 2 },
  },
  prof: {
    name: 'Prof',
    fullName: 'Professor Ade Okoye',
    title: 'The Strategist',
    avatar: '🎓',
    age: 58,
    from: 'Ibadan, Nigeria',
    story:
      'Teaches probability and has logged every roll he has made since 2009. The spreadsheet says the dice owe him nothing, and he has made his peace with that.',
    style: 'Weighs every outcome of the next roll and rarely shows what he is planning.',
    quote: 'There is no luck, only odds you did not check.',
    win: 'As expected, within one standard deviation.',
    lose: 'An outlier. I will add you to the spreadsheet.',
    traits: { attack: 3, defence: 4, speed: 3, guile: 3 },
  },
  jinx: {
    name: 'Jinx',
    fullName: 'Jai “Jinx” D’Souza',
    title: 'The Trickster',
    avatar: '🎩',
    age: 17,
    from: 'Goa, India',
    story:
      'A street magician who learned early that people watch the wrong hand. He changes plans often, and sometimes announces one he has no intention of following.',
    style: 'Switches between hunting, hiding and racing. His tells are not always true.',
    quote: 'Watch this hand. No, the other one.',
    win: 'And for my next trick…',
    lose: 'You were not supposed to see that.',
    traits: { attack: 3, defence: 3, speed: 3, guile: 5 },
  },
  viktor: {
    name: 'Viktor',
    fullName: 'Viktor Maisuradze',
    title: 'The Avenger',
    avatar: '♟️',
    age: 64,
    from: 'Tbilisi, Georgia',
    story:
      'A retired chess coach and park-bench regular. He is polite and patient, and he keeps a small notebook with the name of everyone who has ever captured him.',
    style: 'Plays quietly until you capture him. After that you are the only player he sees.',
    quote: 'I forgive. The notebook does not.',
    win: 'A pleasure. Your name comes out of the notebook.',
    lose: 'Noted.',
    traits: { attack: 3, defence: 4, speed: 2, guile: 3 },
  },
  captain: {
    name: 'Captain',
    fullName: 'Captain Elena Duarte',
    title: 'The Leveller',
    avatar: '⚓',
    age: 52,
    from: 'Lisbon, Portugal',
    story: 'Thirty years on cargo ships, where the crew had one rule: whoever is winning buys dinner. Nobody was allowed to win for long.',
    style: 'Always turns on whoever is in front, however friendly they were a moment ago.',
    quote: 'The tallest mast catches the wind first.',
    win: 'Dinner is on me, then.',
    lose: 'You were ahead too long. My mistake.',
    traits: { attack: 4, defence: 3, speed: 3, guile: 3 },
  },
  bruno: {
    name: 'Bruno',
    fullName: 'Bruno Carvalho',
    title: 'The Gambler',
    avatar: '🥁',
    age: 33,
    from: 'Salvador, Brazil',
    story:
      'A carnival drummer who brings every token out to dance and leaves them in the open. It works about one night in three, and those are the nights he talks about.',
    style: 'Floods the board and takes risks nobody else would.',
    quote: 'If it is not risky, it is not a party.',
    win: 'Did you hear that? That was the drums.',
    lose: 'Worth it. Same again?',
    traits: { attack: 4, defence: 1, speed: 4, guile: 3 },
  },
};

export const BOT_IDS = Object.keys(CAST) as BotId[];
