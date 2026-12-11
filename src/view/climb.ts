// The Snakes & Ladders board: squares, numbers, ladders and snakes, and where a
// pawn stands on it. It only builds and measures; scene.ts shows it and moves
// the pawns, with the same camera, light, dice and pawns as the Ludo board.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { lastSquare, type Track } from '../engine/snakes';

/** Width of the grid of squares, in the units of the Ludo board, so that both fill the screen alike. */
const GRID = 15;
/** Depth of the strip in front of the first row, where pawns wait for their first roll and the die lies. */
const STRIP = 1.9;
/** Height of the top of a square, and of the strip, above the ground. */
const TILE_TOP = 0.14;
const STRIP_TOP = 0.1;
/** Pixels across the picture the numbers are painted on. */
const PAINT = 1024;

const IVORY = '#f6f2e9';
const PALE = '#dcebf5';
/** A square that sends a pawn up is tinted green, one that sends it down red: readable without the pictures, and without words. */
const UP = '#c5ecc9';
const DOWN = '#ffcfc8';
const GOAL = '#ffd24a';
const INK = '#1b1f3b';
const WOOD = '#b0752a';
const SNAKE_COLORS = ['#2e9e5b', '#d9483b', '#8e5bd6', '#e08a1e', '#2a8fc9', '#c2408f'];

export interface ClimbBoard {
  group: THREE.Group;
  /** Half the width and half the depth of what has to fit on screen. */
  reach: { x: number; z: number };
  /** How large a pawn is drawn on a square, and while it waits to start. */
  pawnScale: number;
  waitScale: number;
  /** How far from the middle of a square the pawns that share it stand. */
  fan: number;
  /** Where the die lies. */
  dice: THREE.Vector3;
  /** Where a pawn stands on a square, numbered from 1. */
  square(n: number): THREE.Vector3;
  /** Where a pawn waits for its first roll: the `place`th of those playing. */
  wait(place: number): THREE.Vector3;
  /** The way a pawn travels from a square that sends it somewhere: down the snake, or up the ladder. */
  path(from: number): THREE.Curve<THREE.Vector3> | null;
  /** Paint the numbers for a board drawn `stretch` times taller than true, so that the digits keep their shape. */
  paint(stretch: number): void;
  dispose(): void;
}

