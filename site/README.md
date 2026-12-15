# What goes on sandboxmoney.com

Three files, at exactly these addresses. Two have a place marked `FILL IN`, for something that exists only once the store listing and the AdMob app do.

| File | Address | For |
| --- | --- | --- |
| `ludo/index.html` | `https://sandboxmoney.com/ludo` | Where an invitation leads on a phone without the game: the room number and the way to the store. |
| `.well-known/assetlinks.json` | `https://sandboxmoney.com/.well-known/assetlinks.json` | Android's proof that the site and the app belong together, so that an invitation opens the app. |
| `app-ads.txt` | `https://sandboxmoney.com/app-ads.txt` | Tells advertisers who may sell this app's space. Without it AdMob pays less or not at all. |

Then build the app with `VITE_PUBLIC_URL=https://sandboxmoney.com/ludo`, which puts the link into invitations.
