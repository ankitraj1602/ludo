// What the board does when something good happens on it: paper flakes in the
// air, rings running out over the squares, and a column of light. All of it is
// decoration. It takes no part in the game, answers to nothing, and clears
// itself away when it is done.

import * as THREE from 'three';

/** Runs `fn` with how far along it is, 0 to 1, for so many milliseconds. The board's own clock (see `tween` in scene.ts). */
export type Run = (ms: number, fn: (k: number) => void, ease?: (k: number) => number) => Promise<void>;

/** Where the decoration goes up: the scene, its clock, and what keeps a thing's true shape on a board that is drawn tall. */
export interface Stage {
  scene: THREE.Scene;
  run: Run;
  keepShape: (object: THREE.Object3D) => void;
}

const linear = (k: number) => k;
const GOLD = '#ffcf3f';
const UP = new THREE.Vector3(0, 1, 0);

/** Light that fades out towards the top, for the column. */
let fade: THREE.Texture | null = null;
function fadeTexture(): THREE.Texture {
  if (fade) return fade;
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const g = c.getContext('2d')!;
  const down = g.createLinearGradient(0, 0, 0, 128);
  down.addColorStop(0, 'rgba(255,255,255,0)');
  down.addColorStop(0.65, 'rgba(255,255,255,.45)');
  down.addColorStop(1, 'rgba(255,255,255,.95)');
  g.fillStyle = down;
  g.fillRect(0, 0, 4, 128);
  fade = new THREE.CanvasTexture(c);
  return fade;
}

/** Paper flakes thrown up from a point, tumbling down over the board. */
export function confetti({ scene, run }: Stage, at: THREE.Vector3, colors: string[], count: number, power: number): void {
  const geo = new THREE.PlaneGeometry(0.2, 0.34);
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true });
  const flakes = new THREE.InstancedMesh(geo, material, count);
  flakes.frustumCulled = false;
  const tint = new THREE.Color();
  const each = Array.from({ length: count }, (_, n) => {
    flakes.setColorAt(n, tint.set(colors[n % colors.length]));
    const angle = Math.random() * Math.PI * 2;
    const out = power * (0.25 + Math.random() * 0.75);
    return {
      x: Math.cos(angle) * out,
      y: power * (0.9 + Math.random() * 0.9),
      z: Math.sin(angle) * out,
      axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
      spin: 5 + Math.random() * 9,
      size: 0.7 + Math.random() * 0.7,
    };
  });
  scene.add(flakes);
  const matrix = new THREE.Matrix4();
  const place = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const size = new THREE.Vector3();
  void run(
    1900,
    (k) => {
      const t = k * 1.9;
      // The air holds paper back: it shoots up, then floats.
      const flown = (1 - Math.exp(-2.2 * t)) / 2.2;
      each.forEach((f, n) => {
        place.set(at.x + f.x * flown, Math.max(at.y + f.y * flown * 1.5 - 1.5 * t * t, 0.3), at.z + f.z * flown);
        flakes.setMatrixAt(n, matrix.compose(place, turn.setFromAxisAngle(f.axis, f.spin * t), size.setScalar(f.size)));
      });
      flakes.instanceMatrix.needsUpdate = true;
      material.opacity = k < 0.7 ? 1 : (1 - k) / 0.3;
    },
    linear,
  ).then(() => {
    scene.remove(flakes);
    flakes.dispose();
    geo.dispose();
    material.dispose();
  });
}

/** A ring that runs out over the board from a point. */
export function ripple({ scene, run, keepShape }: Stage, at: THREE.Vector3, color: string, reach: number, ms = 600): void {
  const geo = new THREE.RingGeometry(0.82, 1, 48);
  geo.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false });
  const ring = new THREE.Mesh(geo, material);
  ring.position.copy(at);
  keepShape(ring);
  scene.add(ring);
  void run(ms, (k) => {
    ring.scale.setScalar(0.3 + reach * k);
    material.opacity = 0.9 * (1 - k);
  }).then(() => {
    scene.remove(ring);
    geo.dispose();
    material.dispose();
  });
}

/** A column of light that stands up, waits, and thins out. */
export function beam({ scene, run }: Stage, at: THREE.Vector3, color: string, ms: number): void {
  const geo = new THREE.CylinderGeometry(1.1, 0.9, 7, 40, 1, true);
  geo.translate(0, 3.5, 0);
  const layers = [color, GOLD].map((tint, i) => {
    const material = new THREE.MeshBasicMaterial({
      color: tint,
      map: fadeTexture(),
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.copy(at);
    mesh.userData.width = i ? 0.55 : 1;
    scene.add(mesh);
    return mesh;
  });
  void run(
    ms,
    (k) => {
      const open = Math.min(1, k / 0.18);
      const close = k < 0.7 ? 1 : (1 - k) / 0.3;
      for (const mesh of layers) {
        const width = Math.max(0.001, mesh.userData.width * open * (0.5 + 0.5 * close));
        mesh.scale.set(width, Math.max(0.001, open), width);
        mesh.setRotationFromAxisAngle(UP, k * 4);
        mesh.material.opacity = 0.55 * close;
      }
    },
    linear,
  ).then(() => {
    for (const mesh of layers) {
      scene.remove(mesh);
      mesh.material.dispose();
    }
    geo.dispose();
  });
}

/** A small gold crown, for a piece that has come home. */
export function crownGeometry(): THREE.BufferGeometry {
  const points = 5;
  const geo = new THREE.CylinderGeometry(0.2, 0.16, 0.2, points * 2, 1, true);
  const at = geo.attributes.position;
  // Every other point of the upper edge is pushed down, which leaves the crown's points standing.
  for (let i = 0; i < at.count; i++) if (at.getY(i) > 0 && i % 2) at.setY(i, -0.01);
  geo.computeVertexNormals();
  return geo;
}