export function buildClimb(track: Track): ClimbBoard {
  const { cols, rows } = track;
  const last = lastSquare(track);
  const cell = GRID / cols;
  const gridDepth = cell * rows;
  const depth = gridDepth + STRIP;
  /** The edge of the first row nearest the player. */
  const front = depth / 2 - STRIP;
  const stripZ = front + STRIP / 2;

  const centre = (n: number): { x: number; z: number } => {
    const row = Math.floor((n - 1) / cols);
    const along = (n - 1) % cols;
    // The numbers run left to right on the first row, back again on the next, and so on up.
    const col = row % 2 === 0 ? along : cols - 1 - along;
    return { x: -GRID / 2 + (col + 0.5) * cell, z: front - (row + 0.5) * cell };
  };
  const at = (n: number, y: number) => new THREE.Vector3(centre(n).x, y, centre(n).z);

  const group = new THREE.Group();
  const mat = (color: string, roughness = 0.55, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const add = (
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    position: THREE.Vector3,
    cast = false,
    parent: THREE.Object3D = group,
  ) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.copy(position);
    mesh.receiveShadow = true;
    mesh.castShadow = cast;
    parent.add(mesh);
    return mesh;
  };

  add(new RoundedBoxGeometry(GRID + 2, 0.9, depth + 2, 6, 0.45), mat('#151a3a', 0.35, 0.3), new THREE.Vector3(0, -0.46, 0), true);
  add(new RoundedBoxGeometry(GRID + 0.5, 0.1, depth + 0.5, 2, 0.05), mat('#0d1128', 0.8), new THREE.Vector3(0, -0.04, 0));
  add(
    new RoundedBoxGeometry(GRID - 0.1, STRIP_TOP, STRIP - 0.25, 3, 0.04),
    mat('#232a55', 0.6),
    new THREE.Vector3(0, STRIP_TOP / 2, stripZ + 0.05),
  );

  const ups = new Set(track.ladders.map(([from]) => from));
  const downs = new Set(track.snakes.map(([from]) => from));
  const tileGeo = new RoundedBoxGeometry(cell * 0.95, TILE_TOP, cell * 0.95, 3, 0.05);
  const tones = { ivory: mat(IVORY, 0.5), pale: mat(PALE, 0.5), up: mat(UP, 0.5), down: mat(DOWN, 0.5), goal: mat(GOAL, 0.35) };
  for (let n = 1; n <= last; n++) {
    const row = Math.floor((n - 1) / cols);
    const tone =
      n === last ? tones.goal : ups.has(n) ? tones.up : downs.has(n) ? tones.down : (row + ((n - 1) % cols)) % 2 ? tones.pale : tones.ivory;
    add(tileGeo, tone, at(n, TILE_TOP / 2));
  }

  // The numbers are one picture laid over all the squares: one texture and one mesh, whatever the size of the board.
  const canvas = document.createElement('canvas');
  canvas.width = PAINT;
  canvas.height = Math.round((PAINT * rows) / cols);
  const numbers = new THREE.CanvasTexture(canvas);
  numbers.colorSpace = THREE.SRGBColorSpace;
  numbers.anisotropy = 4;
  const sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(GRID, gridDepth),
    new THREE.MeshBasicMaterial({ map: numbers, transparent: true, depthWrite: false }),
  );
  sheet.rotation.x = -Math.PI / 2;
  sheet.position.set(0, TILE_TOP + 0.004, front - gridDepth / 2);
  group.add(sheet);

  let painted = 0;
  const paint = (stretch: number): void => {
    if (Math.abs(stretch - painted) < 0.01) return;
    painted = stretch;
    const g = canvas.getContext('2d');
    if (!g) return;
    const px = PAINT / cols;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let n = 1; n <= last; n++) {
      const { x, z } = centre(n);
      const big = n === last;
      g.save();
      // The far edge of the board is the top of the picture. Each number sits in the far left corner of its square,
      // clear of the pawn that stands in the middle; the last square has its number large and in the middle.
      g.translate(
        ((x + GRID / 2) / GRID) * PAINT + (big ? 0 : -0.24 * px),
        ((front - z) / gridDepth) * -canvas.height + canvas.height + (big ? 0 : -0.26 * px),
      );
      g.scale(1, 1 / stretch);
      g.font = `800 ${Math.round(px * (big ? 0.42 : 0.3))}px system-ui, "Segoe UI", Roboto, sans-serif`;
      g.fillStyle = INK;
      g.globalAlpha = big ? 0.9 : 0.72;
      g.fillText(String(n), 0, 0);
      g.restore();
    }
    numbers.needsUpdate = true;
  };

  const paths = new Map<number, THREE.Curve<THREE.Vector3>>();

  // ---------------------------------------------------------------- ladders
  const wood = mat(WOOD, 0.6);
  const half = cell * 0.2;
  for (const [from, to] of track.ladders) {
    const a = at(from, 0);
    const b = at(to, 0);
    const run = b.clone().sub(a);
    const length = run.length() - cell * 0.3;
    const ladder = new THREE.Group();
    ladder.position
      .copy(a)
      .lerp(b, 0.5)
      .setY(TILE_TOP + 0.09);
    // Turned so that the ladder's own length runs from foot to top.
    ladder.rotation.y = Math.atan2(run.x, run.z);
    const rail = new THREE.BoxGeometry(cell * 0.07, 0.1, length);
    add(rail, wood, new THREE.Vector3(-half, 0, 0), true, ladder);
    add(rail, wood, new THREE.Vector3(half, 0, 0), true, ladder);
    const rungs = Math.max(2, Math.round(length / (cell * 0.42)));
    const rung = new THREE.BoxGeometry(half * 2, 0.07, cell * 0.06);
    for (let k = 0; k < rungs; k++) add(rung, wood, new THREE.Vector3(0, 0, -length / 2 + ((k + 0.5) * length) / rungs), true, ladder);
    group.add(ladder);
    paths.set(from, new THREE.LineCurve3(a.clone().setY(TILE_TOP), b.clone().setY(TILE_TOP)));
  }

  // ----------------------------------------------------------------- snakes
  const radius = cell * 0.14;
  const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 });
  const black = new THREE.MeshStandardMaterial({ color: '#111111', roughness: 0.3 });
  const red = new THREE.MeshStandardMaterial({ color: '#e5383b', roughness: 0.5 });
  const ball = new THREE.SphereGeometry(1, 20, 14);
  track.snakes.forEach(([from, to], index) => {
    const head = at(from, 0);
    const tail = at(to, 0);
    const run = tail.clone().sub(head);
    const length = run.length();
    const side = new THREE.Vector3(-run.z, 0, run.x).normalize();
    // The body swings from side to side, more often the longer it is, and to the other side for every second snake.
    const waves = Math.max(2, Math.round(length / (cell * 1.7)));
    const swing = cell * 0.3 * (index % 2 ? -1 : 1);
    const points = Array.from({ length: 33 }, (_, i) => {
      const t = i / 32;
      return head
        .clone()
        .addScaledVector(run, t)
        .addScaledVector(side, Math.sin(t * Math.PI * waves) * swing);
    });
    const curve = new THREE.CatmullRomCurve3(points);
    paths.set(from, curve);

    const rings = 72;
    const around = 10;
    const body = new THREE.TubeGeometry(curve, rings, radius, around, false);
    const position = body.attributes.position;
    const tint = new Float32Array(position.count * 3);
    const base = new THREE.Color(SNAKE_COLORS[index % SNAKE_COLORS.length]);
    const dark = base.clone().multiplyScalar(0.62);
    const centreOf = new THREE.Vector3();
    const offset = new THREE.Vector3();
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      // Thick behind the head, thinning to the tip of the tail, and a little flat, as a snake lying on a table is.
      const thin = 1 - 0.72 * t ** 1.4;
      curve.getPointAt(t, centreOf);
      const band = Math.floor((t * length) / (cell * 0.3)) % 2 ? dark : base;
      for (let j = 0; j <= around; j++) {
        const v = i * (around + 1) + j;
        offset.fromBufferAttribute(position, v).sub(centreOf).multiplyScalar(thin);
        position.setXYZ(v, centreOf.x + offset.x, TILE_TOP + radius * thin * 0.75 + offset.y * 0.75, centreOf.z + offset.z);
        tint.set([band.r, band.g, band.b], v * 3);
      }
    }
    body.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    body.computeVertexNormals();
    add(body, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }), new THREE.Vector3(), true);

    // The head lies on the square that sends a pawn down, looking away from its own body.
    const forward = points[0].clone().sub(points[1]).normalize();
    const face = new THREE.Group();
    face.position
      .copy(head)
      .addScaledVector(forward, radius * 0.5)
      .setY(TILE_TOP + radius * 0.85);
    face.rotation.y = Math.atan2(forward.x, forward.z);
    const skull = add(ball, mat(SNAKE_COLORS[index % SNAKE_COLORS.length], 0.4), new THREE.Vector3(), true, face);
    skull.scale.set(radius * 1.5, radius * 1.05, radius * 2);
    for (const x of [-1, 1]) {
      const eye = add(ball, white, new THREE.Vector3(x * radius * 0.8, radius * 0.75, radius * 0.9), false, face);
      eye.scale.setScalar(radius * 0.42);
      const pupil = add(ball, black, new THREE.Vector3(x * radius * 0.86, radius * 0.95, radius * 1.12), false, face);
      pupil.scale.setScalar(radius * 0.2);
    }
    add(new THREE.BoxGeometry(radius * 0.3, 0.03, radius * 1.3), red, new THREE.Vector3(0, -radius * 0.2, radius * 2.4), false, face);
    group.add(face);
  });

  const pawnScale = Math.min(1.9, cell / 1.05);
  return {
    group,
    reach: { x: GRID / 2 + 0.35, z: depth / 2 + 0.35 },
    pawnScale,
    waitScale: Math.min(pawnScale, 1.3),
    fan: cell * 0.22,
    dice: new THREE.Vector3(GRID / 2 - 1.1, 0.7, stripZ),
    square: (n) => at(Math.min(Math.max(n, 1), last), TILE_TOP),
    wait: (place) => new THREE.Vector3(-GRID / 2 + 1 + place * 1.2, STRIP_TOP, stripZ),
    path: (from) => paths.get(from) ?? null,
    paint,
    dispose: () => numbers.dispose(),
  };
}
