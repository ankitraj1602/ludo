# Play Console: the answers

Every answer here is about what the code does. Whoever changes what the app sends changes this file, `server/src/privacy.ts` and the form in the Play Console together.

## App content

| Question | Answer |
| --- | --- |
| Privacy policy | The game server's `/privacy` address (production) |
| Ads | Yes, the app contains ads |
| App access | All of it is available without special access |
| Advertising ID | No. The permission is taken out in `AndroidManifest.xml` |
| Target age | 13–15, 16–17, 18 and over. None below 13 |
| Appeals to children | No: it is a family board game and not made for under-13s |
| News, health, finance, government | No to each |
| App category | Game, Board. Contact: support@sandboxmoney.com |

## Content rating questionnaire

Category: Game. No violence, fear, sexuality, bad language, or drugs.

| Question | Answer |
| --- | --- |
| Gambling, or simulated gambling | No. A die is rolled in a board game; nothing is staked or won |
| Users can interact or exchange content | Yes: voice notes, names, reactions |
| Can users block or report each other | Yes, both |
| Shares the user's location with others | No |
| Digital purchases | No |

## Data safety

Does the app collect or share data: **Yes**. Encrypted in transit: **Yes**. Can users ask for deletion: **Yes**, in the app: Me, Delete my data.

| Type of data | Collected | Shared | Kept only for the moment | Required | Why |
| --- | --- | --- | --- | --- | --- |
| Name (the one typed in) | Yes | No | No | Optional: only online | App functionality |
| User IDs (the player number) | Yes | No | No | Optional: only online | App functionality |
| Approximate location (Google, from the network address) | Yes | Yes | No | Required | Advertising, analytics, fraud prevention |
| App interactions (game records: ours; use of ads: Google) | Yes | Yes | No | Required | App functionality, advertising, analytics, fraud prevention |
| Voice or sound recordings | Yes | No | Yes | Optional | App functionality |
| Crash logs (our error reports) | Yes | No | No | Required | Analytics |
| Diagnostics (Google, and our error reports) | Yes | Yes | No | Required | Advertising, analytics, fraud prevention |
| Device or other IDs (Google) | Yes | Yes | No | Required | Advertising, analytics, fraud prevention |

Voice notes and names go to other players because the player sends them there, which the form does not count as sharing. The Google rows are what Google says its ads software does: https://developers.google.com/admob/android/privacy/play-data-disclosure. Read that page again on the day the form is filled in.
