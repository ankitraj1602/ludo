# Ludo Baithak

Ludo and Snakes & Ladders in 3D for Android and iOS, built as one TypeScript codebase and wrapped with Capacitor.

- **Two games, one table**: Ludo, and Snakes & Ladders on a board of 100 squares or a quick one of 36. The same people, in the same room, go from one to the other; whoever runs the room picks the game.
- **Play anywhere**: against bots, pass-and-play on one phone with bots in any spare seats, online with friends through a 6-digit room number or invite link, or online with anyone through matchmaking.
- **Two to six players**: a four-arm board for up to four, a six-arm board for five or six, with 2v2 and 3v3 team play.
- **A game server that costs next to nothing**: online games are run by a small server on Cloudflare (`server/`), which sleeps whenever nobody is moving and writes to its database about once a minute. See "The game server" below.
- **No accounts**: nobody signs up or logs in. A player is a secret key made on the device; the server knows the player by a hash of it.
- **Games that survive a phone dropping out**: the game is on the server, not on a phone. A player whose connection drops, or who closes the app, gets their seat back when they return.
- **Same friends again**: people who have played in a room together can open that room again with one tap, and it keeps their scores.
- **Verifiable dice**: the dice seed is locked (hashed) before the first roll and revealed at the end; every player's device replays the game to check it. Nothing in the game ever changes or filters a roll.
- **Honest bots**: a cast of eight labelled characters, each playable at Easy, Pro or Legend. A bot never poses as a person, never sees the dice in advance, and treats every seat the same whether a person or a bot sits there.
- **Ludo's modes**: Full game (`classic`), Quick game (`rush`, short games), Power game (`surge`, power tiles). The names in brackets are the ones the code and the bot lab use.

## Rules of Ludo

- A six launches a token and earns another roll; three sixes in a row forfeit the turn.
- With no token on the board a player gets up to three rolls to find a six.
- Landing on an opponent sends it back to its yard and earns another roll, except on start squares and stars.
- Tokens may share a square. Two or more tokens of one side on a square form a block that cannot be captured.
- Home needs an exact roll.
- The six-arm board asks for fewer tokens home (Classic two, Rush one) so games stay a sensible length.

## Rules of Snakes & Ladders

- Everyone starts off the board. A roll moves the pawn that many squares.
- Landing on the foot of a ladder takes the pawn up it; landing on the head of a snake takes it down. Passing over either does nothing.
- One roll each, whatever it shows: a six earns nothing extra.
- The first pawn to reach the last square, or to roll past it, wins. Pawns share squares, and nobody is sent back by another player.
- Two to six play. There are no teams, and a computer player has no level: there is nothing to be good at.

The boards are in `src/engine/snakes.ts`. No ladder or snake ends where another begins, so a pawn never travels twice on one roll; on the small board every one runs straight up or down a row, so none crosses another. A board is changed only with its pace measured:

```
npm run snakesim    # rolls and minutes per game on each board, for two to six players, and what rolling first is worth
```

At the time of writing a four-player game is about 77 rolls on the big board (105 for the slowest tenth of games) and 27 on the small one (36).

Many squares carry a drawing, and the drawings tell the game's old lesson without a word. A ladder stands on something good and leads to what it brings: a child studying, then a graduate's cap; a seedling, then a tree in fruit. A snake's head lies on a bad habit and its tail on what that costs: oversleeping, then the bus driving off; too many sweets, then a toothache. A few plain squares have a drawing just to be looked at. The number of a square stays in its corner, clear of the drawing.

- A tap on a square, at any time other than when it is your turn to roll, brings up its drawing large, with both ends of the ladder or snake that touches it, and lights those squares up on the board.
- When a pawn comes to rest on a square its drawing jumps up, and a ladder climbed or a snake slid down is told at the top of the screen in the two drawings and the two numbers.
- The snakes look from side to side while they wait, and stir when a pawn lands on their head.

The drawings are the SVG files in `src/view/art/`, one each; `src/view/art.ts` says which square gets which and names them, and `design/board-art-preview.html` shows them all on one sheet (open it through `npm run dev`, at `/design/board-art-preview.html`). A new drawing needs its file, its name in `art.ts`, and nothing else; a test fails if the two disagree.

Medals and the record against the computer are for Ludo only. A game of Snakes & Ladders among friends counts on their group's scoreboard like any other.

## Run it

```
npm install
npm run server:db  # once: create the game server's local database
npm run server     # the game server, on this computer, at ws://localhost:8787
npm run dev        # play in the browser at http://localhost:5173
npm test           # rules of both games, bots, matchmaking and table tests
npm run server:test  # pretend phones play whole games against the running server
npm run build      # typecheck everything, then the production web build in dist/
npm run lint       # formatting and mistakes a machine can find (Biome); npm run format fixes what it can
npm run check      # lint, typecheck, tests and build: what must pass before anything is pushed
```

