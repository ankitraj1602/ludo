# Design brief: Ludo and Snakes & Ladders

For the designers. Version 3, 12 December 2026.

This says what every page is for, what is on it, and what is deliberately left off. Layout, artwork and visual style are yours. Where this brief says "not here", please do not add it back: the app's main problem today is too many choices on one screen.

## The name

The game is called **Ludo Baithak**. A baithak is a get-together in the sitting room: friends and family around one board. The look may draw on that warmth.

- **Logo:** the word "Ludo" in English letters and the word **बैठक** in Hindi (Devanagari) letters, as one mark. The two words should look made for each other, not like two fonts side by side. Devanagari letters hang from one line: never space them apart.
- **App icon:** must work at small sizes without the words.
- **Store title:** "Ludo Baithak: Snakes & Ladders".

## 1. Who plays, and the rules that follow

Android phones first, many of them small and cheap. Most players are in India. Many are new to smartphones, read little, or read Hindi rather than English. Families play together. The game is declared for ages 13 and over, and anyone can download it.

1. **One main action per page.** One large button, low on the screen, within reach of a thumb. Everything else is visibly secondary.
2. **Every choice is a picture with a word or two.** Never words alone. Anything that can be a number is a digit.
3. **Nothing has to be typed to play.** Names are optional. Room numbers are entered on the page's own large number pad, not the phone's keyboard.
4. **Every page already has a working answer chosen.** A player who only ever presses the big button still gets a good game.
5. **At most four choices visible at once.** More than that goes behind one "More" tap or onto its own page.
6. **A guest can do everything.** There are no locked features. Signing in only keeps a player's records safe. Never draw a lock, a "sign in to continue", or a different profile for guests.
7. **No ads, sign-in prompts or statistics before or during a game.** They belong after it.
8. **Portrait only.** Design at 360 × 640 and check at 412 × 915. Touch targets at least 48 × 48.
9. **Two languages at launch: English and Hindi.** Hindi runs 30–40% longer. No text baked into images.
10. **Colour is never the only signal.** Each player colour also has its own mark (shape or pattern) on tokens and panels.
11. **The app icon, store pictures and first screens must not look made for small children.** No child characters or toy-like styling there. Google rejects apps that are declared for 13 and over but are presented as children's apps.

Art direction already approved by the owner: shaded, glossy, premium-looking drawings. Flat clip art was rejected. Show a sample before producing a full set.

## 2. Structure

Three places on a bottom bar: **Play**, **Friends**, **Me**.

The player first chooses the game, then how to play it.

| # | Page | Reached from | Main action |
|---|---|---|---|
| 1 | Play (home) | Bottom bar | Choose a game |
| 2 | Game page (one layout, used for each game) | Play | Choose how to play |
| 3 | Game setup | Game page, Room | Play |
| 4 | Online | Game page | Find players |
| 5 | Friends | Bottom bar | Join with a number |
| 6 | Join a room | Friends, Game page, an invitation | Join |
| 7 | Room | Game page, Friends, Join, Group, an invitation | Play (host) |
| 8 | Group | Friends | Open our room |
| 9 | Ludo board | Any start | Roll |
| 10 | Snakes & Ladders board | Any start | Roll |
| 11 | Result | End of a game | Play again, or Back to room |
| 12 | Me | Bottom bar | none (a hub) |
| 13 | Statistics | Me | none |
| 14 | Medals | Me | none |
| 15 | Computer player | Medals, Setup, Board | Play against them |
| 16 | Settings | Me | none |
| 17 | Account & data | Me | Keep my wins safe |

Paths the design must keep short:

- A new player: Play → Ludo → Computer → Play. Every page on the way has its answer already chosen.
- A returning player: Play → **Play again** (one tap repeats the last kind of game).
- Friends far away: Play → a game → Friends → Make a room → share.
- Friends on one phone: Play → a game → On this phone → Play.
- An invitation link opens the app directly in that room.

## 3. The four ways to play

Both games offer the same four ways. This table is the rule book for what each way is and what happens when somebody goes.

