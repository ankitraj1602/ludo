// Every word the app shows, in English. This is the catalogue the other
// languages are measured against: a language is a file like this one that
// says the same things (see index.ts), and the compiler refuses one that
// leaves anything out.
//
// Rules for whoever writes here, or translates from here (hi.ts adds the ones
// that are Hindi's own):
//   - Short sentences, plain words. Many players read little, or read slowly.
//   - A picture goes with the word wherever there is one; the picture is part
//     of the text, so that a language can put it where it reads best.
//   - Anything with a number or a name in it is a function, never a sentence
//     glued together from pieces: other languages order their words otherwise,
//     and count otherwise.
//   - Numbers are digits.

import type { Level } from '../ai/bots';
import type { BotId } from '../ai/cast';
import type { ModeId, Rules } from '../engine/game';
import type { TrackId } from '../engine/snakes';
import type { ArtId } from '../view/art';

/** What a member of the cast is and says. Who plays how is not text: see ai/cast.ts. */
export interface CastText {
  /** Short name shown beside the board. */
  name: string;
  fullName: string;
  title: string;
  from: string;
  /** Who they are. */
  story: string;
  /** How they play, in a line. */
  style: string;
  quote: string;
  /** What they say after winning, and after losing. */
  win: string;
  lose: string;
}

const levels: Record<Level, string> = { easy: 'Easy', pro: 'Pro', legend: 'Legend' };
const modes: Record<ModeId, string> = { classic: 'Full game', rush: 'Quick game', surge: 'Power game' };
const tracks: Record<TrackId, string> = { climb: '100 squares', sprint: '36 squares' };

