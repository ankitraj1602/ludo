// What both boards are made of: the body, the sunk floor and the line of
// inlay between them, in the look that is chosen (see theme.ts).

import * as THREE from 'three';
import { TABLES, type TableLook, table } from '../theme';

/** The inlay round the floor of a board: a slab a little lower than the floor, which covers all of it but its edge. */
export const TRIM_HEIGHT = 0.11;
export const TRIM_Y = -0.05;
/** Snakes & Ladders is played on one board in every look: blue and gold, on which its drawings show best. Only Ludo's board changes with the look. */
export const CLIMB_LOOK = TABLES.royal;
/** How far the inlay reaches out past the floor on each side. */
export const TRIM_REACH = 0.22;

export const mat = (color: string, roughness = 0.55, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

export interface Frame {
  base: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  /** A square nobody owns. */
  square: string;
}

/** The materials of a board's frame. They belong to whoever asks, to dispose of with the board. */
export function frame(look: TableLook = table()): Frame {
  return {
    base: mat(look.base, look.baseRough, look.baseMetal),
    floor: mat(look.floor, 0.8),
    // A metal inlay answers the light; a lit one gives its own.
    trim: new THREE.MeshStandardMaterial({
      color: look.trim,
      roughness: 0.3,
      metalness: look.trimGlow ? 0 : 0.85,
      emissive: look.trim,
      emissiveIntensity: look.trimGlow,
    }),
    square: look.square,
  };
}