| Way | Who plays | If somebody leaves |
|---|---|---|
| **Computer** | One person, and 1 to 5 computer players. In Ludo with 4 or 6 players the person may play in a team, with computer partners against a computer team. | The game is kept on the phone and can be continued later. |
| **On this phone** | 2 to 6 people passing one phone. No computer players unless added under "More". | From the pause menu, "Someone has to go": choose who, then choose between **Take them out** (their pieces come off the board and the others play on) and **Computer plays for them**. The whole game can also be kept and continued later. |
| **Friends** (a room) | 2 to 6 people on their own phones, invited by link or number. Empty seats are played by the computer. | A computer player holds the seat at once, so the game never stops, and the friend can come back into it. While they are away the host can **Remove** them: their pieces come off the board, the others play on, and they cannot come back into this game. Only a player who is away can be removed, never one who is present. |
| **Online** (strangers) | Ludo: 2 or 4 players, Quick game. Snakes & Ladders: up to 4 players, 36 squares. | The seat is given up for good: their pieces come off the board and it counts as a loss. Nobody replaces them. Missing two turns in a row, or being disconnected for 15 seconds, counts as leaving. The last one left wins. |

## 4. The pages

### 1. Play (home)

For: choosing the game.

- Two large game cards: **Ludo** and **Snakes & Ladders**. Tapping one opens its Game page.
- Above them, one card at most:
  - **Continue**, if a game on this phone was interrupted; or else
  - **Play again**, once the player has played before: it names the last kind of game ("Ludo · Computer") and starts it in one tap.

Not here: ways to play, friends, statistics, medals, account, settings.

States: first visit (two cards only), returning, game to continue, no internet.

### 2. Game page

For: choosing how to play the chosen game. One layout, in the game's own colours and artwork.

- Four tiles: **Computer**, **On this phone**, **Online**, **Friends**. Each is a picture, a word, and one short line ("Play now", "Pass the phone", "Meet other players", "Invite by number").
- Computer and On this phone open Game setup. Online opens the Online page. Friends offers two things: **Make a room** and **Join with a number**.
- Without internet, Online and Friends are shown as unavailable, and the other two work.

Not here: rules, levels, player counts. Those are on Game setup.

### 3. Game setup

For: who plays and what kind of game. One page serves Computer, On this phone, and a host changing their room. The game itself is already chosen.

Shown by default, in this order:

1. **Players**: 2 3 4 5 6 (digits). For Computer this is the whole table: the person and the rest computer players. For On this phone it is the number of people.
2. **Kind of game.** Ludo: Full game, Quick game, Power game. Snakes & Ladders: 100 squares, 36 squares. One short line under the choice says what it means.

Shown only when it applies:

- **Teams** switch: Ludo with 4 or 6 players. With Computer it reads as "Play in a team", and the person's partners are computer players.
- **Level** (Easy, Pro, Legend, as one to three stars): Ludo with computer players. Snakes & Ladders has no level, it is pure luck.

Behind one "More" control: names for people on one phone (optional), adding computer players to a game on one phone, and choosing which computer characters play.

Main action: **Play**. From a room it is **Done**, and returns to the room with the change visible to everyone. In a room the host may also change the game here.

The app remembers the last choices separately for each game and each way of playing.

First game ever: Ludo is a Quick game against one Easy computer player. Snakes & Ladders is 36 squares against one computer player.

### 4. Online

For: a game with strangers.

- Ludo: two choices only, **2 players** and **4 players**. Snakes & Ladders has one table, so it starts searching at once.
- The same page then becomes the wait: who has joined so far, a countdown, and **Cancel**. Seats nobody takes go to computer players, labelled as such.
- If nobody comes, the player is put into a game against the computer without a detour.

States: choosing, searching, found, nobody came, server unreachable (offer Try again and Play the computer).

Not here: levels, rules, ads, sign-in prompts.

### 5. Friends

For: the people you already play with.

- **Join with a number** (main).
- **Your groups**, only if any exist. Each row shows the members' pictures and names and the current score. Tapping opens the Group page.
- **Invite friends**: makes a room for the game last played. The host can change the game in the room.

