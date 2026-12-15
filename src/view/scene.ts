// The 3D board: geometry, tokens, dice, animation and picking.
// It only draws what it is told; all game logic lives in src/engine.
//
// It shows either game. The Ludo board is built here; the Snakes & Ladders
// board is built in climb.ts and shown with the same camera, light, dice and
// pawns, of which each player then has one.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { type Arms, absIndex, LAYOUT, type Layout, type Point, spot, startSeat, TOKENS } from '../engine/board';
import { isBlocked, isOut, isShielded, MAX_PLAYERS, type PowerKind } from '../engine/game';
import { type AnyEvent, type AnyState, isSnakes } from '../engine/play';
import { type SnakesEvent, type SnakesState, TRACKS, type TrackId } from '../engine/snakes';
import { onTheme, table } from '../theme';
import { sfx } from './audio';
import { buildClimb, type ClimbBoard } from './climb';
import { frame, mat, TRIM_HEIGHT, TRIM_REACH, TRIM_Y } from './dress';
import { beam, confetti, crownGeometry, ripple, type Stage } from './party';

/** The four colours of a real Ludo board, round the table as they are on one, and two more for five and six players. */
export const SEAT_COLORS = ['#ea0410', '#00a136', '#ffd800', '#0b55ff', '#ff5cc0', '#8a35e0'];
export const POWER_COLORS: Record<PowerKind, string> = { shield: '#4cc9ff', dash: '#ff8a1f', reroll: '#d16bff' };

/** How far the camera leans back from straight overhead, in radians: less on a tall screen, where every row of pixels counts. */
const TILT_TALL = 0.26;
const TILT_WIDE = 0.45;
/** From this width-to-height ratio up, the player panels sit beside the board instead of above and below it. */
export const SIDE_LAYOUT_ASPECT = 1.5;
/**
 * Half-width of the playing surface (four arms) or its radius (six arms). The
 * board is fitted to this; the dark rim beyond it may run off the screen.
 */
const SURFACE: Record<Arms, number> = { 4: 7.62, 6: 9.5 };
/** The seat on which a gold star would not be seen. */
const YELLOW = 2;
/** A tap this close to a token, in CSS pixels, picks it: the nearest, if there are several. */
const TAP_RADIUS = 40;
/** A tap between two tokens, nearer to the one than to the other by less than this, is not taken as a choice. */
const TAP_DOUBT = 10;
/**
 * A phone screen is far taller than a square board. So in a game the board is
 * drawn taller than its true shape, to fill the height it is given, up to this
 * many times. That fills an ordinary phone (9:19.5 to 9:20). A narrower screen,
 * such as the cover of a folding phone, stops here and leaves the rest empty:
 * stretched any further, the board stops looking like a Ludo board.
 */
const TALLEST = 1.9;
/** How much larger the pieces are on a board drawn as tall as it goes. The squares grow taller there, and the pieces with them. */
const PIECE_GROWTH = 0.32;
/** The board takes its taller shape over the last part of its turn towards the player, in radians. */
const STRETCH_WITHIN = 0.2;
const ORIGIN = new THREE.Vector3();
/** The colour of the yard of a player who has left. */
const LEFT_COLOR = '#565869';
/** Working matrices for the frame loop, so that it allocates nothing. */
const SQUEEZE = new THREE.Matrix4();
const TURN = new THREE.Matrix4();
/** How far the idle board behind the menus turns to either side, in radians. */
const MENU_SWAY = 0.12;

/** A rectangle on screen, in CSS pixels from the top-left corner. */
export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
const ALL_SEATS = Array.from({ length: MAX_PLAYERS }, (_, seat) => seat);
const inYard = (): number[] => new Array<number>(TOKENS).fill(-1);

// Rotation that turns each die value face-up. Faces are +x 3, -x 4, +y 1, -y 6, +z 2, -z 5.
const DIE_FACES = [3, 4, 1, 6, 2, 5];
const DIE_UP: Record<number, [number, number, number]> = {
  1: [0, 0, 0],
  2: [-Math.PI / 2, 0, 0],
  3: [0, 0, Math.PI / 2],
  4: [0, 0, -Math.PI / 2],
  5: [Math.PI / 2, 0, 0],
  6: [Math.PI, 0, 0],
};

const W = (p: Point, y = 0) => new THREE.Vector3(p.x, y, p.z);
/** How much larger a token looks while the finger is on it. */
const LIFTED = 1.4;
/** The size of a piece that is home, where four of them stand in a row. */
const HOME_SIZE = 0.9;
/** And of one that waits in its yard, where there is room to be large. */
const YARD_SIZE: Record<Arms, number> = { 4: 1.4, 6: 1.1 };
const groundY = (L: Layout, pos: number) => (pos < 0 ? 0.27 : pos === L.home ? 0.2 : 0.14);
const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const easeOut = (k: number) => 1 - (1 - k) ** 3;
const linear = (k: number) => k;

interface Tween {
  start: number;
  dur: number;
  fn: (k: number) => void;
  ease: (k: number) => number;
  done: () => void;
}

interface Slot {
  at: THREE.Vector3;
  scale: number;
}

export class BoardView {
  /** Called when the player taps the dice while it is active. */
  onDice: (() => void) | null = null;
  /** Called when the player taps a token that is currently pickable. */
  onToken: ((seat: number, token: number) => void) | null = null;
  /** Animation speed multiplier. */
  speed = 1;
  /** Called whenever the board has been re-fitted to the screen, with the space it now covers. */
  onFit: ((board: ScreenRect) => void) | null = null;
  /**
   * Snakes & Ladders: called with the number of a square that is tapped while there is nothing to roll,
   * and whether the tap was in the upper half of the screen.
   */
  onSquare: ((square: number, high: boolean) => void) | null = null;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  // It is never near the board, and leaving out what is near keeps the thin layers of the board apart in the depths it can tell.
  private camera = new THREE.PerspectiveCamera(36, 1, 2, 200);
  private tweens = new Set<Tween>();

  private layout: Layout = LAYOUT[4];
  /** Which board is built: a Ludo board by its arms, or a Snakes & Ladders board by its name. */
  private built: Arms | TrackId = 4;
  /** The Snakes & Ladders board on show, or null while the board is a Ludo one. */
  private climb: ClimbBoard | null = null;
  private board = new THREE.Group();
  private tokens: THREE.Group[][] = [];
  private pos: number[][] = ALL_SEATS.map(inYard);
  private active = new Set<number>([0, 1, 2, 3]);
  private pickable = new Map<string, THREE.Group>();
  /** How many squares a token that is picked will go. */
  private steps = 0;
  /** The token under the finger, which is lifted and shows where it would land. It goes there when the finger is raised. */
  private aimed: THREE.Group | null = null;
  /** A tap fell between two tokens: the one that is lifted, waiting for a second tap to say that it was meant. */
  private unsure = false;
  /** A finger is down on the board, and the token nearest to it is the one that is lifted. */
  private following = false;
  /** The mark on the square where the token under the finger would land. */
  private landing!: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  /** A gold star on the place in the yard of each token that is home, by seat. */
  private homeStars: THREE.Mesh[][] = [];
  /** The size of a piece for the shape the board is drawn in. */
  private piece = 1;
  private yardMats: THREE.MeshStandardMaterial[] = [];
  /** The pieces' own material, one for each seat: its gloss belongs to the look. */
  private bodyMats: THREE.MeshPhysicalMaterial[] = [];
  private skyLight = new THREE.HemisphereLight(0xffffff, 0x2a2550, 0.45);
  private tiles = new Map<number, THREE.Group>();
  private tileIcons = new Map<PowerKind, THREE.Texture>();

