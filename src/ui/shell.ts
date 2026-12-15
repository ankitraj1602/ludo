// What a screen may ask of the app around it.
//
// Each screen is a function that draws itself into one of the app's three
// containers and wires its buttons to the destinations and actions below. No
// screen knows another screen, or how the app does what is asked: that is
// what keeps them small, and lets them be redrawn without touching the rest.

import type { BotId } from '../ai/cast';
import type { PlayId } from '../engine/play';
import type { Group } from '../groups';
import type { FormatId } from '../matchmaking/protocol';
import type { SeatInfo } from '../session';
import type { ClientMsg, Family } from '../table/protocol';
import type { Child } from './dom';

/** The three places on the navigation bar. */
export type Tab = 'play' | 'friends' | 'me';

export interface Shell {
  // ----------------------------------------------------------- containers

  /** A top-level destination: its content above the navigation bar. */
  page(tab: Tab, ...kids: Child[]): void;
  /** A screen below a destination: a back arrow and title, scrolling content, and its main action pinned at the bottom. */
  sheet(title: string, back: () => void, kids: Child[], action?: Child): void;
  /** A dialog: a card over whatever is behind it. */
  dialog(...kids: Child[]): void;
  /** Take the dialog away again, leaving what was behind it. */
  dismiss(): void;
  /** A word that shows for a moment and goes by itself. */
  flash(text: string): void;

  // --------------------------------------------------------- destinations

  home(): void;
  /** Playing with friends: join a room, make one, or open a group's. `room` is the number of a room the player was invited to. */
  friends(room?: string): void;
  me(): void;
  /** One of the two games, and the ways to play it. */
  game(family: Family): void;
  /** A new game on this phone: against the computer, or with people sharing the phone. */
  setup(kind: 'computer' | 'phone', family: Family): void;
  /** A game with anyone: how many are to play. */
  find(family: Family): void;
  // Below Me.
  statistics(): void;
  medals(): void;
  themes(): void;
  face(): void;
  settings(): void;
  account(): void;
  /** One member of the cast. As a dialog it lies over a game without ending it. */
  profile(id: BotId, back: () => void, dialog?: boolean): void;
  groupScores(group: Group, back: () => void): void;
  /** Moving to another phone, and deleting everything. */
  moveOut(): void;
  moveIn(): void;
  deleteData(): void;

  // --------------------------------------------------------------- actions

  startLocal(mode: PlayId, teams: boolean, seats: SeatInfo[]): void;
  /** Go on with the game on this phone that was not finished. */
  continueGame(): void;
  /** Start the kind of game that was played last. */
  playAgain(): void;
  anyone(format: FormatId): void;
  makeRoom(): void;
  joinRoom(code: string): void;
  openGroup(group: Group): void;
  /** Say something to the table this phone is at. */
  tell(msg: ClientMsg): void;
  /** Everything on this phone has been replaced or removed: begin again as whoever is here now. */
  restart(word: string): void;

  /** The name the player has typed for themselves, or nothing. */
  readonly name: string;
}