States: no groups yet (the two actions and nothing else), one or many groups.

Not here: a list of individual friends, search, friend requests. Those do not exist at launch.

### 6. Join a room

- Six large boxes for the room number, and the page's own number pad. A pasted or linked number is filled in.
- Main action: **Join**, enabled at six digits.
- Problems are said in plain words on this page, with the number kept: no such room, room is full, game already running, no internet, too many wrong numbers (wait a few minutes).

### 7. Room

For: gathering before a game, and between games.

- The room number in large digits, and share buttons. WhatsApp first, then the phone's own share, then copy.
- The seats: picture and name of each person who has come, a crown on the host, and empty seats marked "a computer player will play".
- One line that says what will be played, for example "Ludo · Quick game · 4 players". The host sees **Change** beside it, which opens Game setup. Guests see the line only.
- Main action: host: **Play**. Guest: no button, a line "Waiting for <host's name>".

Rules the design must respect:

- There is no "ready" step. The host starts when they like, and empty seats are played by the computer.
- If the host leaves, the next person becomes host. Show the crown moving.
- After a game the same people land back here. The host may change the game for the next round.
- People who start a game together become a group automatically. There is nothing to save or confirm.

States: alone, filling, full, reconnecting, host left, room closed.

### 8. Group

For: one saved set of friends.

- Members with pictures and names, and the scoreboard: games played together and wins each.
- Main action: **Open our room**. No number is needed, members are let straight in.
- Secondary: share the scoreboard, forget this group (asks once).

A group is an exact set of people. The same friends plus one more are a different group with its own score.

### 9. Ludo board

The board itself is drawn in 3D by the app. You design everything around it, and give direction for the board's colours and the look of tokens and dice.

- Always clear: whose turn it is, the dice, which tokens can move, each player's progress.
- The dice sits by the player whose turn it is. A token that can move is unmistakably marked. When only one move is possible the app makes it.
- Each player's panel: picture, name, their colour and mark, and a "left" stamp if they have gone.
- In games with other phones (Friends and Online): the **voice note button** and five reaction emoji. See section 5.
- Secondary, small, out of the thumb's way: leave or pause, sound, speed.
- A first-time player who hesitates gets a gentle pointer at the dice, then at a token. It stops for good once they have done each once.
- Layouts for 2, 3, 4, 5 and 6 players, with and without teams.
- **Reserve a strip 60 high at the very bottom** that can be switched on for an advertisement later without moving any control. It is off at launch. Show the page both ways.

States: my turn to roll, my turn to move, no move possible, someone else's turn, a computer player thinking, pass the phone to the next person, reconnecting, pause menu, "Someone has to go" with its two choices (one phone), leave confirmation, a player has left, a computer player holding the seat of a friend who is away, the host's Remove action on that seat and its confirmation.

The leave confirmation says what leaving means in this game, in one line, as in section 3.

### 10. Snakes & Ladders board

Same conventions as Ludo for turn, dice, panels, voice notes, sound, leaving and the reserved strip.

- Two boards: 100 squares and 36 squares.
- The roll, the square landed on, and the climb or slide must each be clear on their own.
- Tapping a square to look at its drawing must never roll the dice. Keep the dice well apart from the board.

### 11. Result

For: the end of a game, and going on to the next.

- The winner, large. Then the player's own outcome.
- One line of record, depending on the game:
  - with a friend: the two-person score, "You and Ravi: 7–5";
  - in a group: the group's score;
  - with strangers: the player's wins and streak;
  - against the computer: a medal, if one was just won.
- Main action: **Play again** (Computer, Online, On this phone) or **Back to room** (Friends). Secondary: **Home**.
- **Details**, a small link, opens a sheet with everyone's placing, the dice each player rolled, and the fairness check.
- Space for one banner advertisement at the bottom, well clear of the buttons. Show the page with and without it.

Not here: statistics tables, share prompts, sign-in prompts in the first games.

States: won, lost, team won, team lost, won because the others left, waiting for the host.

### 12. Me

For: the player's own corner. A hub, kept short.

