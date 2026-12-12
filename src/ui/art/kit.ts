// The pieces the game's own pictures are made of.
//
// Every picture in the menus is drawn here, by hand, as a vector drawing: no
// photograph, nothing bought in and nothing made by a picture generator. They
// are drawn the way the squares of the Snakes & Ladders board are: each thing
// has a light side and a dark side, a gloss where the light strikes it and a
// soft shadow under it.
//
// A drawing takes the colours of its setting (the wall behind, the glow, the
// table, the inlay) from the look that is chosen, through the `--art-…`
// values in styles.css. What the players know the game by — the colours of
// the pieces, the snake — is the same in every look.

const NS = 'http://www.w3.org/2000/svg';
/** Every drawing is this size; where it is shown crops it to fit. */
export const ART_WIDTH = 340;
export const ART_HEIGHT = 210;

let drawn = 0;
/** A name no other drawing on the page has. Gradients are found by name, and a second drawing must not find the first one's. */
export const fresh = (): string => `a${++drawn}`;

/**
 * A drawing as an element. `markup` is written in this folder and nowhere else: no word from a player ever comes this way.
 * A drawing fills its place and is cropped to it, keeping its right side, where the things in it stand; `whole` shows
 * all of it instead, with more of the wall behind to either side.
 */
export function drawing(markup: string, cls: string, whole = false): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${ART_WIDTH} ${ART_HEIGHT}`);
  svg.setAttribute('preserveAspectRatio', whole ? 'xMidYMid meet' : 'xMaxYMid slice');
  svg.setAttribute('class', `art ${whole ? 'whole ' : ''}${cls}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = markup;
  return svg;
}

/** A colour as a thing is painted in it: where the light falls, the colour itself, and its shadow side. */
export interface Tone {
  light: string;
  base: string;
  dark: string;
}

/** The four colours of a four-player game, as the 3D pieces have them. */
export const TONES = {
  red: { light: '#ffa3a0', base: '#f0464b', dark: '#961c26' },
  teal: { light: '#8cf2dc', base: '#17c3a2', dark: '#0a6b59' },
  amber: { light: '#ffe39a', base: '#ffb400', dark: '#a86400' },
  violet: { light: '#c3b2ff', base: '#7a5cff', dark: '#3a259e' },
} satisfies Record<string, Tone>;

const n = (value: number): string => String(Math.round(value * 10) / 10);

/**
 * What is behind the things in a drawing: the wall, a glow where the things
 * will stand, and the one ornament each look has. `id` is the drawing's name.
 */
export function backdrop(id: string, glowX: number, glowY: number): string {
  const star = (x: number, y: number, r: number, o: number) =>
    `<path d="M${x} ${n(y - r)}Q${x} ${y} ${n(x + r)} ${y}Q${x} ${y} ${x} ${n(y + r)}Q${x} ${y} ${n(x - r)} ${y}Q${x} ${y} ${x} ${n(y - r)}z" opacity="${o}"/>`;
  /** A pointed arch with its foot at y. */
  const arch = (x: number, w: number, y: number, rise: number) =>
    `<path d="M${x - w} ${y}V${n(y - rise * 0.42)}C${x - w} ${n(y - rise * 0.78)} ${n(x - w * 0.34)} ${n(y - rise * 0.8)} ${x} ${y - rise}C${n(x + w * 0.34)} ${n(y - rise * 0.8)} ${x + w} ${n(y - rise * 0.78)} ${x + w} ${n(y - rise * 0.42)}V${y}"/>`;
  return `
<defs>
  <radialGradient id="${id}w" gradientUnits="userSpaceOnUse" cx="${glowX}" cy="${glowY}" r="330">
    <stop offset="0" style="stop-color:var(--art-sky)"/><stop offset="1" style="stop-color:var(--art-deep)"/>
  </radialGradient>
  <radialGradient id="${id}g">
    <stop offset="0" style="stop-color:var(--art-glow)" stop-opacity=".5"/><stop offset="1" style="stop-color:var(--art-glow)" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="${id}m1"><stop offset="0" stop-color="#ff4fd8" stop-opacity=".55"/><stop offset="1" stop-color="#ff4fd8" stop-opacity="0"/></radialGradient>
  <radialGradient id="${id}m2"><stop offset="0" stop-color="#38d6ff" stop-opacity=".5"/><stop offset="1" stop-color="#38d6ff" stop-opacity="0"/></radialGradient>
</defs>
<rect x="${-ART_WIDTH}" width="${3 * ART_WIDTH}" height="${ART_HEIGHT}" fill="url(#${id}w)"/>
<g style="display:var(--show-jewel)" fill="var(--art-trim)">
  ${star(150, 34, 9, 0.9)}${star(196, 66, 4.5, 0.6)}${star(304, 28, 7, 0.75)}${star(322, 84, 4, 0.5)}${star(118, 96, 3.5, 0.45)}${star(258, 16, 3.5, 0.5)}
  <circle cx="176" cy="22" r="1.6" opacity=".6"/><circle cx="286" cy="58" r="1.4" opacity=".5"/><circle cx="134" cy="62" r="1.3" opacity=".5"/><circle cx="330" cy="48" r="1.5" opacity=".5"/>
</g>
<g style="display:var(--show-modern)">
  <circle cx="318" cy="26" r="120" fill="url(#${id}m1)"/><circle cx="150" cy="200" r="110" fill="url(#${id}m2)"/>
  <g fill="none" stroke="var(--art-trim)" stroke-width="1.4">
    <ellipse cx="${glowX}" cy="168" rx="168" ry="62" opacity=".55"/><ellipse cx="${glowX}" cy="168" rx="204" ry="80" opacity=".28"/>
  </g>
</g>
<g style="display:var(--show-royal)" fill="var(--art-glow)" fill-opacity=".55" stroke="var(--art-trim)" stroke-width="2" stroke-opacity=".7">
  ${arch(158, 38, 150, 118)}${arch(240, 44, 150, 140)}${arch(322, 38, 150, 118)}
</g>
<ellipse cx="${glowX}" cy="${glowY}" rx="150" ry="110" fill="url(#${id}g)"/>`;
}

