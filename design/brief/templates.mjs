// Draws the templates for whoever makes the pictures (image-requirements.md).
// Run from the project's folder: node design/brief/templates.mjs
import sharp from 'sharp';

const dir = 'design/brief/';
const save = (name, w, h, body) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#fff"/><g font-family="Arial" font-weight="700" text-anchor="middle" fill="#222">${body}</g></svg>`))
    .png({ palette: true })
    .toFile(`${dir}${name}.png`);

const COLORS = { red: '#f08a8a', green: '#8fd6a4', yellow: '#fbe08a', blue: '#8fb5f5' };

/** The board, 15 by 15 squares, each `X` by `Y` pixels. */
function board(X, Y) {
  const at = (c, r, cw = 1, rh = 1, fill = '#fff') =>
    `<rect x="${c * X}" y="${r * Y}" width="${cw * X}" height="${rh * Y}" fill="${fill}" stroke="#333" stroke-width="4"/>`;
  const text = (c, r, t, size = 34) => `<text x="${c * X}" y="${r * Y + size / 3}" font-size="${size}">${t}</text>`;
  const arrow = (c, r, turn) => `<path transform="translate(${(c + 0.5) * X} ${(r + 0.5) * Y}) rotate(${turn})" d="M-54 -14H8V-46L60 0 8 46V14H-54Z"/>`;
  let s = '';
  for (let r = 0; r < 15; r++) for (let c = 0; c < 15; c++) s += at(c, r);
  for (const [name, c, r] of [['green', 0, 0], ['yellow', 9, 0], ['red', 0, 9], ['blue', 9, 9]]) {
    s += at(c, r, 6, 6, COLORS[name]) + at(c + 1, r + 1, 4, 4) + text(c + 3, r + 0.5, `${name.toUpperCase()} HOUSE: 6 x 6 squares`, 56);
    for (const [a, b] of [[2, 2], [4, 2], [2, 4], [4, 4]])
      s += `<circle cx="${(c + a) * X}" cy="${(r + b) * Y}" r="110" fill="${COLORS[name]}" stroke="#333" stroke-width="4"/>${text(c + a, r + b, 'goti')}`;
  }
  const lane = { green: (i) => [i + 1, 7], yellow: (i) => [7, i + 1], blue: (i) => [i + 9, 7], red: (i) => [7, i + 9] };
  for (const [name, cell] of Object.entries(lane)) for (let i = 0; i < 5; i++) s += at(...cell(i), 1, 1, COLORS[name]);
  for (const [name, c, r] of [['green', 1, 6], ['yellow', 8, 1], ['blue', 13, 8], ['red', 6, 13]])
    s += at(c, r, 1, 1, COLORS[name]) + text(c + 0.5, r + 0.5, 'START ★');
  for (const [c, r] of [[2, 8], [6, 2], [12, 6], [8, 12]]) s += text(c + 0.5, r + 0.5, 'SAFE ★');
  for (const [c, r, turn] of [[0, 7, 0], [7, 0, 90], [14, 7, 180], [7, 14, -90]]) s += arrow(c, r, turn);
  for (const [name, a, b] of [['green', [6, 6], [6, 9]], ['yellow', [6, 6], [9, 6]], ['blue', [9, 6], [9, 9]], ['red', [6, 9], [9, 9]]])
    s += `<polygon points="${[a, b, [7.5, 7.5]].map(([c, r]) => `${c * X},${r * Y}`).join(' ')}" fill="${COLORS[name]}" stroke="#333" stroke-width="4"/>`;
  return s;
}
await save('board-template-square-3000x3000', 3000, 3000, board(200, 200));
await save('board-template-long-3000x3750', 3000, 3750, board(200, 250));

// The icon: what a phone may cut away, and what it never does.
await save('icon-template-1024x1024', 1024, 1024, `<rect width="1024" height="1024" fill="#f6d6d6"/><circle cx="512" cy="512" r="341" fill="#fff3c9"/><circle cx="512" cy="512" r="312" fill="#c9efd2" stroke="#1d7a38" stroke-width="5"/>
  <text x="512" y="500" font-size="44">Keep everything important</text><text x="512" y="556" font-size="44">inside the green circle</text><text x="512" y="110" font-size="36">Background only: phones cut the corners</text>`);

// A piece: where it stands, and how much room it has.
await save('goti-template-512x768', 512, 768, `<rect x="56" y="40" width="400" height="688" rx="24" fill="#c9efd2" stroke="#1d7a38" stroke-width="4"/><ellipse cx="256" cy="648" rx="180" ry="70" fill="#fff3c9" stroke="#333" stroke-width="4"/><path d="M256 618v60M226 648h60" stroke="#c00" stroke-width="6"/>
  <text x="256" y="300" font-size="32">Keep the goti inside</text><text x="256" y="342" font-size="32">the green area</text><text x="256" y="540" font-size="26">Its foot stands here,</text><text x="256" y="572" font-size="26">centred on the red cross</text>`);