- Picture and name, both editable here. The picture is chosen from a set of drawn avatars (about 24, adults of different ages, none of them small children). No photo upload.
- Three highlights only: games played, games won, current streak.
- Four entries: **Statistics**, **Medals**, **Settings**, **Account & data**.
- If the player is not signed in, and has played a few games: one calm card, "Keep your wins safe", leading to Account & data. It can be dismissed.

### 13. Statistics

For: looking at one's record. Numbers only, no history of single games.

A switch at the top: **Ludo** | **Snakes & Ladders**.

Ludo:

1. **Overall**: played, won, lost, win %, current streak, best streak.
2. **By who**: with anyone, with friends. Each: played, won.
3. **By table**: 2, 3, 4, 5, 6 players, and Teams. Each: played, won.
4. **Friends**: one row per person played with in a room: picture, name, games together, my wins, their wins. Most recent first, up to 30.
5. A link to Medals for the record against the computer.

Snakes & Ladders: played and won, and the same Friends rows. No streaks and no win %, since it is luck.

What counts:

- Only games against people on other phones: Online and Friends. Games against the computer are shown under Medals. Games on one shared phone are not counted for anyone.
- One winner (or one winning team); everyone else lost. Leaving a game is a loss. No "left" number is shown.
- A team game counts under Teams, not under 4 or 6 players.
- Between two friends, a game counts as a win for one of them only if that one won and the other did not. Team-mates played together, with no win for either against the other.
- All counters start at release.

Who sees what: strangers see a player's name and picture only. Members of a group see the group's scoreboard. Two friends see their own two-person score. Nobody sees another player's overall record.

States: no games yet (a friendly line and a Play button), no friends yet, no internet (last known numbers, marked as such).

### 14. Medals

- The cast of computer players, each with three medals to win: Easy, Pro, Legend.
- The next medal within reach is pointed out as a goal.
- Tapping a character opens page 15.

Ludo only. Snakes & Ladders earns no medals.

### 15. Computer player

- Picture, name, a line about their character, how they play, the player's record against them at each level.
- Level choice and main action: **Play against them** (starts Ludo).
- Also opened from the board by tapping a computer player's panel, where it is read-only and closes back to the game.

### 16. Settings

Grouped, and only what exists:

- **Sound**: on, off. **Vibration**: on, off.
- **Voice notes**: who I hear. One choice of three: Everyone, Friends only, Nobody.
- **Blocked players**: the people this player has muted, each with Unblock. Hidden while empty.
- **Language**: English, हिन्दी, each in its own script.
- **Help**: the rules of each game with pictures; how the dice are kept fair; the rules for voice notes.
- **About**: privacy policy, terms, version.

### 17. Account & data

- **Status**: "Playing as a guest" or "Signed in with Google", with the account's name.
- **Keep my wins safe** (guest): one tap, sign in with Google. A line says what it does: records, medals and groups come back after a new phone or a reinstall. Nothing else changes.
- If this phone and the Google account both have records: show both, in numbers, and ask which to keep. Never merge silently, never replace without asking.
- **Sign out** (signed in): says that the records stay safe with the account and that this phone goes back to a fresh guest.
- **Move to a new phone without an account**: "This is my old phone" shows an eight-digit number for ten minutes; "This is my new phone" takes it on the number pad and asks before replacing what is there.
- **Delete my data**: says what is deleted (name, records, medals, groups, from the phone and the server) and that it cannot be undone. Asks once. Visually apart from Sign out.

States: sign-in cancelled, sign-in failed, no internet, wrong or expired number, deleted.

## 5. Voice notes

A short spoken message to the table, up to five seconds. This is a main feature: it is what makes a game on phones feel like a game around a board. It exists only in games with other phones (Friends and Online), on both boards.

### Sending