/**
 * A playing piece standing at (x, y), which is the middle of its foot. At
 * `size` 1 it is 96 tall. `id` is a name of its own.
 */
export function pawn(id: string, tone: Tone, x: number, y: number, size: number): string {
  return `
<defs>
  <linearGradient id="${id}b"><stop offset="0" stop-color="${tone.base}"/><stop offset=".26" stop-color="${tone.light}"/><stop offset=".58" stop-color="${tone.base}"/><stop offset="1" stop-color="${tone.dark}"/></linearGradient>
  <radialGradient id="${id}h" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="${tone.light}"/><stop offset=".42" stop-color="${tone.base}"/><stop offset="1" stop-color="${tone.dark}"/></radialGradient>
  <radialGradient id="${id}s"><stop offset="0" stop-opacity=".5"/><stop offset="1" stop-opacity="0"/></radialGradient>
</defs>
<g transform="translate(${n(x)} ${n(y)}) scale(${size})">
  <ellipse cx="7" cy="1" rx="36" ry="11" fill="url(#${id}s)"/>
  <path d="M-25-3c0 9.5 50 9.5 50 0l-3-9.5c-12-6-32-6-44 0z" fill="url(#${id}b)"/>
  <path d="M-25-3c0 9.5 50 9.5 50 0" fill="none" stroke="${tone.dark}" stroke-opacity=".55" stroke-width="1.5"/>
  <path d="M-21-12.5c8-10 12-28 13-49h16c1 21 5 39 13 49-12 6-30 6-42 0z" fill="url(#${id}b)"/>
  <ellipse cy="-61.5" rx="12.5" ry="4.6" fill="url(#${id}b)"/>
  <path d="M-12.5-61.5a12.5 4.6 0 0 0 25 0" fill="none" stroke="${tone.dark}" stroke-opacity=".5" stroke-width="1.6"/>
  <circle cy="-79" r="16.5" fill="url(#${id}h)"/>
  <ellipse cx="-6" cy="-86.5" rx="5.6" ry="3.3" transform="rotate(-32 -6 -86.5)" fill="#fff" fill-opacity=".88"/>
  <circle cx="7.5" cy="-71.5" r="2" fill="#fff" fill-opacity=".25"/>
  <path d="M-7.5-55c-1 15-4 28-9.5 38" fill="none" stroke="#fff" stroke-opacity=".42" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M-19-6.5c6 2.5 12 3.5 19 3.5" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="2" stroke-linecap="round"/>
</g>`;
}

/** A die lying at (x, y), seen from above and to one side, with one, two and three showing. */
export function die(id: string, x: number, y: number, size: number): string {
  const pip = (cx: number, cy: number, fill: string) => `<circle cx="${cx}" cy="${cy}" r="3.3" fill="${fill}"/>`;
  // Each side is a square of 26, sheared into its place.
  const face = (matrix: string, fill: string, pips: string) =>
    `<g transform="matrix(${matrix})"><rect width="26" height="26" rx="5.5" fill="${fill}" stroke="${fill}" stroke-width="1.5"/>${pips}</g>`;
  return `
<defs><radialGradient id="${id}s"><stop offset="0" stop-opacity=".45"/><stop offset="1" stop-opacity="0"/></radialGradient></defs>
<g transform="translate(${n(x)} ${n(y)}) scale(${size})">
  <ellipse cx="5" cy="25" rx="34" ry="11" fill="url(#${id}s)"/>
  ${face('.866 .5 0 1 -22.5 -13', '#e6dcc4', pip(7.5, 7.5, '#2a2440') + pip(13, 13, '#2a2440') + pip(18.5, 18.5, '#2a2440'))}
  ${face('.866 -.5 0 1 0 0', '#cfc3a6', pip(8, 8, '#2a2440') + pip(18, 18, '#2a2440'))}
  ${face('.866 .5 -.866 .5 0 -26', '#fffdf4', pip(13, 13, '#e5383b'))}
</g>`;
}

/**
 * A board lying on the table, seen from above and to one side. `flat` is the
 * board drawn straight on, with its middle at 0,0 and `half` from there to
 * its edge; (x, y) is where its middle comes to lie.
 */
export function lying(id: string, flat: string, half: number, x: number, y: number): string {
  const tilt = 'scale(1 .5) rotate(-40)';
  const edge = half + 8;
  const slab = (fill: string, extra = '') =>
    `<rect x="${-edge}" y="${-edge}" width="${2 * edge}" height="${2 * edge}" rx="12" fill="${fill}"${extra}/>`;
  return `
<defs><radialGradient id="${id}s"><stop offset=".55" stop-opacity=".42"/><stop offset="1" stop-opacity="0"/></radialGradient></defs>
<ellipse cx="${x + 8}" cy="${y + 20}" rx="${n(edge * 1.62)}" ry="${n(edge * 0.86)}" fill="url(#${id}s)"/>
<g transform="translate(${x} ${y + 9}) ${tilt}">${slab('var(--art-trim)')}${slab('#000', ' fill-opacity=".45"')}</g>
<g transform="translate(${x} ${y}) ${tilt}">${slab('var(--art-trim)')}${flat}</g>`;
}