  private dice!: THREE.Mesh;
  private diceSeat = 0;
  private diceActive = false;
  private turnSeat = -1;

  private azimuth = 0;
  private azimuthTarget = 0;
  private distance = 40;
  private tilt = TILT_WIDE;
  /** Space the board leaves free for the player panels when they sit above and below it. */
  private insets = { top: 0, bottom: 0 };
  /**
   * The fit worked out by resize(): how much taller than true the board is to be
   * drawn, and the middle of the board (before stretching) and of its window,
   * as heights in normalised device coordinates.
   */
  private fit = { stretch: 1, board: 0, window: 0 };
  /** The stretch the camera is set up for at the moment; NaN when it has to be set up again. */
  private stretched = NaN;
  /** Undoes the stretch for a single object, so that pieces keep their true shape on the taller board. */
  private unstretch = new THREE.Matrix4();
  private menuMode = true;
  /** A screen covers the table completely. */
  private resting = false;
  private shake = 0;
  private lastFrame = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Neutral keeps the seat colours saturated; filmic curves wash them out to pastel.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.9;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.4;

    this.scene.add(this.skyLight);
    const sun = new THREE.DirectionalLight(0xfff4e0, 1.9);
    sun.position.set(7, 16, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -12;
    sc.right = sc.top = 12;
    sc.near = 1;
    sc.far = 40;
    sun.shadow.bias = -0.0004;
    sun.shadow.radius = 4;
    this.scene.add(sun);

    this.scene.add(this.board);
    this.buildBoard();
    this.buildTokens();
    this.buildDice();
    this.landing = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.46, 40),
      new THREE.MeshBasicMaterial({ transparent: true, depthTest: false }),
    );
    this.landing.rotation.x = -Math.PI / 2;
    this.landing.renderOrder = 2;
    this.landing.visible = false;
    this.keepShape(this.landing);
    this.scene.add(this.landing);
    this.placeAll();
    this.dress();
    onTheme(() => {
      this.dress();
      this.setBoard(this.built, true);
    });

    canvas.addEventListener('pointerdown', (e) => this.handlePointer(e));
    canvas.addEventListener('pointermove', (e) => {
      if (this.following) this.aim(this.under(e).token);
    });
    canvas.addEventListener('pointerup', (e) => this.choose(e));
    canvas.addEventListener('pointercancel', () => {
      this.following = false;
      this.aim(null);
    });
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      // A hidden tab gets no animation frames; finish everything so the game never stalls.
      if (document.hidden) this.flushTweens();
    });
    this.resize();
    this.renderer.setAnimationLoop((now) => this.frame(now));
    // Browsers stop delivering frames to covered or background windows without
    // always reporting the page as hidden. Animations gate the game flow, so a
    // timer keeps them advancing whenever frames dry up.
    setInterval(() => {
      const now = performance.now();
      if (now - this.lastFrame > 300) this.stepTweens(now);
    }, 150);
  }

  // ---------------------------------------------------------------- building

  /** Put another board on the table: the four-arm or the six-arm Ludo board, or one for Snakes & Ladders. */
  private setBoard(want: Arms | TrackId, again = false): void {
    if (this.built === want && !again) return;
    this.built = want;
    const stale = new Set<THREE.BufferGeometry>();
    this.board.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        stale.add(node.geometry);
        (node.material as THREE.Material).dispose();
      }
    });
    for (const geo of stale) geo.dispose();
    this.board.clear();
    this.climb?.dispose();
    this.climb = null;
    this.yardMats = [];
    this.homeStars = [];
    for (const row of this.tokens) for (const t of row) t.userData.ring.visible = false;
    if (typeof want === 'number') {
      this.layout = LAYOUT[want];
      this.buildBoard();
    } else {
      // Whatever is worked out from the Ludo layout while this board is up is worked out for a square board.
      this.layout = LAYOUT[4];
      this.climb = buildClimb(TRACKS[want]);
      this.climb.paint(this.fit.stretch);
      this.board.add(this.climb.group);
    }
  }

  /** Light the table and polish the pieces as the chosen look has them. The board itself is built in it. */
  private dress(): void {
    const look = table();
    this.skyLight.color.set(look.sky);
    this.skyLight.groundColor.set(look.ground);
    for (const body of this.bodyMats) {
      body.clearcoat = look.gloss;
      body.roughness = 0.5 - 0.22 * look.gloss;
    }
  }

  private buildBoard(): void {
    const L = this.layout;
    const { base, floor, trim, square } = frame();
    const round = L.arms === 6;
    const add = (geo: THREE.BufferGeometry, material: THREE.Material, at: THREE.Vector3, turn = 0, cast = false) => {
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.copy(at);
      mesh.rotation.y = -turn;
      mesh.receiveShadow = true;
      mesh.castShadow = cast;
      this.board.add(mesh);
      return mesh;
    };

    if (round) {
      add(new THREE.CylinderGeometry(L.extent + 0.45, L.extent + 0.45, 0.9, 72), base, new THREE.Vector3(0, -0.46, 0), 0, true);
      add(
        new THREE.CylinderGeometry(L.extent - 0.3 + TRIM_REACH, L.extent - 0.3 + TRIM_REACH, TRIM_HEIGHT, 72),
        trim,
        new THREE.Vector3(0, TRIM_Y, 0),
      );
      add(new THREE.CylinderGeometry(L.extent - 0.3, L.extent - 0.3, 0.1, 72), floor, new THREE.Vector3(0, -0.04, 0));
    } else {
      add(new RoundedBoxGeometry(17, 0.9, 17, 6, 0.45), base, new THREE.Vector3(0, -0.46, 0), 0, true);
      add(
        new RoundedBoxGeometry(15.5 + 2 * TRIM_REACH, TRIM_HEIGHT, 15.5 + 2 * TRIM_REACH, 2, 0.05),
        trim,
        new THREE.Vector3(0, TRIM_Y, 0),
      );
      add(new RoundedBoxGeometry(15.5, 0.1, 15.5, 2, 0.05), floor, new THREE.Vector3(0, -0.04, 0));
    }

    const tileGeo = new RoundedBoxGeometry(0.92, 0.14, 0.92, 3, 0.05);
    const ivory = mat(square, 0.5);
    const seatMats = SEAT_COLORS.map((c) => mat(c, 0.4));
    const starGeo = starGeometry(0.34, 0.15);
    const darkStar = new THREE.MeshStandardMaterial({ color: '#b9b2a2', roughness: 0.6 });
    const lightStar = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4, transparent: true, opacity: 0.85 });

    L.track.forEach((square, abs) => {
      const seat = startSeat(abs);
      add(tileGeo, seat >= 0 ? seatMats[seat] : ivory, W(square, 0.07), square.angle);
      if (L.safe.has(abs)) add(starGeo, seat >= 0 ? lightStar : darkStar, W(square, 0.146));
    });
    for (const [seat, squares] of L.column.entries())
      for (const square of squares) add(tileGeo, seatMats[seat], W(square, 0.07), square.angle);

    const yardGeo = round ? new THREE.CylinderGeometry(2.05, 2.05, 0.2, 48) : new RoundedBoxGeometry(5.72, 0.2, 5.72, 4, 0.1);
    const panelGeo = round ? new THREE.CylinderGeometry(1.64, 1.64, 0.05, 48) : new RoundedBoxGeometry(4.5, 0.05, 4.5, 3, 0.02);
    const padGeo = new THREE.CylinderGeometry(round ? 0.56 : 0.78, round ? 0.56 : 0.78, 0.04, 48);
    this.yardMats = [];
    this.homeStars = [];
    const homeStar = starGeometry(0.46, 0.2);
    const gold = new THREE.MeshStandardMaterial({ color: '#ffc21a', roughness: 0.25, emissive: '#ff9d00', emissiveIntensity: 0.35 });
    const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 });
    for (let seat = 0; seat < L.arms; seat++) {
      const yardMat = new THREE.MeshStandardMaterial({
        color: SEAT_COLORS[seat],
        roughness: 0.4,
        emissive: SEAT_COLORS[seat],
        emissiveIntensity: 0,
      });
      this.yardMats.push(yardMat);
      add(yardGeo, yardMat, W(L.yard[seat], 0.1));
      add(panelGeo, ivory, W(L.yard[seat], 0.215));
      for (const pad of L.pads[seat]) this.keepShape(add(padGeo, seatMats[seat], W(pad, 0.25)));
      this.homeStars.push(
        L.pads[seat].map((pad) => {
          const star = add(homeStar, seat === YELLOW ? white : gold, W(pad, 0.285));
          star.visible = false;
          this.keepShape(star);
          return star;
        }),
      );

      // Centre triangle for this seat's finished tokens.
      const [a, b, c] = L.wedge[seat];
      const shape = new THREE.Shape();
      shape.moveTo(a.x, a.z);
      shape.lineTo(b.x, b.z);
      shape.lineTo(c.x, c.z);
      const tri = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
      tri.rotateX(Math.PI / 2);
      add(tri, seatMats[seat], new THREE.Vector3(0, 0.2, 0));
    }
  }

  private buildTokens(): void {
    const profile: THREE.Vector2[] = [
      [0, 0],
      [0.36, 0],
      [0.38, 0.05],
      [0.34, 0.12],
      [0.21, 0.2],
      [0.15, 0.42],
      [0.12, 0.54],
      [0.2, 0.6],
      [0.13, 0.65],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    for (let a = -55; a <= 90; a += 12) {
      const rad = (a * Math.PI) / 180;
      profile.push(new THREE.Vector2(Math.max(0.2 * Math.cos(rad), 0.001), 0.82 + 0.2 * Math.sin(rad)));
    }
    const bodyGeo = new THREE.LatheGeometry(profile, 36);
    const ringGeo = new THREE.TorusGeometry(0.46, 0.05, 10, 40);
    const lockGeo = new THREE.TorusGeometry(0.4, 0.035, 8, 36);
    // A white foot under every piece, so that a red one is seen on a red square.
    const footGeo = new THREE.CylinderGeometry(0.43, 0.45, 0.05, 36);
    const footMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
    const crownGeo = crownGeometry();
    const crownMat = new THREE.MeshStandardMaterial({
      color: '#ffc21a',
      roughness: 0.25,
      metalness: 0.3,
      emissive: '#ff9d00',
      emissiveIntensity: 0.4,
      side: THREE.DoubleSide,
    });
    const lockMat = new THREE.MeshBasicMaterial({ color: '#ffd24a' });
    const bubbleGeo = new THREE.SphereGeometry(0.62, 24, 16);
    const bubbleMat = new THREE.MeshStandardMaterial({
      color: POWER_COLORS.shield,
      transparent: true,
      opacity: 0.28,
      roughness: 0.1,
      depthWrite: false,
      emissive: POWER_COLORS.shield,
      emissiveIntensity: 0.5,
    });

    for (const seat of ALL_SEATS) {
      const bodyMat = new THREE.MeshPhysicalMaterial({
        color: SEAT_COLORS[seat],
        roughness: 0.28,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
      });
      this.bodyMats.push(bodyMat);
      const ringMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      const row: THREE.Group[] = [];
      for (let i = 0; i < TOKENS; i++) {
        const group = new THREE.Group();
        const body = new THREE.Mesh(bodyGeo, bodyMat);
        body.castShadow = true;
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.04;
        ring.visible = false;
        const bubble = new THREE.Mesh(bubbleGeo, bubbleMat);
        bubble.position.y = 0.5;
        bubble.visible = false;
        // Gold band shown while the token stands in a block.
        const lock = new THREE.Mesh(lockGeo, lockMat);
        lock.rotation.x = Math.PI / 2;
        lock.position.y = 0.03;
        lock.visible = false;
        const foot = new THREE.Mesh(footGeo, footMat);
        foot.position.y = 0.01;
        foot.receiveShadow = true;
        const crown = new THREE.Mesh(crownGeo, crownMat);
        crown.position.y = 1.06;
        crown.visible = false;
        group.add(body, foot, ring, bubble, lock, crown);
        group.userData = { seat, token: i, ring, bubble, lock, crown };
        this.keepShape(group);
        this.scene.add(group);
        row.push(group);
      }
      this.tokens.push(row);
    }
  }

  private buildDice(): void {
    const mats = DIE_FACES.map((value) => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      g.fillStyle = '#fffdf7';
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = value === 1 || value === 6 ? '#e5383b' : '#1b1f3b';
      const dots: Record<number, [number, number][]> = {
        1: [[1, 1]],
        2: [
          [0, 0],
          [2, 2],
        ],
        3: [
          [0, 0],
          [1, 1],
          [2, 2],
        ],
        4: [
          [0, 0],
          [2, 0],
          [0, 2],
          [2, 2],
        ],
        5: [
          [0, 0],
          [2, 0],
          [1, 1],
          [0, 2],
          [2, 2],
        ],
        6: [
          [0, 0],
          [2, 0],
          [0, 1],
          [2, 1],
          [0, 2],
          [2, 2],
        ],
      };
      for (const [x, y] of dots[value]) {
        g.beginPath();
        g.arc(32 + x * 32, 32 + y * 32, value === 1 ? 17 : 11, 0, Math.PI * 2);
        g.fill();
      }
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      return new THREE.MeshPhysicalMaterial({ map, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.2 });
    });
    this.dice = new THREE.Mesh(new RoundedBoxGeometry(1, 1, 1, 5, 0.17), mats);
    this.dice.castShadow = true;
    this.dice.userData = { dice: true };
    this.dice.position.copy(this.diceHome(0));
    this.keepShape(this.dice);
    this.scene.add(this.dice);
  }

  /**
   * Have an object drawn at its true shape where it stands, however much the
   * picture is stretched: a token stays round on a board drawn taller. The
   * object must be placed straight in the scene, not inside a turned or scaled group.
   */
  private keepShape(object: THREE.Object3D): void {
    object.updateMatrix = () => {
      object.matrix.compose(ORIGIN, object.quaternion, object.scale).premultiply(this.unstretch).setPosition(object.position);
      object.matrixWorldNeedsUpdate = true;
    };
  }

  /**
   * Set the camera up to draw the picture `stretch` times taller, with the board
   * in the middle of its window. Stretching is a scale of the picture's vertical
   * axis, the second row of the projection matrix, about the middle of the screen.
   */
  private project(stretch: number): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    // Slide the picture so the board sits in the middle of its window rather than of the screen.
    const shift = ((this.fit.window - stretch * this.fit.board) * h) / 2;
    if (Math.abs(shift) > 0.5) this.camera.setViewOffset(w, h, 0, shift / stretch, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    if (stretch !== 1) {
      const m = this.camera.projectionMatrix.elements;
      for (const i of [1, 5, 9, 13]) m[i] *= stretch;
      this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    }
    this.stretched = stretch;
  }

  private tileIcon(kind: PowerKind): THREE.Texture {
    let tex = this.tileIcons.get(kind);
    if (tex) return tex;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = POWER_COLORS[kind];
    g.beginPath();
    g.arc(64, 64, 58, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = g.strokeStyle = '#ffffff';
    g.lineWidth = 9;
    g.lineJoin = g.lineCap = 'round';
    g.beginPath();
    if (kind === 'shield') {
      g.moveTo(64, 26);
      g.lineTo(96, 38);
      g.quadraticCurveTo(96, 84, 64, 102);
      g.quadraticCurveTo(32, 84, 32, 38);
      g.closePath();
      g.fill();
    } else if (kind === 'dash') {
      g.moveTo(74, 22);
      g.lineTo(38, 70);
      g.lineTo(62, 70);
      g.lineTo(52, 106);
      g.lineTo(90, 56);
      g.lineTo(66, 56);
      g.closePath();
      g.fill();
    } else {
      g.roundRect(34, 34, 60, 60, 12);
      g.stroke();
      for (const [x, y] of [
        [50, 50],
        [78, 78],
        [64, 64],
      ]) {
        g.beginPath();
        g.arc(x, y, 6, 0, Math.PI * 2);
        g.fill();
      }
    }
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.tileIcons.set(kind, tex);
    return tex;
  }

  private addTile(abs: number, kind: PowerKind): THREE.Group {
    const group = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.4, 0.04, 32),
      new THREE.MeshStandardMaterial({ color: POWER_COLORS[kind], emissive: POWER_COLORS[kind], emissiveIntensity: 0.9 }),
    );
    disc.position.y = 0.16;
    this.keepShape(disc);
    const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tileIcon(kind), depthWrite: false }));
    icon.scale.setScalar(0.62);
    icon.position.y = 0.72;
    group.add(disc, icon);
    group.userData = { icon };
    group.position.copy(W(this.layout.track[abs]));
    this.scene.add(group);
    this.tiles.set(abs, group);
    return group;
  }

  private removeTile(abs: number): void {
    const group = this.tiles.get(abs);
    if (!group) return;
    this.tiles.delete(abs);
    this.scene.remove(group);
  }

  // ------------------------------------------------------------------ layout

  private diceHome(seat: number): THREE.Vector3 {
    if (this.climb) return this.climb.dice.clone();
    return W(this.layout.yard[seat] ?? this.layout.yard[0], 0.74);
  }

  /** Target position and size of every token, fanning out tokens that share a square. */
  private slots(): Map<THREE.Group, Slot> {
    if (this.climb) return this.climbSlots(this.climb);
    const L = this.layout;
    const out = new Map<THREE.Group, Slot>();
    const shared = new Map<string, [number, number][]>();
    for (const seat of this.active) {
      for (let i = 0; i < TOKENS; i++) {
        const p = this.pos[seat][i];
        if (p < 0 || p === L.home) {
          out.set(this.tokens[seat][i], {
            at: W(spot(L, seat, p, i), groundY(L, p)),
            scale: p < 0 ? this.piece * YARD_SIZE[L.arms] : HOME_SIZE,
          });
          continue;
        }
        const key = p <= L.lastTrack ? `t${absIndex(L, seat, p)}` : `h${seat}:${p}`;
        if (!shared.has(key)) shared.set(key, []);
        shared.get(key)!.push([seat, i]);
      }
    }
    for (const group of shared.values()) {
      group.forEach(([seat, i], k) => {
        const at = W(spot(L, seat, this.pos[seat][i], i), 0.14);
        if (group.length > 1) {
          // Two stand one behind the other as the player sees them, since that is the way the squares are long.
          const angle = (k / group.length) * Math.PI * 2 + Math.PI / 2 - this.azimuthTarget + (group.length > 2 ? Math.PI / 4 : 0);
          at.x += Math.cos(angle) * 0.24;
          at.z += Math.sin(angle) * 0.24;
        }
        out.set(this.tokens[seat][i], { at, scale: this.piece * (group.length > 2 ? 0.66 : group.length > 1 ? 0.78 : 1) });
      });
    }
    return out;
  }

  /** Snakes & Ladders: one pawn each, on its square or waiting in front of the board, with those that share a square side by side. */
  private climbSlots(climb: ClimbBoard): Map<THREE.Group, Slot> {
    const out = new Map<THREE.Group, Slot>();
    const seats = [...this.active].sort((a, b) => a - b);
    const shared = new Map<number, number[]>();
    for (const seat of seats) {
      const square = this.pos[seat][0];
      if (square <= 0) out.set(this.tokens[seat][0], { at: climb.wait(seats.indexOf(seat)), scale: climb.waitScale });
      else shared.set(square, [...(shared.get(square) ?? []), seat]);
    }
    for (const [square, group] of shared) {
      group.forEach((seat, k) => {
        const at = climb.square(square);
        if (group.length > 1) {
          const angle = (k / group.length) * Math.PI * 2 + Math.PI / 4;
          at.x += Math.cos(angle) * climb.fan;
          at.z += Math.sin(angle) * climb.fan;
        }
        out.set(this.tokens[seat][0], { at, scale: climb.pawnScale * (group.length > 3 ? 0.58 : group.length > 1 ? 0.72 : 1) });
      });
    }
    return out;
  }

  private placeAll(): void {
    this.aim(null);
    // In Snakes & Ladders each player has one pawn; the other three stay in the box.
    for (const seat of ALL_SEATS) {
      for (const [i, t] of this.tokens[seat].entries()) t.visible = this.active.has(seat) && (!this.climb || i === 0);
    }
    for (const [token, slot] of this.slots()) {
      token.position.copy(slot.at);
      token.scale.setScalar(slot.scale);
      token.rotation.set(0, 0, 0);
    }
    this.showHome();
  }

  /** Crown the tokens that are home, and put a star where each of them stood in the yard. */
  private showHome(): void {
    for (const seat of ALL_SEATS) {
      for (let i = 0; i < TOKENS; i++) {
        const home = !this.climb && this.active.has(seat) && this.pos[seat][i] === this.layout.home;
        this.tokens[seat][i].userData.crown.visible = home;
        const star = this.homeStars[seat]?.[i];
        if (star) {
          star.visible = home;
          star.scale.setScalar(1);
        }
      }
    }
  }

  private async settle(): Promise<void> {
    const moves: Promise<void>[] = [];
    for (const [token, slot] of this.slots()) {
      if (token.position.distanceToSquared(slot.at) < 1e-5 && Math.abs(token.scale.x - slot.scale) < 1e-3) continue;
      const from = token.position.clone();
      const scale = token.scale.x;
      moves.push(
        this.tween(140, (k) => {
          token.position.lerpVectors(from, slot.at, k);
          token.scale.setScalar(scale + (slot.scale - scale) * k);
        }),
      );
    }
    await Promise.all(moves);
  }

  // ------------------------------------------------------------- public API

  /** Stop drawing while a screen covers the table, or draw again. What moves on the table goes on moving, unseen. */
  rest(covered: boolean): void {
    this.resting = covered;
  }

  /** Show the idle board behind the menus, square to the screen and swaying a little. */
  showMenu(): void {
    this.menuMode = true;
    // Settle on the nearest side, so the board does not spin round when a game ends.
    this.azimuthTarget = Math.round(this.azimuth / (Math.PI / 2)) * (Math.PI / 2);
    this.turnSeat = -1;
    this.flushTweens();
    this.setBoard(4);
    this.markOut([]);
    this.active = new Set([0, 1, 2, 3]);
    this.pos = ALL_SEATS.map(inYard);
    this.setPickable(-1, []);
    this.setDiceActive(false);
    for (const abs of [...this.tiles.keys()]) this.removeTile(abs);
    for (const row of this.tokens) for (const t of row) t.userData.bubble.visible = t.userData.lock.visible = false;
    this.placeAll();
    this.resize();
  }

  /** Start showing a game from the given seat's point of view. */
  startGame(state: AnyState, viewSeat: number): void {
    this.flushTweens();
    for (const abs of [...this.tiles.keys()]) this.removeTile(abs);
    this.menuMode = false;
    this.active = new Set(state.players.map((p) => p.seat));
    // In Ludo each player looks along their own arm, with their yard to its left. A Snakes & Ladders board has
    // one right way up, with square 1 nearest the player, whoever is looking.
    this.azimuthTarget = isSnakes(state) ? 0 : -Math.PI / 2 - viewSeat * ((2 * Math.PI) / state.arms);
    this.setBoard(isSnakes(state) ? state.mode : state.arms);
    for (const star of this.homeStars.flat()) star.rotation.y = this.azimuthTarget;
    // Rotate the short way round from wherever the menu orbit left the camera.
    this.azimuth =
      this.azimuthTarget + Math.atan2(Math.sin(this.azimuth - this.azimuthTarget), Math.cos(this.azimuth - this.azimuthTarget));
    this.sync(state);
    this.resize();
  }

  /** Snap everything to match a game state exactly. */
  sync(state: AnyState): void {
    if (isSnakes(state)) return this.syncClimb(state);
    this.active = new Set(state.players.filter((p) => !isOut(state, p.seat)).map((p) => p.seat));
    this.markOut(state.out);
    for (const p of state.players) {
      this.pos[p.seat] = p.tokens.slice();
      p.tokens.forEach((_, i) => {
        const marks = this.tokens[p.seat][i].userData;
        marks.bubble.visible = isShielded(state, p, i);
        marks.lock.visible = isBlocked(state, p, i);
      });
    }
    this.placeAll();
    const wanted = new Map(state.tiles.map((t) => [t.abs, t.kind]));
    for (const abs of [...this.tiles.keys()]) if (!wanted.has(abs)) this.removeTile(abs);
    for (const [abs, kind] of wanted) if (!this.tiles.has(abs)) this.addTile(abs, kind);
    const seat = state.players[state.turn].seat;
    this.turnSeat = state.phase === 'over' ? -1 : seat;
    this.diceSeat = seat;
    this.dice.position.copy(this.diceHome(seat));
    this.dice.scale.setScalar(1);
    if (state.die) this.dice.rotation.set(...DIE_UP[state.die]);
  }

  private syncClimb(state: SnakesState): void {
    this.active = new Set(state.players.filter((p) => !state.out.includes(p.seat)).map((p) => p.seat));
    for (const p of state.players) {
      this.pos[p.seat] = [p.at, -1, -1, -1];
      for (const t of this.tokens[p.seat]) t.userData.bubble.visible = t.userData.lock.visible = false;
    }
    this.placeAll();
    const seat = state.players[state.turn].seat;
    this.turnSeat = state.phase === 'over' ? -1 : seat;
    this.diceSeat = seat;
    this.dice.position.copy(this.diceHome(seat));
    this.dice.scale.setScalar(1);
    if (state.die) this.dice.rotation.set(...DIE_UP[state.die]);
  }

  /** Grey the yards of players who have left the game; everyone else's yard has its own colour. */
  private markOut(seats: number[]): void {
    this.yardMats.forEach((m, seat) => {
      const colour = seats.includes(seat) ? LEFT_COLOR : SEAT_COLORS[seat];
      m.color.set(colour);
      m.emissive.set(colour);
    });
  }

  /** Reserve space, in CSS pixels, at the top and bottom of the screen for whatever is drawn over the board there. */
  setInsets(top: number, bottom: number): void {
    this.insets = { top, bottom };
    this.resize();
  }

  setDiceActive(on: boolean): void {
    this.diceActive = on;
    if (!on) {
      this.dice.scale.setScalar(1);
      this.dice.position.y = this.diceHome(this.diceSeat).y;
    }
  }

  /** The tokens that can be moved, and how many squares they would go. */
  setPickable(seat: number, tokens: number[], steps = 0): void {
    this.aim(null);
    this.steps = steps;
    for (const token of this.pickable.values()) {
      token.userData.ring.visible = false;
      token.position.y = token.userData.baseY;
    }
    this.pickable.clear();
    for (const i of tokens) {
      const token = this.tokens[seat][i];
      token.userData.ring.visible = true;
      token.userData.baseY = groundY(this.layout, this.pos[seat][i]);
      this.pickable.set(`${seat}:${i}`, token);
    }
  }

  /** Animate a batch of engine events, then snap to the resulting state. */
  async play(events: AnyEvent[], state: AnyState, onEvent?: (e: AnyEvent) => void): Promise<void> {
    for (const e of events) {
      onEvent?.(e);
      if (!document.hidden) await this.animate(e);
    }
    this.sync(state);
  }

  // -------------------------------------------------------------- animation

  private tween(ms: number, fn: (k: number) => void, ease: (k: number) => number = easeInOut): Promise<void> {
    if (document.hidden) {
      fn(1);
      return Promise.resolve();
    }
    return new Promise((done) => {
      this.tweens.add({ start: performance.now(), dur: ms / this.speed, fn, ease, done });
    });
  }

  private wait(ms: number): Promise<void> {
    return this.tween(ms, () => {});
  }

  private flushTweens(): void {
    for (const t of [...this.tweens]) {
      this.tweens.delete(t);
      t.fn(1);
      t.done();
    }
  }

  private async animate(e: AnyEvent): Promise<void> {
    switch (e.type) {
      case 'roll':
        return this.rollDice(e.seat, e.value);
      case 'walk':
        return this.climbWalk(e.seat, e.from, e.to);
      case 'jump':
        return this.climbJump(e);
      case 'move':
        return this.hop(e.seat, e.token, e.from, e.to, !!e.dash);
      case 'capture':
        return this.sendHome(e.seat, e.token);
      case 'home':
        return this.homecoming(e.seat, e.token);
      case 'power': {
        const token = this.tokens[e.seat][e.token];
        this.burst(token.position.clone().setY(0.6), [POWER_COLORS[e.kind], '#ffffff'], 26, 3);
        this.removeTile(e.abs);
        if (e.kind === 'shield') token.userData.bubble.visible = true;
        sfx.power();
        return this.wait(260);
      }
      case 'spawn': {
        const tile = this.addTile(e.abs, e.kind);
        return this.tween(260, (k) => tile.scale.setScalar(Math.max(k, 0.001)), easeOut);
      }
      case 'pass':
        return this.wait(520);
      case 'leave': {
        // The player's tokens shrink away and the yard goes grey.
        const mine = this.tokens[e.seat].filter((t) => t.visible);
        const sizes = mine.map((t) => t.scale.x);
        await this.tween(420, (k) => {
          for (const [i, t] of mine.entries()) t.scale.setScalar(Math.max(sizes[i] * (1 - k), 0.001));
        });
        this.active.delete(e.seat);
        for (const t of mine) t.visible = false;
        this.yardMats[e.seat]?.color.set(LEFT_COLOR);
        this.yardMats[e.seat]?.emissive.set(LEFT_COLOR);
        return this.wait(300);
      }
      case 'turn':
        this.turnSeat = e.seat;
        return e.extra ? this.wait(120) : this.moveDice(e.seat);
      case 'win':
        this.turnSeat = -1;
        sfx.win();
        // One throw of paper after another, from all over the board.
        for (let i = 0; i < 5; i++) {
          const at = new THREE.Vector3((Math.random() - 0.5) * 9, 0.6, (Math.random() - 0.5) * 9);
          confetti(this.stage, at, [...e.seats.map((s) => SEAT_COLORS[s]), '#ffffff', '#ffcf3f'], 70, 7);
          await this.wait(230);
        }
        return this.wait(700);
    }
  }

  private async moveDice(seat: number): Promise<void> {
    if (seat === this.diceSeat) return;
    if (this.climb) {
      // The die lies in one place for everybody.
      this.diceSeat = seat;
      return this.wait(120);
    }
    const from = this.dice.position.clone();
    const to = this.diceHome(seat);
    this.diceSeat = seat;
    await this.tween(300, (k) => {
      this.dice.position.lerpVectors(from, to, k);
      this.dice.position.y += Math.sin(Math.PI * k) * 1.6;
    });
  }

  private async rollDice(seat: number, value: number): Promise<void> {
    await this.moveDice(seat);
    sfx.roll();
    const [tx, ty, tz] = DIE_UP[value];
    const spin = () => Math.PI * 2 * (1 + Math.floor(Math.random() * 2)) * (Math.random() < 0.5 ? -1 : 1);
    const sx = tx + spin();
    const sy = ty + spin();
    const sz = tz + spin();
    const base = this.diceHome(seat).y;
    await this.tween(
      620,
      (k) => {
        this.dice.rotation.set(sx + (tx - sx) * k, sy + (ty - sy) * k, sz + (tz - sz) * k);
        // One tall bounce followed by a small one.
        const arc = k < 0.7 ? Math.sin((k / 0.7) * Math.PI) * 1.5 : Math.sin(((k - 0.7) / 0.3) * Math.PI) * 0.25;
        this.dice.position.y = base + arc;
      },
      easeOut,
    );
    sfx.land(value);
    await this.wait(240);
  }

  /** For the decorations (party.ts). */
  private stage: Stage = {
    scene: this.scene,
    run: (ms, fn, ease) => this.tween(ms, fn, ease),
    keepShape: (object) => this.keepShape(object),
  };

  /**
   * A token comes home: it is lifted to the middle of the board, light and
   * paper go up round it, it is crowned, and it takes its place among the
   * others that are home. The player has worked for this; it is the one
   * moment of the game that is allowed to take its time.
   */
  private async homecoming(seat: number, i: number): Promise<void> {
    const token = this.tokens[seat][i];
    const color = SEAT_COLORS[seat];
    const from = token.position.clone();
    const size = token.scale.x;
    const peak = new THREE.Vector3(0, 1.5, 0);
    const big = this.piece * 2.3;
    token.userData.lock.visible = token.userData.bubble.visible = false;
    sfx.rise();
    await this.tween(460, (k) => {
      token.position.lerpVectors(from, peak, k);
      token.position.y += Math.sin(Math.PI * k) * 1.4;
      token.scale.setScalar(size + (big - size) * k);
      token.rotation.y = Math.PI * 4 * k;
    });
    token.userData.crown.visible = true;
    sfx.home();
    const middle = new THREE.Vector3(0, 0.32, 0);
    beam(this.stage, middle, color, 1250);
    ripple(this.stage, middle, color, 8, 900);
    confetti(this.stage, peak, [color, '#ffffff', '#ffcf3f', color], 90, 6);
    void this.wait(170).then(() => ripple(this.stage, middle, '#ffcf3f', 6, 800));
    await this.tween(
      720,
      (k) => {
        token.position.y = peak.y + Math.sin(Math.PI * k) * 0.5;
        token.rotation.y = Math.PI * 2 * k;
        token.scale.setScalar(big * (1 + 0.12 * Math.sin(Math.PI * k)));
      },
      easeInOut,
    );
    this.pos[seat][i] = this.layout.home;
    const to = W(spot(this.layout, seat, this.layout.home, i), groundY(this.layout, this.layout.home));
    const above = token.position.clone();
    await this.tween(340, (k) => {
      token.position.lerpVectors(above, to, k);
      token.position.y += Math.sin(Math.PI * k) * 0.9;
      token.scale.setScalar(big + (HOME_SIZE - big) * k);
    });
    token.rotation.y = 0;
    ripple(this.stage, to.clone().setY(0.32), '#ffffff', 1.4, 380);
    // And its star lights up in the yard.
    const star = this.homeStars[seat]?.[i];
    if (star) {
      star.visible = true;
      await this.tween(260, (k) => star.scale.setScalar(Math.max(0.001, k + Math.sin(Math.PI * k) * 0.7)), easeOut);
    }
  }

  private async hop(seat: number, i: number, from: number, to: number, dash: boolean): Promise<void> {
    const L = this.layout;
    const token = this.tokens[seat][i];
    token.userData.lock.visible = false;
    const steps: number[] = [];
    if (from < 0) steps.push(0);
    else for (let p = from + 1; p <= to; p++) steps.push(p);
    // The last step, into the middle, is a moment of its own (see homecoming).
    const arrives = to === L.home;
    if (arrives) steps.pop();
    for (const p of steps) {
      const a = token.position.clone();
      const b = W(spot(L, seat, p, i), groundY(L, p));
      const scale = token.scale.x;
      const target = this.piece;
      await this.tween(
        dash ? 70 : 125,
        (k) => {
          token.position.lerpVectors(a, b, k);
          const air = Math.sin(Math.PI * k);
          token.position.y += air * (from < 0 ? 1.4 : 0.6);
          // Long in the air and broad on the ground, as a thing with some life in it.
          const at = scale + (target - scale) * k;
          const give = k < 0.15 || k > 0.85 ? -0.1 : air * 0.12;
          token.scale.set(at * (1 - give / 2), at * (1 + give), at * (1 - give / 2));
        },
        linear,
      );
      token.scale.setScalar(target);
      sfx.tick(p);
    }
    if (arrives) return;
    ripple(this.stage, token.position.clone().setY(0.2), SEAT_COLORS[seat], from < 0 ? 1.8 : 0.9, from < 0 ? 520 : 360);
    this.pos[seat][i] = to;
    await this.settle();
  }

  /** Snakes & Ladders: the pawn hops the roll, square by square. */
  private async climbWalk(seat: number, from: number, to: number): Promise<void> {
    const climb = this.climb;
    if (!climb) return;
    const token = this.tokens[seat][0];
    for (let square = from + 1; square <= to; square++) {
      const a = token.position.clone();
      const b = climb.square(square);
      const scale = token.scale.x;
      await this.tween(
        135,
        (k) => {
          token.position.lerpVectors(a, b, k);
          token.position.y += Math.sin(Math.PI * k) * (square === 1 ? 1.1 : 0.55);
          token.scale.setScalar(scale + (climb.pawnScale - scale) * k);
        },
        linear,
      );
      sfx.tick(square);
    }
    this.pos[seat][0] = to;
    climb.land(to);
    await this.settle();
  }

  /** Snakes & Ladders: the pawn slides down the snake it landed on, or climbs the ladder. */
  private async climbJump(e: Extract<SnakesEvent, { type: 'jump' }>): Promise<void> {
    const path = this.climb?.path(e.from);
    if (!path) return;
    const token = this.tokens[e.seat][0];
    const point = new THREE.Vector3();
    // A moment to see where it landed before it is carried off.
    await this.wait(220);
    if (e.kind === 'snake') {
      sfx.snake();
      this.shake = 0.25;
      await this.tween(820, (k) => {
        token.position.copy(path.getPointAt(k, point)).setY(0.34);
        token.rotation.y = Math.sin(k * Math.PI * 6) * 0.5;
      });
      token.rotation.y = 0;
    } else {
      sfx.ladder();
      await this.tween(
        640,
        (k) => {
          token.position.copy(path.getPointAt(k, point));
          token.position.y += 0.2 + Math.abs(Math.sin(k * Math.PI * 5)) * 0.3;
        },
        linear,
      );
      this.burst(token.position.clone().setY(0.7), [SEAT_COLORS[e.seat], '#ffffff', '#ffe066'], 22, 3);
    }
    this.pos[e.seat][0] = e.to;
    this.climb?.land(e.to);
    await this.settle();
  }

  private async sendHome(seat: number, i: number): Promise<void> {
    const token = this.tokens[seat][i];
    const from = token.position.clone();
    this.pos[seat][i] = -1;
    const to = W(spot(this.layout, seat, -1, i), groundY(this.layout, -1));
    this.burst(from.clone().setY(0.6), [SEAT_COLORS[seat], '#ffffff'], 34, 4);
    this.shake = 0.35;
    sfx.capture();
    const scale = token.scale.x;
    await this.tween(520, (k) => {
      token.position.lerpVectors(from, to, k);
      token.position.y += Math.sin(Math.PI * k) * 3;
      token.rotation.z = Math.PI * 2 * k;
      token.scale.setScalar(scale + (this.piece - scale) * k);
    });
    token.rotation.z = 0;
    token.userData.bubble.visible = false;
    await this.settle();
  }

  private burst(at: THREE.Vector3, colors: string[], count: number, power: number): void {
    if (document.hidden) return;
    const positions = new Float32Array(count * 3);
    const tint = new Float32Array(count * 3);
    const velocity: THREE.Vector3[] = [];
    const c = new THREE.Color();
    for (let n = 0; n < count; n++) {
      velocity.push(
        new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5)
          .normalize()
          .multiplyScalar(power * (0.4 + Math.random() * 0.6)),
      );
      c.set(colors[n % colors.length]);
      tint.set([c.r, c.g, c.b], n * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    const mat = new THREE.PointsMaterial({ size: 0.2, vertexColors: true, transparent: true, depthWrite: false });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.scene.add(points);
    void this.tween(
      900,
      (k) => {
        const t = k * 0.9;
        velocity.forEach((v, n) => {
          positions[n * 3] = at.x + v.x * t;
          positions[n * 3 + 1] = Math.max(at.y + v.y * t - 5 * t * t, 0.05);
          positions[n * 3 + 2] = at.z + v.z * t;
        });
        geo.attributes.position.needsUpdate = true;
        mat.opacity = 1 - k * k;
      },
      linear,
    ).then(() => {
      this.scene.remove(points);
      geo.dispose();
      mat.dispose();
    });
  }

  // ------------------------------------------------------------ frame + input

  private stepTweens(now: number): void {
    for (const t of [...this.tweens]) {
      const k = Math.min(1, (now - t.start) / t.dur);
      t.fn(t.ease(k));
      if (k >= 1) {
        this.tweens.delete(t);
        t.done();
      }
    }
  }

  private frame(now: number): void {
    // How many frames of a screen at 60 a second this one stands for, so that a slow phone takes larger steps and not longer.
    const frames = Math.min(15, Math.max(0, (now - this.lastFrame) * 0.06));
    this.lastFrame = now;
    this.stepTweens(now);
    // Nothing of the table can be seen: a phone that draws it all the same only grows warm.
    if (this.resting) return;

    const beat = now / 1000;
    for (const token of this.pickable.values()) {
      const bounce = Math.abs(Math.sin(beat * 5));
      const lifted = token === this.aimed;
      token.position.y = token.userData.baseY + (lifted ? 0.5 : bounce * 0.2);
      token.userData.ring.scale.setScalar(1 + bounce * (lifted ? 0.4 : 0.25));
    }
    if (this.landing.visible) this.landing.scale.setScalar(1.05 + 0.2 * Math.sin(beat * 9));
    if (this.diceActive) {
      this.dice.position.y = this.diceHome(this.diceSeat).y + Math.abs(Math.sin(beat * 4)) * 0.3;
      this.dice.scale.setScalar(1.08 + Math.sin(beat * 8) * 0.05);
    }
    this.yardMats.forEach((m, seat) => {
      const target = seat === this.turnSeat ? 0.28 + Math.sin(beat * 4) * 0.14 : 0;
      m.emissiveIntensity += (target - m.emissiveIntensity) * (1 - 0.85 ** frames);
    });
    if (this.climb) {
      // A ring under the pawn of whoever is to roll: there are no yards here to light up.
      for (const seat of this.active) {
        const ring = this.tokens[seat][0].userData.ring as THREE.Mesh;
        ring.visible = seat === this.turnSeat;
        ring.scale.setScalar(1 + Math.abs(Math.sin(beat * 4)) * 0.2);
      }
      this.climb.tick(beat, this.stretched || 1);
    }
    for (const tile of this.tiles.values()) {
      tile.userData.icon.position.y = 0.72 + Math.sin(beat * 2.5 + tile.position.x) * 0.08;
      // A sprite always faces the camera, so undoing the stretch is a matter of its height alone.
      tile.userData.icon.scale.y = tile.userData.icon.scale.x / (this.stretched || 1);
    }

    const goal = this.azimuthTarget + (this.menuMode ? MENU_SWAY * Math.sin(beat * 0.5) : 0);
    this.azimuth += (goal - this.azimuth) * (1 - 0.92 ** frames);
    this.shake *= 0.88 ** frames;
    // The fit is for a board square to the screen. A square board seen at an angle
    // is wider, so the camera backs off while it turns and nothing leaves the screen.
    const turned = this.azimuth - this.azimuthTarget;
    const spread = this.layout.arms === 4 ? Math.abs(Math.cos(turned)) + Math.abs(Math.sin(turned)) : 1;
    this.aimCamera(this.camera, this.distance * spread, this.azimuth, this.tilt);

    // A board stretched while it is turning looks skewed, so it takes its taller
    // shape only as it comes to rest facing the player.
    const facing = Math.min(1, Math.max(0, 1 - Math.abs(turned) / STRETCH_WITHIN));
    const stretch = 1 + (this.fit.stretch - 1) * facing * facing * (3 - 2 * facing);
    if (!(Math.abs(stretch - this.stretched) < 1e-4)) this.project(stretch);
    // Pieces are squeezed by as much, up and down and along the line from the
    // camera to the board, which is the direction the screen stretches.
    SQUEEZE.makeScale(1, 1 / this.stretched, 1 / this.stretched);
    TURN.makeRotationY(this.azimuth);
    this.unstretch.copy(TURN).multiply(SQUEEZE).multiply(TURN.transpose());
    if (this.shake > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
    }
    this.renderer.render(this.scene, this.camera);
  }

  private aimCamera(camera: THREE.PerspectiveCamera, distance: number, azimuth: number, tilt: number): void {
    camera.position.set(
      distance * Math.sin(tilt) * Math.sin(azimuth),
      distance * Math.cos(tilt),
      distance * Math.sin(tilt) * Math.cos(azimuth),
    );
    camera.lookAt(0, 0, 0);
  }

  /**
   * Fit the board to the screen: as large as it can be inside the space left
   * free by the panels, and centred in that space.
   */
  private resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();

    // The window the board may fill, in normalised device coordinates (-1..1, y up).
    const aspect = w / h;
    const wide = aspect >= SIDE_LAYOUT_ASPECT;
    // Behind the menus the insets are always those of the Play screen. In a game
    // on a wide screen the panels are beside the board, not above and below it.
    const inset = this.menuMode || !wide ? this.insets : { top: 8, bottom: 8 };
    const top = 1 - (2 * inset.top) / h;
    const bottom = -1 + (2 * inset.bottom) / h;
    const halfWidth = this.menuMode ? (wide ? 0.4 : 0.9) : 1 - (2 * 3) / w;
    this.tilt = this.menuMode ? TILT_WIDE : TILT_TALL + (TILT_WIDE - TILT_TALL) * Math.min(1, Math.max(0, (aspect - 0.8) / 0.7));

    // The camera is probed at azimuth 0, but the board is seen from any side, so
    // the six-arm board is treated as the circle it sweeps out. Points above the
    // surface stand for the tokens on its edge.
    const reach = this.menuMode ? this.layout.extent : SURFACE[this.layout.arms];
    // A Snakes & Ladders board is deeper than it is wide: the strip where the pawns wait lies in front of it.
    const { x: across, z: deep } = this.climb?.reach ?? { x: reach, z: reach };
    const rim: [number, number][] =
      this.layout.arms === 4
        ? [
            [-across, -deep],
            [-across, deep],
            [across, -deep],
            [across, deep],
          ]
        : Array.from({ length: 16 }, (_, k) => [reach * Math.cos((k * Math.PI) / 8), reach * Math.sin((k * Math.PI) / 8)]);
    const points = rim.flatMap(([x, z]) => [0, 1].map((y) => new THREE.Vector3(x, y, z)));
    const probe = this.camera.clone();
    const bounds = (distance: number) => {
      this.aimCamera(probe, distance, 0, this.tilt);
      probe.updateMatrixWorld();
      const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
      for (const point of points) {
        const p = point.clone().project(probe);
        box.minX = Math.min(box.minX, p.x);
        box.maxX = Math.max(box.maxX, p.x);
        box.minY = Math.min(box.minY, p.y);
        box.maxY = Math.max(box.maxY, p.y);
      }
      return box;
    };
    let lo = 8;
    let hi = 160;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      const box = bounds(mid);
      if (box.maxX - box.minX <= 2 * halfWidth && box.maxY - box.minY <= top - bottom) hi = mid;
      else lo = mid;
    }
    this.distance = hi;

    // In a game on a tall screen the board is drawn taller, as far as the window
    // has room for and TALLEST allows, so that it uses the height it is given.
    const box = bounds(hi);
    const stretch = this.menuMode || wide ? 1 : Math.max(1, Math.min(TALLEST, (top - bottom) / (box.maxY - box.minY)));
    this.fit = { stretch, board: (box.maxY + box.minY) / 2, window: (top + bottom) / 2 };
    // The frame loop sets the camera up, since the board grows taller as it turns to face the player.
    this.stretched = NaN;
    this.climb?.paint(stretch);
    const piece = 1 + (PIECE_GROWTH * (stretch - 1)) / (TALLEST - 1);
    if (piece !== this.piece) {
      this.piece = piece;
      if (!this.tweens.size) this.placeAll();
    }

    // Where the board will be once it has come to rest, for the panels to sit against.
    const toPixels = (y: number) => ((1 - y) / 2) * h;
    const half = (stretch * (box.maxY - box.minY)) / 2;
    this.onFit?.({
      left: ((1 + box.minX) / 2) * w,
      right: ((1 + box.maxX) / 2) * w,
      top: toPixels(this.fit.window + half),
      bottom: toPixels(this.fit.window - half),
    });
  }

  /** Snakes & Ladders: light squares up for a moment, to show what belongs together. */
  highlight(squares: number[]): void {
    this.climb?.glow(squares);
  }

  /** Snakes & Ladders: the square of the board under a point of the screen, or 0. */
  private squareUnder(e: PointerEvent, rect: DOMRect): number {
    if (!this.climb) return 0;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2),
      this.camera,
    );
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.climb.square(1).y), new THREE.Vector3());
    return hit ? this.climb.squareAt(hit.x, hit.z) : 0;
  }

  /**
   * A finger put down lifts the nearest token that can move and shows where it
   * would land; sliding to another lifts that one instead, and raising the
   * finger moves it. Away from all of them, nothing is moved. A tap that falls
   * between two lifts the nearer one and waits for a second tap. When it is the player's turn to roll, a tap anywhere rolls: the die
   * itself is far smaller than a finger. On a Snakes & Ladders board a tap
   * at any other time is a look at the square under it.
   */
  private handlePointer(e: PointerEvent): void {
    if (this.diceActive) {
      this.onDice?.();
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    if (this.climb) {
      const square = this.squareUnder(e, rect);
      if (square) this.onSquare?.(square, e.clientY - rect.top < rect.height / 2);
      return;
    }
    if (!this.pickable.size) return;
    const { token, sure } = this.under(e);
    // The second tap on the one that is lifted says that it was meant.
    if (this.unsure && token === this.aimed) {
      this.unsure = false;
      return;
    }
    this.aim(token);
    this.unsure = !sure;
    this.following = sure;
    // So that the finger is followed wherever it goes before it is raised.
    if (token) this.canvas.setPointerCapture(e.pointerId);
  }

  /** The finger is raised: the token under it is the player's choice, unless the tap fell between two. */
  private choose(e: PointerEvent): void {
    this.following = false;
    const token = this.aimed;
    if (!token || this.unsure) return;
    const under = this.under(e).token;
    this.aim(null);
    if (under === token) this.onToken?.(token.userData.seat, token.userData.token);
  }

  /** Lift a token and mark the square it would go to, or put down the one that is lifted. */
  private aim(token: THREE.Group | null): void {
    if (token === this.aimed && token) return;
    this.aimed?.scale.multiplyScalar(1 / LIFTED);
    token?.scale.multiplyScalar(LIFTED);
    this.aimed = token;
    if (!token) {
      this.unsure = false;
      this.landing.visible = false;
      return;
    }
    const { seat, token: i } = token.userData;
    const at = this.pos[seat][i];
    const to = at < 0 ? 0 : Math.min(at + this.steps, this.layout.home);
    this.landing.position.copy(W(spot(this.layout, seat, to, i), 0.24));
    // In the player's colour, except on a square that already is.
    this.landing.material.color.set(to === 0 || to > this.layout.lastTrack ? '#ffffff' : SEAT_COLORS[seat]);
    this.landing.visible = this.steps > 0;
  }

  /**
   * The token nearest to a point of the screen among those that can move, and
   * whether it was clearly that one. Tokens on the same square, or waiting in
   * the yard, are as good as each other, so between them there is no doubt.
   */
  private under(e: PointerEvent): { token: THREE.Group | null; sure: boolean } {
    const rect = this.canvas.getBoundingClientRect();
    const point = new THREE.Vector3();
    const near = [...this.pickable.values()]
      .map((token) => {
        // Aim at the middle of the piece, not at its foot, and at where it stands when it is not lifted.
        point
          .copy(token.position)
          .setY(token.userData.baseY + (0.45 * token.scale.x) / (this.stretched || 1) / (token === this.aimed ? LIFTED : 1))
          .project(this.camera);
        const gap = Math.hypot(
          ((point.x + 1) / 2) * rect.width - (e.clientX - rect.left),
          ((1 - point.y) / 2) * rect.height - (e.clientY - rect.top),
        );
        return { token, gap, at: this.pos[token.userData.seat][token.userData.token] };
      })
      .filter(({ gap }) => gap < TAP_RADIUS)
      .sort((a, b) => a.gap - b.gap);
    if (!near.length) return { token: null, sure: true };
    const other = near.find(({ at }) => at !== near[0].at);
    return { token: near[0].token, sure: !other || other.gap - near[0].gap >= TAP_DOUBT };
  }
}

function starGeometry(outer: number, inner: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  return geo;
}
