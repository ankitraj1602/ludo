// The Snakes & Ladders board: squares, numbers, drawings, ladders and snakes,
// and where a pawn stands on it. It builds and measures, and moves the few
// things that move by themselves; scene.ts shows it and moves the pawns, with
// the same camera, light, dice and pawns as the Ludo board.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { lastSquare, type Track } from '../engine/snakes';
import { type ArtId, artOf, picture } from './art';
import { CLIMB_LOOK, frame, mat, TRIM_HEIGHT, TRIM_REACH, TRIM_Y } from './dress';

/** Width of the grid of squares, in the units of the Ludo board, so that both fill the screen alike. */
const GRID = 15;
/** Depth of the strip in front of the first row, where pawns wait for their first roll and the die lies. */
const STRIP = 1.9;
/** Height of the top of a square, and of the strip, above the ground. */
const TILE_TOP = 0.14;
const STRIP_TOP = 0.1;
/** Pixels across one square of the picture that the numbers and drawings are painted on, and the most the whole picture may be across. */
const SQUARE_PX = 160;
const MOST_PX = 2048;
/** How long squares stay lit after glow(), and how long a drawing takes to jump up and fade, in seconds. */
const GLOW_S = 2.6;
const POP_S = 1.15;
const STIR_S = 0.55;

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
  /** Paint the numbers and drawings for a board drawn `stretch` times taller than true, so that they keep their shape. */
  paint(stretch: number): void;
  /** The square that holds a point of the board, or 0 if none does. */
  squareAt(x: number, z: number): number;
  /** The drawing on a square, if it has one. */
  art(square: number): ArtId | undefined;
  /** Light these squares up for a moment. */
  glow(squares: number[]): void;
  /** A pawn has come to rest on a square: its drawing jumps up, and a snake or ladder that starts there stirs. */
  land(square: number): void;
  /** Move what moves by itself: called for every frame, with the time in seconds and how much taller than true the board is drawn. */
  tick(seconds: number, stretch: number): void;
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
  const { base, floor, trim, square } = frame(CLIMB_LOOK);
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

  add(new RoundedBoxGeometry(GRID + 2, 0.9, depth + 2, 6, 0.45), base, new THREE.Vector3(0, -0.46, 0), true);
  add(
    new RoundedBoxGeometry(GRID + 0.5 + 2 * TRIM_REACH, TRIM_HEIGHT, depth + 0.5 + 2 * TRIM_REACH, 2, 0.05),
    trim,
    new THREE.Vector3(0, TRIM_Y, 0),
  );
  add(new RoundedBoxGeometry(GRID + 0.5, 0.1, depth + 0.5, 2, 0.05), floor, new THREE.Vector3(0, -0.04, 0));
  add(
    new RoundedBoxGeometry(GRID - 0.1, STRIP_TOP, STRIP - 0.25, 3, 0.04),
    // The strip the pawns wait on: the floor, a shade nearer to the light.
    mat(`#${floor.color.clone().lerp(new THREE.Color('#ffffff'), 0.14).getHexString()}`, 0.6),
    new THREE.Vector3(0, STRIP_TOP / 2, stripZ + 0.05),
  );

  const ups = new Set(track.ladders.map(([from]) => from));
  const downs = new Set(track.snakes.map(([from]) => from));
  const tileGeo = new RoundedBoxGeometry(cell * 0.95, TILE_TOP, cell * 0.95, 3, 0.05);
  const tones = { ivory: mat(square, 0.5), pale: mat(PALE, 0.5), up: mat(UP, 0.5), down: mat(DOWN, 0.5), goal: mat(GOAL, 0.35) };
  for (let n = 1; n <= last; n++) {
    const row = Math.floor((n - 1) / cols);
    const tone =
      n === last ? tones.goal : ups.has(n) ? tones.up : downs.has(n) ? tones.down : (row + ((n - 1) % cols)) % 2 ? tones.pale : tones.ivory;
    add(tileGeo, tone, at(n, TILE_TOP / 2));
  }

  // The numbers and drawings are one picture laid over all the squares: one texture and one mesh, whatever the size of the board.
  const art = artOf(track);
  const drawn = new Map<ArtId, HTMLImageElement>();
  const px = Math.min(SQUARE_PX, Math.floor(MOST_PX / Math.max(cols, rows)));
  const canvas = document.createElement('canvas');
  canvas.width = px * cols;
  canvas.height = px * rows;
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
  let gone = false;
  const repaint = (stretch: number): void => {
    painted = stretch;
    const g = canvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const half = px * 0.45;
    for (let n = 1; n <= last; n++) {
      const { x, z } = centre(n);
      // The far edge of the board is the top of the picture.
      const cx = ((x + GRID / 2) / GRID) * canvas.width;
      const cy = canvas.height - ((front - z) / gridDepth) * canvas.height;
      const big = n === last;
      // Light falls on every square from its far left corner.
      const sheen = g.createLinearGradient(cx - half, cy - half, cx + half, cy + half);
      sheen.addColorStop(0, 'rgba(255,255,255,0.45)');
      sheen.addColorStop(0.55, 'rgba(255,255,255,0)');
      sheen.addColorStop(1, 'rgba(27,31,59,0.1)');
      g.fillStyle = sheen;
      g.fillRect(cx - half, cy - half, half * 2, half * 2);

      const id = art.get(n);
      const image = id && drawn.get(id);
      if (image) {
        // The drawing sits in the near right of its square, leaving the far left corner to the number. On a board drawn
        // taller than true it is painted flatter by as much, and so keeps its shape on screen and has the number clear above it.
        const side = px * (stretch > 1.15 ? 0.86 : 0.76);
        g.drawImage(image, cx + half - side, cy + half - side / stretch, side, side / stretch);
      }

      g.save();
      // Each number sits in the far left corner of its square, clear of the pawn that stands in the middle and of the
      // drawing; the last square has its number large and in the middle.
      g.translate(cx + (big ? 0 : -0.27 * px), cy + (big ? 0 : -0.31 * px));
      g.scale(1, 1 / stretch);
      g.font = `800 ${Math.round(px * (big ? 0.42 : 0.27))}px system-ui, "Segoe UI", Roboto, sans-serif`;
      if (image) {
        // A pale edge round the digits, so that no drawing behind them can swallow them.
        g.lineWidth = px * 0.07;
        g.strokeStyle = 'rgba(255,255,255,0.85)';
        g.strokeText(String(n), 0, 0);
      }
      g.fillStyle = INK;
      g.globalAlpha = big ? 0.9 : 0.8;
      g.fillText(String(n), 0, 0);
      g.restore();
    }
    numbers.needsUpdate = true;
  };
  const paint = (stretch: number): void => {
    if (Math.abs(stretch - painted) >= 0.01) repaint(stretch);
  };
  // The drawings arrive a moment after the board; it is painted again once they are all here.
  void Promise.all(
    [...new Set(art.values())].map(async (id) => {
      const image = await picture(id);
      if (image) drawn.set(id, image);
    }),
  ).then(() => {
    if (!gone && painted) repaint(painted);
  });

  // ------------------------------------------------------------ what moves
  /** A snake's head or a ladder, by the square it starts on: it stirs when a pawn comes to rest there. */
  const stirring = new Map<number, { body: THREE.Object3D; size: number; since: number }>();
  const heads: { face: THREE.Group; tongue: THREE.Mesh; turn: number; phase: number }[] = [];
  let clock = 0;

  const glowMat = new THREE.MeshBasicMaterial({
    color: '#ffb81f',
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const glowGeo = new THREE.PlaneGeometry(cell * 0.95, cell * 0.95);
  glowGeo.rotateX(-Math.PI / 2);
  const glows = [0, 1].map(() => {
    const pad = new THREE.Mesh(glowGeo, glowMat);
    pad.visible = false;
    group.add(pad);
    return pad;
  });
  let glowSince = -GLOW_S;

  const popTextures = new Map<ArtId, THREE.Texture>();
  const pops = new Set<{ sprite: THREE.Sprite; since: number }>();
  const popSize = Math.max(cell * 1.5, 2.1);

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
    stirring.set(from, { body: ladder, size: 1, since: -STIR_S });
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
    // The tongue grows from the mouth, so that it can flick in and out.
    const tongueGeo = new THREE.BoxGeometry(radius * 0.3, 0.03, radius * 1.3);
    tongueGeo.translate(0, 0, radius * 0.65);
    const tongue = add(tongueGeo, red, new THREE.Vector3(0, -radius * 0.2, radius * 1.75), false, face);
    group.add(face);
    heads.push({ face, tongue, turn: face.rotation.y, phase: index * 1.9 });
    stirring.set(from, { body: face, size: 1, since: -STIR_S });
  });

  const squareAt = (x: number, z: number): number => {
    const col = Math.floor((x + GRID / 2) / cell);
    const row = Math.floor((front - z) / cell);
    if (col < 0 || col >= cols || row < 0 || row >= rows) return 0;
    return row * cols + (row % 2 === 0 ? col : cols - 1 - col) + 1;
  };

  const glow = (squares: number[]): void => {
    glows.forEach((pad, k) => {
      pad.visible = k < squares.length;
      if (pad.visible) pad.position.copy(at(squares[k], TILE_TOP + 0.012));
    });
    glowSince = clock;
  };

  const land = (square: number): void => {
    const stirred = stirring.get(square);
    if (stirred) stirred.since = clock;
    const id = art.get(square);
    const image = id && drawn.get(id);
    if (!id || !image) return;
    let map = popTextures.get(id);
    if (!map) {
      map = new THREE.Texture(image);
      map.colorSpace = THREE.SRGBColorSpace;
      map.needsUpdate = true;
      popTextures.set(id, map);
    }
    // Drawn over everything, so that the pawn standing on the square does not hide its own drawing.
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false }));
    sprite.renderOrder = 5;
    sprite.position.copy(at(square, TILE_TOP + 1.2));
    sprite.scale.setScalar(0.001);
    group.add(sprite);
    pops.add({ sprite, since: clock });
  };

  const tick = (seconds: number, stretch: number): void => {
    clock = seconds;
    for (const { face, tongue, turn, phase } of heads) {
      // A snake looks slowly from side to side, and now and then tastes the air.
      face.rotation.y = turn + Math.sin(seconds * 1.3 + phase) * 0.2;
      tongue.scale.z = 0.25 + 0.75 * Math.max(0, Math.sin(seconds * 2.6 + phase * 2)) ** 6;
    }
    for (const stirred of stirring.values()) {
      const k = (seconds - stirred.since) / STIR_S;
      const size = k >= 0 && k < 1 ? 1 + 0.28 * Math.sin(Math.PI * k) : 1;
      if (size !== stirred.size) {
        stirred.size = size;
        stirred.body.scale.setScalar(size);
      }
    }
    const lit = (seconds - glowSince) / GLOW_S;
    if (lit >= 1) for (const pad of glows) pad.visible = false;
    else glowMat.opacity = (0.5 + 0.22 * Math.sin(seconds * 9)) * Math.min(1, (1 - lit) * 4);
    for (const pop of pops) {
      const k = (seconds - pop.since) / POP_S;
      if (k >= 1) {
        group.remove(pop.sprite);
        pop.sprite.material.dispose();
        pops.delete(pop);
        continue;
      }
      // Out with a bounce, up a little, and away.
      const out = Math.min(1, k / 0.22);
      const size = popSize * (1 - (1 - out) ** 3) * (1 + 0.12 * Math.sin(Math.PI * Math.min(1, k / 0.45)));
      pop.sprite.scale.set(size, size / stretch, 1);
      pop.sprite.position.y = TILE_TOP + 1.2 + k * 0.7;
      pop.sprite.material.opacity = Math.min(1, (1 - k) / 0.3);
    }
  };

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
    squareAt,
    art: (square) => art.get(square),
    glow,
    land,
    tick,
    dispose: () => {
      gone = true;
      numbers.dispose();
      for (const map of popTextures.values()) map.dispose();
      for (const pop of pops) pop.sprite.material.dispose();
    },
  };
}
