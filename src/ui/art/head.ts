// The parts a face is put together from: a head, eyes, brows, a nose, a mouth,
// what is behind them and what is on them. The computer players (faces.ts) and
// the pictures a player can choose from (people.ts) are made of the same ones,
// so that they all belong together.

import { fresh, type Tone } from './kit';

/** The dark of eyes and lashes. */
export const INK = '#2a1a14';
export const LIP = '#7b2b26';
export const GOLD = '#e0b04a';

export const n = (value: number): string => String(Math.round(value * 10) / 10);

/** What a face is painted in. */
export interface Paints {
  /** Behind them: the middle of the wall, and its edge. */
  wall: [string, string];
  skin: Tone;
  hair: Tone;
  cloth: Tone;
}

/** The measure of a head: half its width, where it starts and ends, how wide the jaw is, and where the eyes are. */
export interface Skull {
  w: number;
  top: number;
  chin: number;
  jaw: number;
  eyeY: number;
  eyeX: number;
}

export const ADULT: Skull = { w: 17, top: 22, chin: 66, jaw: 9, eyeY: 45, eyeX: 7.2 };
/** A child's head is rounder, and the face sits lower on it. */
export const CHILD: Skull = { w: 18.5, top: 25, chin: 66, jaw: 12, eyeY: 48.5, eyeX: 8 };

export const defs = (id: string, p: Paints): string => `
<defs>
  <radialGradient id="${id}w" cx=".5" cy=".4" r=".78"><stop offset="0" stop-color="${p.wall[0]}"/><stop offset="1" stop-color="${p.wall[1]}"/></radialGradient>
  <radialGradient id="${id}s" cx=".36" cy=".3" r=".82"><stop offset="0" stop-color="${p.skin.light}"/><stop offset=".55" stop-color="${p.skin.base}"/><stop offset="1" stop-color="${p.skin.dark}"/></radialGradient>
  <linearGradient id="${id}h" x1=".1" y1="0" x2=".9" y2="1"><stop offset="0" stop-color="${p.hair.light}"/><stop offset=".45" stop-color="${p.hair.base}"/><stop offset="1" stop-color="${p.hair.dark}"/></linearGradient>
  <linearGradient id="${id}c" x1=".1" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="${p.cloth.light}"/><stop offset=".5" stop-color="${p.cloth.base}"/><stop offset="1" stop-color="${p.cloth.dark}"/></linearGradient>
</defs>
<rect width="100" height="100" fill="url(#${id}w)"/>`;

export const shoulders = (fill: string): string => `<path d="M7 100C7 85 21 78 39 74h22c18 4 32 11 32 26z" fill="${fill}"/>`;

export const neck = (skin: Tone): string =>
  `<path d="M41.5 58h17v15q-8.5 7-17 0z" fill="${skin.base}"/><path d="M41.5 61c5 6.5 12 6.5 17 0v6c-5 5-12 5-17 0z" fill="${skin.dark}" opacity=".6"/>`;

/** The head with its ears, and the gloss on the brow. */
export function head(id: string, k: Skull, skin: Tone): string {
  const side = 43;
  const low = n(side + (k.chin - side) * 0.62);
  const ear = (x: number) =>
    `<ellipse cx="${x}" cy="${side + 4}" rx="3.2" ry="4.6" fill="${skin.base}"/><ellipse cx="${x}" cy="${side + 4}" rx="1.5" ry="2.6" fill="${skin.dark}" opacity=".55"/>`;
  return `${ear(50 - k.w)}${ear(50 + k.w)}
<path d="M${50 - k.w} ${side}C${50 - k.w} ${side - 13} ${n(50 - k.w * 0.62)} ${k.top} 50 ${k.top}S${50 + k.w} ${side - 13} ${50 + k.w} ${side}C${50 + k.w} ${low} ${50 + k.jaw} ${k.chin} 50 ${k.chin}S${50 - k.w} ${low} ${50 - k.w} ${side}z" fill="url(#${id}s)"/>
<ellipse cx="44" cy="${k.top + 10}" rx="7" ry="3.6" fill="#fff" opacity=".14"/>`;
}

/** Both eyes, or both brows: whatever `one` draws at the left is drawn at the right as its mirror. */
export const both = (k: Skull, one: (x: number, y: number, side: number) => string): string =>
  one(50 - k.eyeX, k.eyeY, -1) + one(50 + k.eyeX, k.eyeY, 1);

/** An open eye, `size` times the usual. */
export const eye =
  (size = 1) =>
  (x: number, y: number): string =>
    `<ellipse cx="${x}" cy="${y}" rx="${n(3.3 * size)}" ry="${n(2.9 * size)}" fill="#fff"/>
<circle cx="${x}" cy="${n(y + 0.2)}" r="${n(2.15 * size)}" fill="${INK}"/><circle cx="${n(x - 0.8 * size)}" cy="${n(y - 0.7 * size)}" r="${n(0.75 * size)}" fill="#fff"/>
<path d="M${n(x - 3.7 * size)} ${n(y - 0.9 * size)}q${n(3.7 * size)} ${n(-3.3 * size)} ${n(7.4 * size)} 0" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linecap="round"/>`;

