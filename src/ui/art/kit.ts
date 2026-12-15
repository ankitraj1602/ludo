// What the drawings made by code share (see faces.ts).

let drawn = 0;
/** A name no other drawing on the page has. Gradients are found by name, and a second drawing must not find the first one's. */
export const fresh = (): string => `a${++drawn}`;

/** A colour as a thing is painted in it: where the light falls, the colour itself, and its shadow side. */
export interface Tone {
  light: string;
  base: string;
  dark: string;
}
