# The logo

Options for the logo (A to D) and the app icon (I1 to I4). No AI picture generator was used: the letters are the outlines of real typefaces, made into solid gold and enamel and photographed with simulated light (path tracing).

| | What it is |
| --- | --- |
| A | LUDO in the four colours, sitting on the line of a golden बैठक |
| B | A jeweller's plaque in green, ivory and gold |
| C | The round board with a pawn and a band across |
| D | The O of LUDO is a die |
| I1 | Four pawns gathered round a die |
| I2 | One pawn on the board |
| I3 | बै in gold on the four colours |
| I4 | A pawn sitting on a die |

`workshop/` makes them: `npm install --legacy-peer-deps`, `node glyphs.mjs` (letters from the fonts), `bash sheet.sh` (quick previews), `bash final.sh` (the real pictures, about two minutes each; needs Chrome and a graphics card). The scenes are in `scene.js`. `&clear=1` in the address leaves the background out.

The typefaces are Baloo 2 and Rozha One, both under the SIL Open Font License, which allows their use in a logo.
