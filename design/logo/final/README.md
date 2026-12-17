# The logo in use

`received.webp` is the logo as the owner of the game sent it (17 December 2026). Its board was drawn wrongly, so `logo.mjs` puts a true Ludo board into the tray. The letters, the pieces and the tray are as received.

| | |
| --- | --- |
| `board.mjs` | The board itself, and where it can be seen in the picture |
| `logo.mjs` | Writes `logo.png`, the finished logo, 1983 pixels wide and transparent |
| `icon.mjs` | Puts the app icon together from the logo's pieces and letters: `icon-back.png` and `icon-front.png`, Android's two layers, and `icon.png`, the two together |
| `export.mjs` | Puts them into the app, the Android project, the site and `docs/store/`, each in its size |

After a change: `node design/logo/final/logo.mjs && node design/logo/final/icon.mjs && node design/logo/final/export.mjs`.

Who or what made `received.webp` is not written down yet. If it was an AI tool, the icon, the banner and screenshots that show the logo have to be declared in the Play Console, and the tool's terms have to allow use in a commercial app.
