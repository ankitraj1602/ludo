# Ludo Nova (working title)

A 3D Ludo for Android and iOS, built as one TypeScript codebase and wrapped with Capacitor.

- **Play anywhere**: against bots, pass-and-play on one phone with bots in any spare seats, or online with friends through a 5-letter room code or invite link.
- **Two to six players**: a four-arm board for up to four, a six-arm board for five or six, with 2v2 and 3v3 team play.
- **No game servers**: online rooms are peer-to-peer (WebRTC). The host's phone runs the rules; a free signalling broker only introduces the players.
- **Verifiable dice**: the dice seed is locked (hashed) before the first roll and revealed at the end; every guest's device replays the game to check it. Nothing in the game ever changes or filters a roll.
- **Honest bots**: a cast of eight labelled characters, each playable at Easy, Pro or Legend. A bot never poses as a person, never sees the dice in advance, and treats every seat the same whether a person or a bot sits there.
- **Modes**: Classic, Rush (short games), Surge (power tiles).

## Rules

- A six launches a token and earns another roll; three sixes in a row forfeit the turn.
- With no token on the board a player gets up to three rolls to find a six.
- Landing on an opponent sends it back to its yard and earns another roll, except on start squares and stars.
- Tokens may share a square. Two or more tokens of one side on a square form a block that cannot be captured.
- Home needs an exact roll.
- The six-arm board asks for fewer tokens home (Classic two, Rush one) so games stay a sensible length.

## Run it

```
npm install
npm run dev        # play in the browser at http://localhost:5173
npm test           # rules-engine and bot tests
npm run build      # production web build in dist/
```

## How the bots play

Every bot scores the board its move would leave. On top of that:

- **Level**: Easy judges only the board in front of it and overlooks danger. Pro thinks through all six outcomes of the next roll. Legend does the same, also consults the win-chance model trained by self-play, makes almost no mistakes and does not relax when ahead.
- **Character**: each member of the cast values different things (captures, safety, speed), so they play differently from one another at every level.
- **Unpredictable**: a move is drawn at random in proportion to how good it is. Good moves are likely, clear blunders almost never happen, and the same bot does not play the same position the same way twice.
- **Game plans**: for a few moves at a time a bot commits to hunting, digging in or making a run, chosen to suit the position. Its moves stay sound, but which sound move it prefers changes with the plan. Now and then it lets the plan show with an emote (🎯 🛡️ 💨), and one of them bluffs.
- **Table sense**: bots lean on whoever is winning, play their sharpest when behind, and loosen up when comfortably ahead. The win-chance model tells them who is ahead; it also drives the live percentage beside each player.
- **Memory**: a bot holds a grudge for a few turns against whoever captured it, and reacts with an emote now and then.

The cast (names, backstories, quotes) is in `src/ai/cast.ts`. The player's record against each member at each level is kept on the device and shown on their profile.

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

Requires Android Studio (SDK) and a JDK. `JAVA_HOME` must point at the JDK folder itself, not its `bin`.

```
npm run android         # build the web app and copy it into android/
npm run android:open    # open the project in Android Studio, then Run or Build > Generate Signed Bundle
```

Before the first Play Store upload, set the final `appId` in `capacitor.config.json` (it cannot be changed after publishing).

## iOS (later)

On a Mac with Xcode: `npm install @capacitor/ios && npx cap add ios && npx cap open ios`. No game code changes are needed.

## Layout

| Path | What it is |
| --- | --- |
| `src/engine/` | Rules engine. Pure and deterministic: `(state, action) -> (state, events)`. |
| `src/ai/` | The cast, their characters at each level, the look-ahead search and the win-chance model. |
| `scripts/` | Bot lab: arena, sparring bots, self-play training, tuning. Not shipped in the app. |
| `src/view/` | three.js board, tokens, dice, animation, sound. |
| `src/net/` | Peer-to-peer rooms. |
| `src/fair.ts` | Dice commitment and replay verification. |
| `src/session.ts` | Runs one game: local, as host, or as guest. |
| `src/ui/` | Menus, lobby, in-game HUD. |
| `src/platform.ts` | The few native-app differences (share sheet, back button, invite links). |

Set `VITE_PUBLIC_URL` at build time to the address where the web build is hosted, so invite links created inside the native app point somewhere friends can open.