Every push to `main` and every pull request runs the same checks, and the end-to-end server test, on GitHub (`.github/workflows/ci.yml`).

Playing against the computer or on one phone needs no server. To try online play alone, open `http://localhost:5173` and `http://[::1]:5173` in two tabs: the browser treats them as two different players.

## How the bots play

Every bot scores the board its move would leave. On top of that:

- **Level**: Easy judges only the board in front of it and overlooks danger. Pro thinks through all six outcomes of the next roll. Legend does the same, also consults the win-chance model trained by self-play, makes almost no mistakes and does not relax when ahead.
- **Character**: each member of the cast values different things (captures, safety, speed), so they play differently from one another at every level.
- **Unpredictable**: a move is drawn at random in proportion to how good it is. Good moves are likely, clear blunders almost never happen, and the same bot does not play the same position the same way twice.
- **Game plans**: for a few moves at a time a bot commits to hunting, digging in or making a run, chosen to suit the position. Its moves stay sound, but which sound move it prefers changes with the plan. Now and then it lets the plan show with an emote (🎯 🛡️ 💨), and one of them bluffs.
- **Table sense**: bots lean on whoever is winning, play their sharpest when behind, and loosen up when comfortably ahead. The win-chance model tells them who is ahead. Players are never shown its numbers.
- **Memory**: a bot holds a grudge for a few turns against whoever captured it, and reacts with an emote now and then.
- **Thinking time**: a bot plays a forced or obvious move at once and takes up to a second longer over a close call, so a pause means it really had something to weigh.

The cast (names, backstories, quotes) is in `src/ai/cast.ts`. The player's record against each member at each level is kept on the device and shown on their profile.

## The game server

Every online game is played at a table on the server. The phones are screens: each sends what its player does and shows what the server sends back. That is what makes a game survive any phone leaving, stops anyone cheating by changing the app, and lets a record or a scoreboard be believed.

It runs on Cloudflare Workers. Each table is one Durable Object (`server/src/room.ts`) around the table logic in `src/table/table.ts`, which is plain TypeScript with no Cloudflare in it and is tested as such. The rules engines of both games and the computer players are the same code the app uses.

### What keeps it cheap

A server like this is paid for the time it is awake and for what it writes. A game of Ludo is mostly people thinking, so:

- **The table sleeps between moves.** Connections are held open by Cloudflare while the table's code is not running (WebSocket hibernation), and the "still there" heartbeat is answered without waking it.
- **A move is not written to the database.** Everything a table knows is under a kilobyte or two. After every change it is attached to the open connections, which is free and survives the sleep. It is written to storage when the game starts, about once a minute after that, and when the last person disconnects.
- **No clock runs.** The server tells the phones in how long something is due (a turn running out, a lost player's time to come back) and a phone tells it when that time has come; the server checks against its own clock. The only alarm is for a game nobody is connected to.
- **Computer players cost a fraction of a millisecond.** They move at once, in the same wake-up as the move before theirs. The phones are told how long each should seem to think, and play it out at that pace.
- **A finished game between people is one database write**, for all its players together: a row for each of them and, among friends, a row for each two of them (`server/src/records.ts`). Nothing is kept of the game itself. A game among friends also writes one small record in the room: the group's scoreboard.

Measured with `npm run loadtest` (see "Under load" below) and priced from Cloudflare's price list as read on 11 December 2026: the $5 a month of the paid plan covers about 79,000 two-player games with strangers, or about 189,000 games among friends, and beyond that a million games cost about $19, most of it the once-a-minute writes. Writing every move instead would cost more than ten times that. A four-player game sends about twice the messages of a two-player one; it has not been measured. `checkpointMs` in `src/table/table.ts` is the setting that trades cost against how much of a game a server restart can lose.

### Tables

| Kind | How people get there | Who is let in | Somebody leaves |
| --- | --- | --- | --- |
| With anyone (`open`) | Matchmaking | Whoever matchmaking sends | Their seat is out; the last side playing wins |
| Room with a number (`room`) | A 6-digit number or an invite link | Anyone with the number, until the game starts | A computer player covers until they are back |
| A group's own room (`group`) | Tapping a saved group | Only the group's members | The same |

In a room, the person who has been there longest chooses the game and starts it. The others see what is chosen and wait.

### Playing with anyone

Matchmaking (`src/matchmaking/service.ts`, run by `server/src/matchmaker.ts`) only decides which table a player goes to.

- **One request per player per game.** The player's phone connects once, to `/play/<format>`; the server asks matchmaking which table is filling and hands the connection to it. There is no polling.
- **One small record per format.** Matchmaking remembers only the table that is filling right now and how busy the format has been. The record is written every time a place at that table is given out, so that it is right when the object wakes up again: Cloudflare puts an object to sleep after a few quiet seconds, and what it then knows is what it wrote.
- **Room to grow.** Each format has its own matchmaking object, and can be given several (`MATCH_SHARDS` in `server/wrangler.jsonc`, 1 today): a player is sent to one of them at random, and a table's name says which one it came from, so that the table reports back to the right one. One object handles some hundreds of players a second, which is far more than a new game has; more than one only makes sense when a format is that busy, because every extra one splits the people waiting.
- **Nothing runs between requests.** A table is not closed by a timer. It carries the time at which it closes.
- **Empty seats go to computer players.** A table that does not fill in time starts anyway. The wait adapts: short when the format is busy, up to 15 seconds when it is quiet. Computer players in these games are labelled and play at Easy. A player nobody joined is sent to play the computer on their own phone, which needs no server at all.
- **Somebody who leaves is not replaced.** Their tokens come off the board, their picture turns grey and their name is crossed out, and the last side still playing wins. A player who misses two turns in a row counts as having left, and so does one whose connection drops and is not back within 15 seconds.
- **Strangers are told nothing about each other** but a name.

There are three formats: a Quick game of Ludo for two players (`duel`) and for four (`table`), and Snakes & Ladders on the 36-square board for up to four (`snakes`). The same rules hold at all three: empty seats go to computer players, a seat left is a seat given up, and a player who misses two turns in a row is out (in Snakes & Ladders the server rolls for the first miss). Each format added splits the people waiting, so every one of them fills more slowly; that is why Snakes & Ladders has one table and not a choice of sizes and boards.

```
npm run matchsim                                   # waits, table sizes and cost per player at six levels of traffic
npm run matchsim -- --format table --rates 5,20    # one format at chosen arrivals per minute
npm run matchsim -- --min 6000 --max 20000 --patience 3  # try other waits (milliseconds) before changing TUNING
```

### When a phone drops out

- **A lost connection.** The app says "still there" every 5 seconds and takes 12 seconds of silence to mean the connection is gone. It then connects again to the same table, trying for about half a minute. The server knows the player by their key and gives them their seat back, with the game as it stands.
- **The app was closed.** The app remembers the table it was at. Opened again within three hours, it goes straight back if the game is still on.
- **A friend goes away.** In a room, a computer player holds the seat of a friend who has gone, and the friend can come back to it. Whoever runs the room is told, and may take them out of the game instead (tap their picture): the pieces come off the board, the others play on, and for the one taken out it is a game played and not won. Only a player who is away can be taken out, and they cannot come back into that game. Among strangers nothing has changed: a seat left is a seat given up.
- **The same player twice.** A second connection by the same player takes the seat; the first is told the game is open on another screen.
- **The dice stay checkable.** A phone that was away for part of a game checks the rolls from the point where it came back (`verifyGame` with a `Base`).
- **The server is restarted** (a new version is deployed). Connections drop and the phones connect again. A game carries on from its last save, so up to a minute of it may be replayed. A room that was still waiting to start is forgotten, and its people have to make it again.

### Voice notes

In a game with somebody on another phone, a player can hold the microphone button and talk for up to five seconds. Letting go sends it; sliding the thumb away first cancels it. The others hear it at once, one note after another if two people talk at the same time, and can tap the speaker on the sender's picture to hear the latest one again. In a game in teams a switch beside the button sends the note to the player's own side only.

- **The server passes a voice note on and keeps nothing.** A note is one binary message on the connection the game already has (`packVoice` in `src/table/protocol.ts`): Opus at 16 kbit/s, about 10 kB for the full five seconds, 48 kB at the very most. The table decides who it goes to (`voice` in `src/table/table.ts`): only in a game that is on, only from a person who is still in it, one note in 15 seconds from each seat. It is never written anywhere, so voice costs no storage and no database rows: to the bill a note is one more message, about a cent for a million games.
- **The microphone is open only while the button is held** (`src/voice/sound.ts`). It is asked for at the press and let go at the release, so the phone's own "microphone in use" sign shows the truth. Before the first note ever, a sheet says what voice notes are and links to the rules (`/rules`, `server/src/rules.ts`); only then does the phone ask its own question.
- **Whether a note is played is the listener's business** (`src/voice/settings.ts`), decided on their phone and told to nobody. Friends are heard from the start. The first note from a stranger waits while the player is asked once: **Listen** or **Not from strangers**. Under Me the choice is Everyone, Friends only or Nobody, and the sound button in a game has a middle setting: sound on, no voice notes in this game.
- **Block** (tap a player's picture) stops their voice notes and their reactions, in this game and in any later one, and they are not told. A friend is known by their player id. A stranger is known by a mark the server gives this phone for them (`tag` in `PublicSeat`): a hash of the two player ids, the same whenever the two meet, different on every phone, so it says nothing to anybody else. Blocked players are listed under Me. The code calls it muting.
- **Report** is for strangers (`server/src/voice.ts`). The server keeps who was reported, by whom and when, and no sound. It is for a name as well as for a voice note, so a player can be reported who has said nothing. Three different players within seven days switch the reported player's voice notes off for three days, and for as long strangers see "Player" in place of the name they typed; they can go on playing, and their button shows it. Each player counts once, and only somebody in the same game can report. The name is looked up when a player sits down with strangers (`reportedUntil`, `server/src/room.ts`): one row read for each. Among friends there is no report: whoever runs the room decides who is in it.
- **The rules come first.** Before the first game with people on other phones a page says what is expected (`togetherScreen`), with links to the rules and the privacy policy, and again every three months (`src/agreed.ts`). Google Play and the law in India both want this.
- **What it cannot do.** There is no account, so a player whose voice was switched off can become somebody new by clearing the app's data; and nobody listens to what was reported, so three people acting together can switch a voice off for three days. Both are the price of keeping no recordings and no identities. The limits are numbers at the top of `server/src/voice.ts`.

### Keeping it standing

- **What one address may ask for** (`server/src/guard.ts`). Cloudflare's rate limiter counts every connection against the address it comes from: making a room is dear, and coming back to a game is cheap, so that a poor connection never locks its own player out. An address over its allowance is told to wait a minute. This limiter is a brake, not a wall: measured on the deployed server, it lets several times its number through in a burst before it starts refusing. That keeps the bill and the load in hand, which is its job. Many phones share an address on mobile networks, so the allowances (`ratelimits` in `server/wrangler.jsonc`) are far above what one person does; they are numbers to watch.
- **Nobody finds a room by trying numbers.** A room's number is one of a million, so wrong numbers are counted exactly, by a small object of its own for each address (`server/src/guesses.ts`): thirty in ten minutes, after which every number from that address is refused until old ones have aged out. Tested against the deployed server with a hundred guesses sent at the same instant. A phone that reaches the server over both IPv4 and IPv6 has an allowance on each.
- **What one connection may say.** A connection that sends more than a hundred messages in ten seconds is cut. A player sends a handful.
- **A result is never dropped because something was down.** If a finished game cannot be written to the records or to a group's scoreboard, it is tried again at once, then kept in the table's storage and tried at growing intervals for about nine hours (`server/src/debts.ts`). Every result carries the name of its game, and a game already counted is not counted again, so trying twice is safe.
- **Errors are written down where they can be found.** The server logs one line of JSON per event (`server/src/log.ts`); the lines with `level: "error"` are the ones that matter. The app reports its own errors to the server, which logs them the same way (`src/report.ts`, event `client_error`): what went wrong, in which version, on what kind of device, and nothing about who the player is.
- **`/health`** answers when the server is up, for an uptime monitor to ask.

### Under load

```
npm run loadtest                                     # 100 duels and 30 rooms against the server on this computer
npm run loadtest -- --duels 300 --rooms 100 --rate 40
npm run loadtest -- wss://<a server> --duels 10 --rooms 4 --rate 1
```

`scripts/loadtest.ts` is many scripted phones at once: pairs sent to a table by matchmaking that play a Quick game to its end, and pairs of friends who make a room, join it by its number and play Snakes & Ladders. It reports how long connecting, starting and a move take, how many messages a game is, and from those what a game costs; one game in five is replayed from its seed to check the dice. It ends with an error if any phone did not finish its game.

The run this rests on: 800 phones in 400 games at the same time against the server on a laptop, 46,000 moves at 458 a second, every game played to its end and every one of the 140 checked fair. At that load the laptop was the limit (half the moves were back within half a second); at 110 phones half were back within 63 ms. On Cloudflare every table is an object of its own and does not share a processor with the others, so a table's speed does not depend on how many tables there are. What all games share is matchmaking (see "Room to grow" above) and the database, which is written once per finished game.

Against the staging server on Cloudflare, over a home connection (28 phones, 14 games): connecting took 0.6 s for half the phones, and a move was back within 79 ms for half and within 91 ms for 95 in 100.

Against a deployed server keep `--rate` at 1 or below: all the phones come from one address, and the server limits what one address may ask.

Two things have to be set up by hand in the Cloudflare dashboard, once, because they belong to the account and not to the code: a notification for errors of the Worker (Notifications, then Workers alerts), and, if wanted, an uptime check on `/health`.

### Deploying it

The server exists three times and they share nothing: on this computer, as `staging` (for trying a version out) and as `production` (the one players use). All three are in `server/wrangler.jsonc`.

```
npx wrangler login
npx wrangler d1 create ludo-nova-staging   # once; put the database_id it prints into the staging part of server/wrangler.jsonc
npm run server:deploy:staging              # brings the database up to date, then deploys
npm run server:test -- wss://<the address deploy printed>
```

A version goes to production only after it has been through staging: `npx wrangler d1 create ludo-nova` once, then `npm run server:deploy:production`.

The app is told where its server is when it is built: `VITE_SERVER_URL` (`wss://…`). `npm run build:staging` builds it against the staging server, whose address is in `.env.staging`; the production address goes in `.env.production` once that server exists. A release build without an address does not offer online play.

Before the first release, put a contact address into `CONTACT` in the production part of `server/wrangler.jsonc`: the privacy policy (`/privacy`) names it as the way to reach the developer.

## Players, records and groups

There is no login. The first time the app runs it makes a random secret key and keeps it (`src/player.ts`). The key goes only to the game server, over the connection, never in an address. The server never stores it: it knows the player by a hash of it, the player's id, and it is the id that a friend's phone is told. So nobody can pass for somebody else, and nobody has to sign up. The price is that the key is all there is: see "A player's own data" below for how it gets to a new phone.

- **Two records**, shown on the Me tab: against the computer, and against people. Games on one phone with several people on it are not counted for anybody: the phone cannot know who is who. On such a phone a player who has to go can be taken out of the game, or have a computer player take their seat (Leave, then "Someone has to go").
- **Against the computer** (`src/stats.ts`) is counted on the device, and nowhere else.
- **A game on the phone can be put down and gone on with** (`src/kept.ts`). Against the computer, or with people sharing the phone, the phone is the only one that knows the game. After every action it writes down who is at the table, the seed of the dice and the actions so far: a kilobyte or two. To continue, the game is played again from its seed, which gives the same board and the same dice to come, and is also the check on what was written: if the rules refuse an action, or the board does not come out as the one that was left, the copy is thrown away and never half-used. One game is kept at a time. The Play screen offers **Continue** while one is waiting, and asks before a new game takes its place; when none is waiting it offers **Play again**, which starts the kind of game played last in one tap. Leaving a game on the phone keeps it; finishing it removes it.
- **Against people** is counted by the server, which saw the games, in its database (`server/src/records.ts`): one row for each player and game (Ludo, Snakes & Ladders) with how many they played and won, their run of wins, and the same broken down by who it was with (anyone, friends) and by the table (two to six seats, or teams). Every game between two or more people on different phones is in it, whatever fills the other seats. It holds counts and nothing else, so its size grows with the number of players and never with the number of games they play. The phone keeps a copy (`src/record.ts`): the server sends the new numbers when a game ends, and the phone asks (`POST /record`) when its copy may be behind.
- **A game counts when it ends**, for everyone who was in it. Walking out on strangers is a game played and not won, and is also counted where nobody sees it. A win because everybody else left counts only for a player who is still connected.
- **You and each friend.** One row for each two people who have played in a room together: games together, and games each won when the other did not (so team-mates who win together are not counted against each other). Each of the two sees it from their own side. Strangers are not kept like this.
- **Groups** (`src/groups.ts`). The first time people start a game in a room together, the server makes them a group. After that, tapping the group under Online opens the group's own room, with no number to pass round, and only its members are let in.
- **A scoreboard per group**, kept by the server in the group's room and shown on every member's phone. It can be shared as text from the group's page.

### A player's own data

What is kept about a player is little: on the phone, their name, records, medals and groups, and a game they have not finished; on the server, a row of counts for each of the two games against the player's id, a row for each friend they have played with (the two ids, the two names, the counts), the scoreboards of their groups with the names of the members, and, if they were reported, who reported them and when. Voice notes themselves are kept nowhere. No address, no contacts, no location, nothing that says who they are.

- **A new phone.** Android's own backup carries the app's data to a new phone signed in to the same Google account (`android:allowBackup`). For everybody else there is Me, then "This is my old phone": the server keeps the player's key, records and groups for ten minutes under an eight-digit number (`/move`, `server/src/player.ts`), and the new phone fetches them once with that number ("This is my new phone"). Wrong numbers are counted like wrong room numbers. A player who has lost the phone and has neither is somebody new: the only cure for that is an account, which the game does not have.
- **What others see of a player.** A tap on somebody's picture opens a small card with four things and no more: their picture, their name, one line about them, and how many games they have played and won against people, both games together. The line is chosen by the app from those numbers (`src/about.ts`), so nobody can write anything in it. The server gives out games played and won and nothing else of a record (`readAbout`, `server/src/records.ts`); the phone asks the table for it (`about`), and the table asks the database once for each player and game, however many look. On a person's card there are also Block and, among strangers, Report. A computer player has the same card, with the player's own games against it. There are no levels, ratings or styles of play on any card: people found them confusing.
- **Delete my data** (Me). The phone asks the server to delete everything under the player's id (`/forget`), then clears itself. The server deletes their record and every row that pairs them with a friend, the reports about them and by them, takes the player out of each of their groups (a group left with one member is deleted), and remembers the id for two days so that a game still running does not write the player back.
- **Nothing is kept for ever.** Records nobody has added to for two years are deleted by a daily job, and a group nobody has played in for two years deletes itself.
- **The privacy policy** is served by the game server at `/privacy` (`server/src/privacy.ts`) and linked from the Me tab. It says the above in plain words, and what Google's advertising receives. The rules for playing with others are beside it at `/rules` (`server/src/rules.ts`). Both name `CONTACT` from `server/wrangler.jsonc` as the address for complaints, and `OFFICER` as the person who answers them, once there is one. Whoever changes what is kept or sent changes the policy and `docs/store/play-console-answers.md` in the same commit.

## The board on a phone

Above the board there is one row with two small tags (a picture and a name) and the menu button; below it, the other two tags; and at the bottom the button to roll. Sound, speed and leaving are in the menu. `insets` in `src/ui/hud.ts` is the room all this takes, and `styles.css` lays it out to match. With five or six players a Snakes & Ladders board has two rows of tags above it, so that none covers a square. It fills what is left. A Ludo board keeps its true shape (`TALLEST` in `src/view/scene.ts`): stretched, it does not look like one. The room that leaves above it has the logo in it, if there is enough (`LOGO_ROOM` in `src/ui/hud.ts`).

- **Tapping a token.** The finger picks the nearest token that can move, within `TAP_RADIUS`. The token grows and a ring shows where it would land; sliding to another token changes the choice, sliding away from all of them drops it, and raising the finger moves the token. A tap that falls between two tokens, nearer to one by less than `TAP_DOUBT`, only lifts the nearer one, and a second tap moves it.
- **A token that gets home** is lifted to the middle, wears a crown for a moment and is celebrated (`homecoming` in `scene.ts`, with the rings, light and paper in `src/view/party.ts`), and the player's picture comes up with a star for each token home.

## Looks and pictures

The game has three looks, which a player chooses under Me, then Themes: Jewel (dark lacquer and brass, the first one), Modern (deep blue with a lit edge) and Royal (white marble, lapis and gold, the light one, for reading in daylight). The Ludo board is a different one in each look; the Snakes & Ladders board is the same blue and gold one in all three (`CLIMB_LOOK` in `src/view/dress.ts`). A look changes colours and materials and nothing else: every screen is laid out the same in all three, and the colours that tell the players apart never change. The choice is kept on the phone.

- The colours of the screens are in `src/ui/styles.css`, one block of named values for each look; the rest of the file uses the names only. `src/theme.ts` keeps the choice, sets the `data-theme` attribute that picks the block, and holds what the 3D table is made of in each look (`TABLES`). `src/view/dress.ts` turns that into the materials both boards are built from, and the boards are built again when the look changes.
- A new look is a block in `styles.css`, an entry in `TABLES`, its id in `THEME_IDS` and its name in the catalogue. A test fails if a look has no table.
- The two large pictures, Ludo and Snakes & Ladders, are in `src/ui/art/pictures/`, one of each for every look (`src/ui/art/pictures.ts`). They were made with a picture generator. Google Play allows that, but in the Play Console every store picture that was made or edited with AI has to be declared as such, and so does a screenshot that shows one of these; Google then labels it in the store. The Modern and Royal ones come from small originals (480 pixels wide): if larger ones turn up, put them in under the same names.
- The logo is `src/ui/art/pictures/logo.webp`: while the app opens (Android's own opening picture, then `index.html`), on the first page and the Play page, over a Ludo game, and wherever the server is waited for (`loading` in `src/ui/widgets.ts`). It and the app icon are made by the scripts in `design/logo/final/`; its README says from what.
- Every other picture is drawn in this repository as a vector drawing: the small ones beside the words (`src/ui/icons.ts`), the computer players' faces, and the squares of the Snakes & Ladders board (`src/view/art/`). The typeface is Baloo 2 (SIL Open Font License), which has Latin and Devanagari in one design; it is part of the app and nothing is fetched.
- The computer players' faces are `src/ui/art/faces.ts`: eight heads put together from the same few parts (a head, eyes, brows, a mouth), each with its own hair, clothes and look. A computer player is known to the code by a key (`BotId`) that is kept on players' phones and sent to the server, so the key stays when the character is renamed: `viktor` is Bikash, `bruno` is Bunty, `mei` is Meera.
- The pictures players choose for themselves are `src/ui/art/people.ts`: sixteen people put together from the parts in `head.ts`, like the computer players. What travels to the others is the name of one of them (`FACE_IDS` in `src/table/protocol.ts`) and never a picture, so there is nothing to check. Without one a player is shown by the first letter of their name.
- Pages change by sliding a solid page in over the last one, and going back slides it off again (`put` in `src/ui/app.ts`); the tabs at the bottom only fade what is in them. A phone set to reduced motion gets neither.
- While a screen covers the table, the table is not drawn (`BoardView.rest`), so the menus cost a cheap phone nothing.

## Help, vibration, invitations

- **First turns** (`src/help.ts`). Beside the thing to do, at the moment it is to be done, a drawing and a few words: how to roll, that a six brings a token out, to tap the token to move. Each is shown once or twice ever. There is no lesson before the first game.
- **Vibration** (`src/haptics.ts`): when the player's turn comes round, when a token is captured, and on a win. It can be switched off in Settings.
- **Invitations.** A link from a friend opens the app in the room, if the app is installed and `sandboxmoney.com` says that it may; otherwise it opens a page with the room number and the way to the store. The pages are in `site/`, whose README says what goes where. Somebody in the middle of a game is told about the link and stays in the game.

## Advertising

Google AdMob, in the Android app only (`src/ads/`). Two places and no others: a full-screen advertisement between games, and a strip under a result.

- **When** (`pace.ts`): none in a player's first two games, none while a game is on, at least four minutes between two full-screen ones, and only on the way to the next game or the menu. Friends going back to their room are never held up.
- **What**: never chosen by the player's interests, for anybody, because some players are under 18 and nobody is asked their age; fit for teenagers; no advertising number (the permission is removed in `AndroidManifest.xml`).
- **Consent**: where the law wants Google's question, it is asked over a result and never in front of a game.
- **Going live**: the two unit ids go into `LIVE` in `units.ts` and the app id into `android/app/src/main/res/values/admob.xml`, together. Until then, and in every build that is not made for production, the app shows Google's test advertisements. `docs/store/before-release.md` says what to make in the AdMob account.

## Languages

The app speaks English and Hindi. Every word the player sees comes from one catalogue for each language (`src/i18n/en.ts`, `src/i18n/hi.ts`), reached as `m.…`; nothing else in the app holds display text, including the computer players' names and lines. A sentence with a number or a name in it is a function, so that a language can put it where it belongs.

The first time the app opens it asks for the language, each one under its own name in its own letters, with the phone's own language first; after that the choice is under Me, in Settings. A screen reads its words when it is drawn, so a change shows on the next screen.

Another language is another file of the same shape (the type checker says what is missing) and one line in `LANGUAGES` in `src/i18n/index.ts`; both lists of languages draw themselves from there. `hi.ts` says at its top how its Hindi is written. Two things are not translated yet: the privacy policy and the rules page, which the server serves in English, and the names the server gives computer players in an online game, which each phone replaces with its own.

## Bot lab

Every change to how bots play is measured, not guessed.

```
npm run arena                                  # ladder: every bot against a random mover and the yardstick
npm run arena -- --level legend                # the same ladder at another level
npm run arena -- duel prof:legend yardstick --mode rush
npm run arena -- table prof,rocky,dadi,mei     # win shares at one table, and how the games unfolded
npm run arena -- guest racer --level easy --players 2,4,6    # how a visitor of a given skill fares against the bots
npm run arena -- table plain,racer --rules blocks=false,yardRolls=1    # try house rules
npm run train                                  # self-play training of every win-chance model (about 20 min on 12 cores)
npm run train -- --merge                       # write src/ai/weights.ts from the trained models
npm run tune                                   # report on every level: drama, surprise, fairness to visitors, strength
npm run tune -- --level legend --insight 0,100 --focus 1.5,2    # try settings for one level
npm run tune -- --write                        # write src/ai/tuned.ts from the cast design and level settings in scripts/tune.ts
```

The arena reports wins and, for every game, how it unfolded: turns, captures, changes of favourite, how late the winner took the lead for good, and how often the winner came from far behind.

## Android

**The APK comes from GitHub.** Every push to `main` that changes the app builds it (`.github/workflows/apk.yml`), and so does **Actions, Android app, Run workflow**. The file is at the foot of the run's page, under **Artifacts**, for 30 days; it takes a GitHub login to download. GitHub then opens it on an emulated phone and fails the run if it does not stay open. It is built for trying out: it plays online through the staging server and shows test advertisements.

**Signing.** The key is made once, on the owner's computer, with `powershell -ExecutionPolicy Bypass -File scripts\signing-key.ps1`, and put on GitHub as two secrets of the repository, `SIGNING_KEY` and `SIGNING_PASSWORD`. It is never in the repository. Until it is there, every APK is signed with a throwaway key and has `test-key` in its name: it installs, but an app from another build has to be removed from the phone first. The same key signs what goes to the Play Store; Google can replace it if it is lost.

Building it on this computer instead requires Android Studio (SDK) and a JDK. `JAVA_HOME` must point at the JDK folder itself, not its `bin`.

```
npm run android         # build the web app and copy it into android/
npm run android:open    # open the project in Android Studio, then Run or Build > Generate Signed Bundle
```

Before the first Play Store upload, set the final `appId` in `capacitor.config.json` (it cannot be changed after publishing).

The app asks for one permission that a player sees: the microphone (`RECORD_AUDIO` in `android/app/src/main/AndroidManifest.xml`), the first time they record a voice note. The store's data safety form has to say so: audio is sent to other players and not kept. Recording has been tried in a desktop browser only; it has to be tried on a real phone before a release.

The store listing in both languages, the answers for the Play Console and the list of what is left to do are in `docs/store/`.

## iOS (later)

On a Mac with Xcode: `npm install @capacitor/ios && npx cap add ios && npx cap open ios`. No game code changes are needed.

## Layout

| Path | What it is |
| --- | --- |
| `src/engine/` | The rules of both games: Ludo (`game.ts`, `board.ts`) and Snakes & Ladders (`snakes.ts`), each pure and deterministic, `(state, action) -> (state, events)`; the dice generator they share (`rng.ts`); and `play.ts`, through which everything that does not care which game it is goes. |
| `src/ai/` | The cast, their characters at each level, the look-ahead search and the win-chance model. |
| `scripts/` | Bot lab (arena, sparring bots, self-play training, tuning), the matchmaking and Snakes & Ladders simulations, the end-to-end server test and the load test. Not shipped in the app. |
| `src/view/` | three.js boards (`climb.ts` builds the Snakes & Ladders one, `art.ts` and `art/` hold the drawings on its squares, `dress.ts` the materials of the chosen look), tokens, dice, animation, sound. |
| `src/table/` | A table on the game server: the messages (`protocol.ts`) and the logic that seats people, runs the game and its computer players, and decides what happens when someone goes (`table.ts`). No Cloudflare in it. |
| `src/matchmaking/` | Which table a player who wants to play with anyone goes to. |
| `server/` | The Cloudflare Worker: routes, the Durable Objects around `src/table/` and `src/matchmaking/`, limits, retries, logs, and the database's schema. |
| `src/net/`, `src/report.ts` | The app's connection to a table (`link.ts`), its requests about the player's own data (`data.ts`), and its error reports to the server. |
| `src/online/client.ts` | Everything about being at a table on the server: getting there, staying connected, coming back after a drop or after the app was closed. It draws nothing; it tells the screens what to show, and is tested without them. |
| `src/groups.ts` | The phone's copy of the player's groups and their scoreboards. |
| `src/stats.ts`, `src/record.ts` | The player's record against the computer, counted on the device, and the phone's copy of their record against people, which the server counts. |
| `src/player.ts`, `src/storage.ts`, `src/carry.ts` | The device-made key and id, what is kept on the device, and what of it goes along to a new phone. |
| `src/i18n/` | Every word the app shows. |
| `src/fair.ts` | Dice commitment and replay verification. |
| `src/session.ts` | Shows and drives one game on the phone, whether the phone runs it or the server does. |
| `src/kept.ts` | The game on this phone that was not finished, written down so that it can be continued, and the kind of game played last. |
| `src/voice/` | Voice notes on the phone: recording and playing them (`sound.ts`), and whose are played and who is muted (`settings.ts`). `src/ui/voice.ts` is the microphone button and what goes with it in a game. |
| `src/ads/` | Advertising: when (`pace.ts`), which (`units.ts`), and showing it (`ads.ts`). |
| `src/help.ts`, `src/haptics.ts`, `src/agreed.ts` | Help for the first turns, vibration, and whether the rules for playing with others were accepted. |
| `site/` | The few files that belong on sandboxmoney.com. |
| `src/theme.ts` | The three looks: which is chosen, and what the 3D table is made of in each. |
| `src/ui/` | `app.ts` holds the screens together and runs the game on show; each screen is a function in `screens/` that may ask of the app only what `shell.ts` lists; `widgets.ts` has the parts they share; `hud.ts` is what is drawn over a game: the players' panels round the board and, under it, the bar that says whose turn it is and is the button to roll with; `icons.ts` and `art/` are the pictures. |
| `src/platform.ts` | The few native-app differences (share sheet, back button, invite links). |

Set `VITE_PUBLIC_URL` at build time to the address where the web build is hosted, so invite links created inside the native app point somewhere friends can open. Set `VITE_SERVER_URL` to the game server's address to turn on online play.