- One microphone button on the board, easy to reach, never in the way of the dice.
- **Hold to record**, release to send, slide away to cancel. A ring around the button fills over the five seconds. This is the gesture people know from WhatsApp.
- After sending, the button rests for about fifteen seconds, shown by the ring refilling.
- A voice note goes to **everyone at the table**. In a team game a small switch beside the button chooses **Everyone** or **My team**. There is no sending to one chosen person.
- The first time ever: one short sheet before the phone's own microphone question. It says in a line and a picture what voice notes are, that abuse gets a player's voice switched off, with a link to the rules, and one button, **Allow**.

### Hearing

- A voice note plays by itself. While it plays, the sender's panel shows a speaker moving, so it is clear who is talking. Tapping that speaker plays their latest note again.
- In a room with friends this is on from the start.
- With strangers, the first note that ever arrives is held, and the player is asked once: "<name> sent a voice note" with two picture choices, **Listen** and **Not from strangers**. The answer is remembered and can be changed in Settings.

### Staying in control

- **Tap any player's panel** for two actions: **Mute** (no voice notes or reactions from this person, in this game and in any later one) and, for strangers, **Report**.
- The sound control on the board has a third state for this game: sound on, sound on without voice notes, all off.
- Settings holds the standing choice (Everyone, Friends only, Nobody) and the list of blocked players.
- A player reported by several different people loses voice notes for some days. They see the microphone button crossed out with "Voice notes are off for you until <day>".

States to draw: idle, recording, cancelled, too short, sent, resting, microphone not allowed, switched off for me, someone speaking, a muted player's panel, the first-time sheet, the first note from a stranger, the Mute and Report actions, report sent.

Voice notes are passed on and never kept: nothing is stored on a server.

## 6. Advertising

Advertising pays for the game, so the design has to make room for it without spoiling play.

| Kind | Where | Rules |
|---|---|---|
| Full-screen, between games | After Result, when the player goes on to Home or to another game against the computer or strangers | Never in the first two games ever. At most one every few minutes. Never between games in a room while friends wait; there it may show when the player leaves the room. |
| Banner | Bottom of Result | Clear of every button. |
| Banner | Bottom of both boards | Space reserved, switched off at launch. |
| Rewarded (watch to receive) | Nowhere at launch | Comes with themes and other things to collect, later. |

Never: during a turn, while searching for players, in a room, over a dialog, on Play or on a Game page.

Before the first advertisement Google shows its own consent dialog in some countries. It appears after the second game, not when the app first opens. It is Google's design, not ours.

## 7. What is in the first release

In:

- Both games, all kinds, 2 to 6 players, teams, three levels, the cast of computer players and their medals.
- The four ways to play, for both games, as in section 3.
- Voice notes with mute, block and report.
- Groups with scoreboards.
- Continue an interrupted game on this phone; Play again from home.
- First-turn help.
- Avatars from a drawn set.
- Statistics as on page 13.
- Optional Google sign-in, move to a new phone, delete my data.
- Invitation links that open the app in the room.
- Advertising as in section 6.
- English and Hindi. Colour marks on tokens, vibration.

Later, so leave room but do not design in detail:

- More languages, spoken cues, reduced motion.
- Themes and other things to collect, earned by watching an advertisement.
- Reminders for a group's game night.
- Friend requests.
- Sign-in by phone number. Apple sign-in with the iPhone version.

Not doing:

- A voice note to one chosen person (team-mates excepted).
- Chat by text.
- A room setting for what happens when somebody leaves. The choice is made when it happens, as in section 3.
- A "ready" button in rooms, or voting on the next game.
- "Beat my move" challenges, daily puzzles, custom or mixed boards.
- A list of recent games.
- Photo upload for avatars.

## 8. What we need back from you

- Every page in section 4, with each state listed for it, at 360 × 640.
- The two boards for 2, 3, 4, 5 and 6 players, with the reserved strip on and off, and with every voice-note state in section 5.
- A sheet of shared parts: buttons, choice tiles, number pad, seat row, player panel, microphone button, dialog, bottom bar.
- The avatar set, icons for every choice, and the player colours with their marks.
- Colour and type styles, with sizes. Text set in English and in Hindi on at least Play, Game page, Game setup, Room and Result, to prove the layouts hold.
- A sample of the illustration style before the full set.
- The logo and the app icon, as described under "The name".