const art: Record<ArtId, string> = {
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

const cast: Record<BotId, CastText> = {
  dadi: {
    name: 'Dadi',
    fullName: 'Kamla “Dadi” Sharma',
    title: 'The Guardian',
    from: 'Jaipur, India',
    story:
      'Has played every evening since 1962 on a cloth board her mother stitched. She raised four children and eleven grandchildren, and has not let one of them win.',
    style: 'Keeps her tokens in pairs and on the stars, and waits for you to get impatient.',
    quote: 'The goti that hurries goes home crying.',
    win: 'Come back after you have eaten something, beta.',
    lose: 'Hm. Who taught you that? I did, probably.',
  },
  rocky: {
    name: 'Rocky',
    fullName: 'Rakesh “Rocky” Gill',
    title: 'The Hunter',
    from: 'Ludhiana, India',
    story:
      'A delivery rider who plays at red lights and between orders. He counts a good game by the tokens he sent home, not by whether he won.',
    style: 'Chases anything within reach and remembers who captured him.',
    quote: 'Why run when you can chase?',
    win: 'Too slow, my friend. Too slow.',
    lose: 'I know where your tokens live.',
  },
  mei: {
    name: 'Meera',
    fullName: 'Meera Krishnan',
    title: 'The Racer',
    from: 'Bengaluru, India',
    story:
      'A speedcubing finalist who times everything, including this game. She believes any match longer than eight minutes is a design flaw.',
    style: 'Sprints one token home at a time and accepts the risk.',
    quote: 'Safe squares are for people with time.',
    win: 'New personal best.',
    lose: 'Again. I was not warmed up.',
  },
  prof: {
    name: 'Prof',
    fullName: 'Professor S. Venkat Iyer',
    title: 'The Strategist',
    from: 'Chennai, India',
    story:
      'Teaches probability and has logged every roll he has made since 2009. The spreadsheet says the dice owe him nothing, and he has made his peace with that.',
    style: 'Weighs every outcome of the next roll and rarely shows what he is planning.',
    quote: 'There is no luck, only odds you did not check.',
    win: 'As expected, within one standard deviation.',
    lose: 'An outlier. I will add you to the spreadsheet.',
  },
  jinx: {
    name: 'Jinx',
    fullName: 'Jai “Jinx” D’Souza',
    title: 'The Trickster',
    from: 'Goa, India',
    story:
      'The youngest at the table. He does card tricks at every birthday party in his lane, and learned early that people watch the wrong hand. He changes plans often, and sometimes announces one he has no intention of following.',
    style: 'Switches between hunting, hiding and racing. His tells are not always true.',
    quote: 'Watch this hand. No, the other one.',
    win: 'And for my next trick…',
    lose: 'You were not supposed to see that.',
  },
  viktor: {
    name: 'Bikash',
    fullName: 'Bikash Mukherjee',
    title: 'The Avenger',
    from: 'Kolkata, India',
    story:
      'A retired chess coach and park-bench regular. He is polite and patient, and he keeps a small notebook with the name of everyone who has ever captured him.',
    style: 'Plays quietly until you capture him. After that you are the only player he sees.',
    quote: 'I forgive. The notebook does not.',
    win: 'A pleasure. Your name comes out of the notebook.',
    lose: 'Noted.',
  },
  captain: {
    name: 'Captain',
    fullName: 'Captain Leela Menon',
    title: 'The Leveller',
    from: 'Kochi, India',
    story: 'Thirty years on cargo ships, where the crew had one rule: whoever is winning buys dinner. Nobody was allowed to win for long.',
    style: 'Always turns on whoever is in front, however friendly they were a moment ago.',
    quote: 'The tallest mast catches the wind first.',
    win: 'Dinner is on me, then.',
    lose: 'You were ahead too long. My mistake.',
  },
  bruno: {
    name: 'Bunty',
    fullName: 'Balwinder “Bunty” Singh',
    title: 'The Gambler',
    from: 'Delhi, India',
    story:
      'Plays the dhol at every wedding in his part of the city. He brings every token out to dance and leaves them in the open. It works about one night in three, and those are the nights he talks about.',
    style: 'Floods the board and takes risks nobody else would.',
    quote: 'If it is not risky, it is not a party.',
    win: 'Did you hear that? That was the dhol.',
    lose: 'Worth it. Same again?',
  },
};

export const en = {
  /** The language's own name for itself, and the way it is written across the page. */
  language: { name: 'English', dir: 'ltr' as 'ltr' | 'rtl' },

  title: 'Ludo Baithak',
  /** The two halves of the name as the first screen draws it. */
  logo: ['Ludo', 'बैठक'] as [string, string],
  /** What somebody who has typed no name is called, and the people sharing a phone. */
  player: 'Player',
  playerNumber: (n: number) => `Player ${n}`,
  /** A name with a mark that it is the person holding the phone. */
  you: (name: string) => `${name} (you)`,

  back: 'Back',
  close: 'Close',
  play: 'Play',
  copied: 'Copied',
  myName: 'My name',
  yourName: 'Your name',

  nav: { play: 'Play', friends: 'Friends', me: 'Me' },

  home: {
    computer: 'Computer',
    computerNote: 'Play now',
    phone: 'On this phone',
    phoneNote: 'Pass the phone',
    online: 'Online',
    onlineNote: 'Meet other players',
    friends: 'Friends',
    friendsNote: 'Invite by number',
    goOn: 'Continue',
    again: 'Play again',
    /** A game in a few words: which game, and the way it is played. */
    kind: (game: string, way: string) => `${game} · ${way}`,
    ways: { computer: 'Computer', phone: 'On this phone', online: 'Online' },
  },

  games: { ludo: 'Ludo', snakes: 'Snakes & Ladders' },

  /** The page of friends: a room made or joined with a number, and the people played with before. */
  friends: {
    title: 'Friends',
    join: 'Join with a number',
    make: 'Make a room',
    makeNote: 'You get a number to send to your friends.',
    groups: 'Your groups',
  },

  /** Looking for a game with anyone. */
  find: {
    players: 'Players',
    go: 'Find players',
  },

  themes: {
    title: 'Themes',
    names: { jewel: 'Jewel', modern: 'Modern', royal: 'Royal' },
  },
  modes,
  tracks,
  levels,
  /** One line that tells a player what a set of Ludo rules asks of them. */
  rules: (r: Rules) =>
    [
      r.startOnBoard ? 'One token starts on the board.' : 'Roll a 6 to bring a token out.',
      r.tokensToWin === 1 ? 'Bring 1 token home to win.' : `Bring ${r.tokensToWin} tokens home to win.`,
      r.powerTiles ? 'Lucky squares give powers.' : '',
    ]
      .filter(Boolean)
      .join(' '),
  /** The same for a Snakes & Ladders board, given the number of its last square. */
  track: (last: number) => `Ladders take you up. Snakes take you down. Reach ${last} to win.`,
  teams: (aSide: number) => `Teams: ${aSide} against ${aSide}`,

  medals: {
    title: 'Medals',
    intro: 'Beat a computer player to win its medal.',
    plans: 'In a game they sometimes show their plan: 🎯 chasing you, 🛡️ staying safe, 💨 running home. Not all of them tell the truth.',
  },

  me: {
    picture: 'My picture',
    pictureNumber: (n: number) => `Picture ${n}`,
    title: 'Me',
    statistics: 'Statistics',
    settings: 'Settings',
    played: 'Played',
    won: 'Won',
    computer: 'Against the computer',
    people: 'Ludo against people',
    snakes: 'Snakes & Ladders against people',
    anyone: 'With anyone',
    withFriends: 'With friends',
    rivals: 'You and your friends',
    noRivals: 'Play in a room with a friend. Who won how often is kept here.',
    games: 'Games',
    wins: 'Wins',
    lost: 'Lost',
    share: 'Won',
    percent: (n: number) => `${n}%`,
    streak: 'Wins in a row',
    best: 'Best run',
    tables: { '2': '2 players', '3': '3 players', '4': '4 players', '5': '5 players', '6': '6 players', teams: 'Teams' } as Record<
      '2' | '3' | '4' | '5' | '6' | 'teams',
      string
    >,
    together: (games: number) => `×${games}`,
    score: (mine: number, theirs: number) => `${mine}–${theirs}`,
    medals: 'Medals',
    noGroups: 'Play in a room with friends. The scores of each group of friends are kept here.',
    language: 'Language',
    sound: 'Sound',
    on: 'On',
    off: 'Off',
    vibration: 'Vibration',
    fair: 'Fair play',
    fairText:
      'The dice are the same for everyone. Computer players never see a roll before it happens and never change one. After an online game, every phone can check all the rolls.',
  },

  data: {
    title: 'My data',
    move: 'Move to a new phone',
    moveText: 'Take your name, your records and your friends with you.',
    old: 'This is my old phone',
    fresh: 'This is my new phone',
    numberTitle: 'Your number',
    numberText: (minutes: number) =>
      `Type this number into the game on your new phone: Me, then My data. It works once, for ${minutes} minutes.`,
    enterTitle: 'Number from your old phone',
    enterText: 'On your old phone, open Me, then My data. Type the number it shows.',
    numberLabel: 'Number from your old phone',
    digits: (n: number) => `The number has ${n} digits`,
    take: 'Move here',
    replaceTitle: 'Replace what is on this phone?',
    replaceText: 'The name, records and friends on this phone are replaced by those from your old phone.',
    replace: 'Replace',
    keep: 'Keep',
    moved: 'Moved to this phone',
    wrong: 'That number is not right, or its time is up.',
    working: 'One moment…',
    delete: 'Delete my data',
    deleteTitle: 'Delete everything?',
    deleteText:
      'Your name, records, medals and groups of friends are deleted from this phone and from the game server. This cannot be undone.',
    deleteNow: 'Delete',
    deleted: 'Your data is deleted',
    privacy: 'Privacy',
  },

  setup: {
    players: 'Players',
    people: 'People',
    computers: 'Computer players',
    names: 'Names',
    nameOf: (n: number) => `Name of player ${n}`,
    against: 'You play against',
    also: 'Also playing',
    about: (name: string) => `About ${name}`,
    others: 'Others',
    othersHint: 'Play against others',
    level: 'Level',
    game: 'Game',
  },

  profile: {
    how: 'How they play',
    traits: { attack: 'Attack', defence: 'Defence', speed: 'Speed', guile: 'Guile' },
    outOf5: (n: number) => `${n} out of 5`,
    record: 'Your record',
    tally: (won: number, name: string, lost: number, played: number) => `you won ${won}, ${name} won ${lost}, of ${played}`,
    unplayed: 'not played yet',
  },

  game: {
    linkWaits: 'Finish or leave this game, then tap the invitation again',
    someoneGoes: 'Someone has to go',
    whoGoes: 'Who is going?',
    howGoes: (name: string) => `${name} is going`,
    takeOut: 'Take them out',
    takeOutNote: 'Their pieces come off the board. The others play on.',
    computerPlays: 'Computer plays for them',
    awayHost: (name: string) => `${name} is away. Tap their picture to take them out.`,
    removeTitle: (name: string) => `Take ${name} out of the game?`,
    removeText:
      'A computer player is playing for them. Taken out, their pieces come off the board and they cannot come back into this game.',
    remove: 'Take out',
    versus: (name: string, mine: number, theirs: number) => `You and ${name}: ${mine}–${theirs}`,
    leaveTitle: 'Leave this game?',
    leaveStrangers: 'The others play on without you.',
    leaveFriends: 'A computer player plays for you until you are back.',
    leaveKept: 'The game waits for you. You can continue it later.',
    waitingTitle: 'A game is waiting',
    goOn: 'Continue it',
    fresh: 'New game',
    freshNote: 'A new game takes the place of the one that is waiting.',
    stay: 'Stay',
    leave: 'Leave',
    done: 'Done',
    again: 'Play again',
    ourRoom: 'Our room',
    rematch: 'Rematch',
    dice: 'Dice report',
    rolls: 'rolls',
    sixes: 'sixes',
    average: 'avg',
    ourScores: 'Our scores',
    verifying: 'Verifying dice…',
    unverified: 'The dice could not be verified against the seed locked before the game.',
    verifiedSince: (rolls: number) => `Dice verified: the ${rolls} rolls since this phone connected again match the locked seed.`,
    verifiedAll: (rolls: number) => `Dice verified: all ${rolls} rolls match the seed locked before the first roll.`,
  },

  /** What is shown of another person at the table: how many games, in the words of `me`. */
  person: {
    record: 'Online games',
    failed: 'The record did not load. Try again.',
  },

  /** What a player says yes to before their first game with people on other phones, and again every few months. */
  together: {
    title: 'Playing with others',
    age: 'You are 13 or older',
    kind: 'Be kind: no insults, no hate, nothing sexual, in your name or your voice',
    private: 'Never tell strangers your phone number, address or anything about money',
    tap: "Tap a player's picture to block or report them",
    rules: 'The rules',
    privacy: 'Privacy policy',
    agree: 'I agree',
  },

  voice: {
    title: 'Voice notes',
    hold: 'Hold the button and talk',
    cancelled: 'Not sent',
    denied: "The microphone is not allowed. Allow it for this app in the phone's settings.",
    failed: 'The microphone did not start',
    offUntil: (day: string) => `Voice notes are off for you until ${day}`,
    what: (seconds: number) => `Hold the button and talk, for up to ${seconds} seconds. The others at the table hear you.`,
    rule: 'Be kind. A player who is reported by several people loses voice notes for some days.',
    rules: 'The rules',
    allow: 'Allow',
    notNow: 'Not now',
    fromStranger: (name: string) => `${name} sent a voice note`,
    listen: 'Listen',
    notStrangers: 'Not from strangers',
    changeLater: 'You can change this under Me, in Settings.',
    again: 'Play it again',
    toAll: 'To everyone',
    toTeam: 'To my team',
    soundOn: 'Sound on',
    soundOnly: 'No voice notes in this game',
    soundOff: 'Sound off',
    mute: 'Block',
    unmute: 'Unblock',
    muteNote: 'No voice notes or reactions from them, in this game or any later one.',
    report: 'Report',
    reportNote: 'For a name or a voice note that should not be here. They are not told who reported them.',
    reported: 'Report sent',
    hearing: { everyone: 'Everyone', friends: 'Friends only', nobody: 'Nobody' },
    mutedTitle: 'Blocked players',
  },

  hud: {
    chance: 'Estimated chance of winning',
    speed: 'Animation speed',
    sound: 'Sound',
    leave: 'Leave',
    reactions: 'Reactions',
    teamA: 'Team A',
    teamB: 'Team B',
    online: 'Online',
    you: 'You',
    onThisPhone: 'On this phone',
    left: 'Left the game',
    leftStamp: 'LEFT',
    connecting: 'Connecting…',
    covering: 'Computer is playing',
    youWin: 'You win!',
    teamWins: 'Your team wins!',
    wins: (names: string[]) => `${names.join(' & ')} ${names.length > 1 ? 'win!' : 'wins!'}`,
    home: (tokens: number) => `${tokens} home`,
    leftGame: (name: string) => `${name} left the game`,
    threeSixes: (name: string) => `Three sixes! ${name} loses the turn`,
    noSix: 'No six — roll again',
    noMove: 'No move available',
    captured: (by: string, whom: string) => `${by} captured ${whom}!`,
    shield: 'Shield up!',
    dash: (steps: number) => `Dash! +${steps}`,
    bonus: 'Bonus roll!',
    roll: 'Roll',
    yourPlace: (place: number) => `Your place: ${place}`,
    yourTurn: 'Your turn',
    pickToken: 'Pick a token',
    /** Help for a player's first turns. */
    tips: {
      roll: 'Tap here to roll the die',
      six: 'A six brings a token out',
      pick: 'Tap a token on the board to move it',
      climb: 'Up the ladders, down the snakes',
    },
  },

  online: {
    off: 'Playing online is not switched on in this version of the app.',
    joinText: 'Type the number your friend sent you.',
    join: 'Join',
    roomNumber: 'Room number',
    digits: (n: number) => `The room number has ${n} digits`,

    joining: (code: string) => `Joining ${code}…`,
    making: 'Making your room…',
    opening: 'Opening your room…',
    again: 'Connecting again…',
    goingBack: 'Going back to your game…',
    gameOver: 'That game is over',

    seekTitle: 'Finding players',
    looking: 'Looking for players…',
    emptySeats: 'Computer players take the seats that stay empty.',

    wentOn: 'The game went on without you',
    wentOnText: 'You were away for too long.',
    lost: 'Connection lost',
    lostText: 'This phone could not reach the game. Check your internet.',
    menu: 'Menu',

    problem: 'Something went wrong',
    toMenu: 'Back to menu',
    problems: {
      reach: 'Could not reach the game. Check your internet and try again.',
      noGame: 'Could not find a game. Please try again.',
      groupBusy: 'Your friends are in a game. Try again when it is over.',
      roomFull: 'That room is full, or its game has already started.',
      noGroup: 'This group could not be found. Try again in a moment.',
      noRoom: 'There is no room with that number.',
      old: 'Please update the app to play online.',
      moved: 'This game is now open on another screen.',
      busy: 'Too many tries. Please wait a minute and try again.',
    },
  },

  room: {
    ours: 'Our room',
    mine: 'My room',
    numbered: (code: string) => `Room ${code}`,
    ourRoom: 'Our room',
    friendsCome: 'Your friends come in from their own phones: Friends, then this group. Call them:',
    everyoneHere: 'Everyone is here.',
    /** What is sent to friends, with the name of the game in it. */
    callFriends: (title: string) => `Come and play ${title}. I am in our room.`,
    invite: (title: string, code: string) => `Play ${title} with me. Room number: ${code}`,
    inRoom: 'In the room',
    starts: 'Starts the game',
    empty: (bot: string) => `Empty: ${bot} will play`,
    botLevel: 'Level of the computer players',
    players: 'Players',
    game: 'Game',
    groupIsBigger: 'The group has more players than that',
    tooManyHere: 'Too many players are already in the room',
    /** What the others see of the choice made for them: the game, whether in teams, and for how many. */
    chosen: (game: string, teams: boolean, players: number) => `${game}${teams ? ' · Teams' : ''} · ${players} players`,
    waitForFriend: 'Wait for a friend to come in',
    waitingFor: (name: string) => `Waiting for ${name} to start…`,
    yourFriend: 'your friend',
  },

  share: { share: 'Share…', whatsapp: 'WhatsApp', telegram: 'Telegram', copyLink: 'Copy link', copyCode: 'Copy code' },

  groups: {
    you: 'You',
    noGames: 'No games yet',
    scores: 'Scores',
    won: 'games won',
    played: 'games played',
    show: 'Show the scores to friends',
    /** The first line of the scores as they are sent to friends. */
    shared: (title: string, games: number) => `🏆 ${title}: our scores after ${games} ${games === 1 ? 'game' : 'games'}`,
    forget: 'Forget this group',
    forgetTitle: 'Forget this group?',
    forgetText: 'Its scores are removed from this phone.',
    keep: 'Keep',
    forgetNow: 'Forget',
  },

  art,
  cast,
};