/** An open eye with a lash at its outer corner. */
export const lashed = (x: number, y: number, side: number): string =>
  `${eye()(x, y)}<path d="M${n(x + side * 3.6)} ${n(y - 1.3)}l${n(side * 1.8)} -1.4" stroke="${INK}" stroke-width="1.1" stroke-linecap="round"/>`;

/** An eye shut by a laugh. */
export const laughing = (x: number, y: number): string =>
  `<path d="M${n(x - 3.6)} ${n(y + 0.9)}q3.6 -4.6 7.2 0" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/>`;

/** A brow. `slant` is how much lower its inner end is than its outer: stern above zero, kindly below. */
export const brow =
  (colour: string, weight: number, slant: number, lift = 0) =>
  (x: number, y: number, side: number): string => {
    const high = y - 6.4 - lift;
    return `<path d="M${n(x + side * 4.6)} ${n(high)}Q${x} ${n(Math.min(high, high + slant) - 1.5)} ${n(x - side * 4.2)} ${n(high + slant)}" fill="none" stroke="${colour}" stroke-width="${weight}" stroke-linecap="round"/>`;
  };

export const nose = (k: Skull, skin: Tone): string =>
  `<path d="M50.8 ${k.eyeY + 3}c1.5 2.8 2.3 5 1.3 6.3-1 .8-2.5.8-3.7.2" fill="none" stroke="${skin.dark}" stroke-width="1.3" stroke-linecap="round"/>`;

export const blush = (k: Skull): string =>
  [-1, 1].map((s) => `<circle cx="${n(50 + s * (k.eyeX + 3))}" cy="${k.eyeY + 8}" r="3.7" fill="#e4574c" opacity=".2"/>`).join('');

export type Mouth = 'smile' | 'soft' | 'smirk' | 'flat' | 'grin';
export function mouth(k: Skull, kind: Mouth): string {
  const y = k.chin - 8.5;
  if (kind === 'grin')
    return `<path d="M43 ${y - 1}q7 2 14 0q-1 7.5 -7 7.5t-7 -7.5z" fill="#6a1c22"/><path d="M44.3 ${n(y - 0.2)}q5.7 1.5 11.4 0l-.6 2.2q-5.1 1.3 -10.2 0z" fill="#fff"/>`;
  const line = {
    smile: `M44 ${y}q6 5 12 0`,
    soft: `M45 ${y}q5 3.4 10 0`,
    smirk: `M44.5 ${n(y + 0.8)}q5.5 2.6 11 -2`,
    flat: `M45 ${n(y + 1.6)}q5 -1.2 10 0`,
  }[kind];
  return `<path d="${line}" fill="none" stroke="${LIP}" stroke-width="1.7" stroke-linecap="round"/>`;
}

/** A line of the face, or of what is worn: drawn, not filled. */
export const line = (d: string, colour: string, width: number, opacity = 1): string =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}"/>`;

/** Spectacles over both eyes: round ones, or squared. */
export function spectacles(k: Skull, colour: string, weight: number, round: boolean): string {
  const [l, r, y] = [50 - k.eyeX, 50 + k.eyeX, k.eyeY];
  const glass = (x: number) =>
    round
      ? `<circle cx="${x}" cy="${y}" r="5.7" fill="#fff" fill-opacity=".14" stroke="${colour}" stroke-width="${weight}"/>`
      : `<rect x="${n(x - 5.9)}" y="${n(y - 4.4)}" width="11.8" height="8.8" rx="2.8" fill="#fff" fill-opacity=".14" stroke="${colour}" stroke-width="${weight}"/>`;
  return `${glass(l)}${glass(r)}${line(`M${n(l + 5.7)} ${n(y - 0.6)}q${n(k.eyeX - 5.7)} -1.8 ${n(2 * (k.eyeX - 5.7))} 0`, colour, weight)}${line(`M${n(l - 5.7)} ${n(y - 0.6)}L${50 - k.w} ${y - 2}`, colour, weight)}${line(`M${n(r + 5.7)} ${n(y - 0.6)}L${50 + k.w} ${y - 2}`, colour, weight)}`;
}

/** A drawing of a face as an element. It fills its place, which rounds it. */
export function framed(draw: (id: string) => string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('class', 'portrait');
  svg.setAttribute('aria-hidden', 'true');
  // What is put in is written in this folder and nowhere else: no word from a player ever comes this way.
  svg.innerHTML = draw(fresh());
  return svg;
}
