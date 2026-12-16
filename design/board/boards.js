// Samples of Ludo boards, drawn as a phone would show them in a game. Nothing
// in the app uses this: it is here to choose from. See README.md.
import { portrait } from '/src/ui/art/faces.ts';
import { personPicture } from '/src/ui/art/people.ts';

const C = 100; // one square, in the drawing's own units
const params = new URLSearchParams(location.search);
let uid = 0;
const id = () => `u${++uid}`;

// seats: 0 red (bottom left), 1 green (top left), 2 yellow (top right), 3 blue (bottom right)
const YARD = [[0, 9], [0, 0], [9, 0], [9, 9]];
const START = [[6, 13], [1, 6], [8, 1], [13, 8]];
const SAFE = [[8, 12], [2, 8], [6, 2], [12, 6]];
const ENTRY = [[7, 14, -90], [0, 7, 0], [7, 0, 90], [14, 7, 180]];
const LANE = [
  [9, 10, 11, 12, 13].map((r) => [7, r]),
  [1, 2, 3, 4, 5].map((c) => [c, 7]),
  [1, 2, 3, 4, 5].map((r) => [7, r]),
  [9, 10, 11, 12, 13].map((c) => [c, 7]),
];
const TRACK = [];
for (let r = 0; r < 15; r++)
  for (let c = 0; c < 15; c++) {
    const mid = (n) => n >= 6 && n <= 8;
    if (mid(r) !== mid(c)) TRACK.push([c, r]);
  }

const star = (x, y, R, k = 0.44) =>
  `M${Array.from({ length: 10 }, (_, i) => {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const r = i % 2 ? R * k : R;
    return `${(x + Math.cos(a) * r).toFixed(1)} ${(y + Math.sin(a) * r).toFixed(1)}`;
  }).join('L')}Z`;

const ring = (n, draw) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${(i * 360) / n})">${draw(i)}</g>`).join('');
const petal = (from, to, w) => `M0 ${-from}C${w} ${-(from + (to - from) * 0.35)} ${w * 0.75} ${-(from + (to - from) * 0.8)} 0 ${-to}C${-w * 0.75} ${-(from + (to - from) * 0.8)} ${-w} ${-(from + (to - from) * 0.35)} 0 ${-from}Z`;

/** A round ornament of fine lines, in one colour. */
const mandala = (x, y, R, color, o = 1, w = 2.4) => `
  <g transform="translate(${x} ${y})" fill="none" stroke="${color}" stroke-width="${w}" opacity="${o}">
    <circle r="${R * 0.14}"/><circle r="${R * 0.08}" fill="${color}"/>
    ${ring(8, () => `<path d="${petal(R * 0.16, R * 0.42, R * 0.1)}"/><path d="${petal(R * 0.2, R * 0.33, R * 0.045)}" fill="${color}" stroke="none"/>`)}
    <circle r="${R * 0.46}"/><circle r="${R * 0.5}"/>
    ${ring(16, () => `<path d="${petal(R * 0.5, R * 0.76, R * 0.1)}"/><circle cy="${-R * 0.6}" r="${R * 0.018}" fill="${color}" stroke="none"/>`)}
    ${ring(16, () => `<circle cx="${Math.sin(Math.PI / 16) * R * 0.78}" cy="${-Math.cos(Math.PI / 16) * R * 0.78}" r="${R * 0.02}" fill="${color}" stroke="none"/>`)}
    <circle r="${R * 0.82}"/>
    ${ring(32, () => `<path d="M${-R * 0.08} ${-R * 0.82}Q0 ${-R * 1.04} ${R * 0.08} ${-R * 0.82}"/>`)}
  </g>`;

const lin = (a, b, c, x2 = 0, y2 = 1) => {
  const n = id();
  return [`url(#${n})`, `<linearGradient id="${n}" x2="${x2}" y2="${y2}"><stop stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`];
};

/** A piece: a turned pawn, seen from a little above. `s` is its width. */
function pawn(x, y, s, t, foot) {
  const head = id();
  const [body, d1] = lin(t.hi, t.base, t.lo, 1, 0.15);
  const [rim, d2] = lin(t.hi, t.base, t.lo, 1, 0.3);
  return `<g transform="translate(${x} ${y}) scale(${s / 100})">
    <defs>${d1}${d2}<radialGradient id="${head}" cx=".36" cy=".28" r=".8"><stop stop-color="#fff"/><stop offset=".14" stop-color="${t.hi}"/><stop offset=".55" stop-color="${t.base}"/><stop offset="1" stop-color="${t.lo}"/></radialGradient></defs>
    <ellipse cx="9" cy="9" rx="52" ry="24" fill="#000" opacity=".28" filter="url(#soft)"/>
    <path d="M-46 0v7a46 20 0 0 0 92 0v-7z" fill="${foot[1]}"/><ellipse rx="46" ry="20" fill="${foot[0]}"/>
    <path d="M-38 -8v6a38 16 0 0 0 76 0v-6z" fill="${t.lo}"/><ellipse cy="-8" rx="38" ry="16" fill="${rim}"/>
    <path d="M-31 -11C-27 -33-12 -36-11 -66H11C12 -36 27 -33 31 -11A31 12 0 0 1-31 -11Z" fill="${body}"/>
    <path d="M-21 -14C-17 -34-7 -40-6 -62" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".5"/>
    <ellipse cy="-64" rx="20" ry="7.5" fill="${t.lo}"/><ellipse cy="-67" rx="20" ry="7.5" fill="${rim}"/>
    <circle cy="-87" r="24" fill="url(#${head})"/><ellipse cx="-8" cy="-97" rx="7" ry="4.5" fill="#fff" opacity=".85" transform="rotate(-28 -8 -97)"/>
  </g>`;
}

function die(x, y, s) {
  const [f, d] = lin('#ffffff', '#f4f1ea', '#cfc9bb', 0.6, 1);
  const p = (a, b) => `<circle cx="${a * 25}" cy="${b * 25}" r="9.5" fill="#1d2233"/>`;
  return `<g transform="translate(${x} ${y}) scale(${s / 100}) rotate(-9)"><defs>${d}</defs>
    <rect x="-46" y="-38" width="100" height="100" rx="26" fill="#000" opacity=".3" filter="url(#soft)"/>
    <rect x="-50" y="-44" width="100" height="100" rx="25" fill="#b5ad9b"/><rect x="-50" y="-50" width="100" height="100" rx="25" fill="${f}"/>
    ${p(-1, -1)}${p(1, 1)}${p(0, 0)}${p(-1, 1)}${p(1, -1)}</g>`;
}

const TONES = {
  classic: [
    { hi: '#ff6a60', base: '#e3181f', lo: '#8d0710' },
    { hi: '#5fe085', base: '#0f9d3f', lo: '#055425' },
    { hi: '#fff08a', base: '#fcc50a', lo: '#b27700' },
    { hi: '#6cb4ff', base: '#1769e6', lo: '#0a3590' },
  ],
  royal: [
    { hi: '#f2655c', base: '#b3121d', lo: '#5c030b' },
    { hi: '#4fc58d', base: '#0b7045', lo: '#033a23' },
    { hi: '#ffe08a', base: '#e2a010', lo: '#8a5500' },
    { hi: '#6f9df5', base: '#1c419f', lo: '#0a1d57' },
  ],
  festival: [
    { hi: '#ff7d6e', base: '#e0223a', lo: '#8e0a26' },
    { hi: '#6be0a0', base: '#0c9a5b', lo: '#04573a' },
    { hi: '#ffe67c', base: '#ffb300', lo: '#b56a00' },
    { hi: '#7cc4ff', base: '#1a6fd4', lo: '#0b3a86' },
  ],
  glossy: [
    { hi: '#ff8f8a', base: '#f5313b', lo: '#a30c22' },
    { hi: '#8bf0a0', base: '#1fbf4c', lo: '#0b7130' },
    { hi: '#fff3a0', base: '#ffcb1f', lo: '#d08400' },
    { hi: '#8fd0ff', base: '#2488ff', lo: '#0d46bd' },
  ],
};

// ------------------------------------------------------------ the boards

function draw(style, ch) {
  const T = TONES[style];
  const W = 15 * C;
  const H = 15 * ch;
  const X = (c) => c * C;
  const Y = (r) => r * ch;
  const mx = (c) => X(c) + C / 2;
  const my = (r) => Y(r) + ch / 2;
  const defs = [];
  const g = (...a) => {
    const [url, d] = lin(...a);
    defs.push(d);
    return url;
  };
  const out = [];
  const put = (...s) => out.push(...s);
  const tone = T.map((t) => g(t.hi, t.base, t.lo, 0.35, 1));
  const flat = T.map((t) => g(mix(t.hi, t.base, 0.72), t.base, mix(t.base, t.lo, 0.22), 0.2, 1));
  const seatOf = (c, r) => LANE.findIndex((l) => l.some(([a, b]) => a === c && b === r));
  const startOf = (c, r) => START.findIndex(([a, b]) => a === c && b === r);
  const safe = (c, r) => SAFE.some(([a, b]) => a === c && b === r);

  const pads = (s, dx, dy) => {
    const [c, r] = YARD[s];
    const cx = X(c + 3);
    const cy = Y(r + 3);
    return [[-dx, -dy], [dx, -dy], [-dx, dy], [dx, dy]].map(([a, b]) => [cx + a, cy + b]);
  };
  const wedge = (s) => {
    const a = [X(6), Y(6)], b = [X(9), Y(6)], c = [X(9), Y(9)], d = [X(6), Y(9)], m = [X(7.5), Y(7.5)];
    return `M${[[d, c], [a, d], [a, b], [b, c]][s].concat([m]).map((p) => p.join(' ')).join('L')}Z`;
  };
  const arrows = (paint) => {
    for (const [s, [c, r, turn]] of ENTRY.entries())
      put(`<path transform="translate(${mx(c)} ${my(r)}) rotate(${turn})" d="M-27 -9H4V-25L31 0 4 25V9H-27Z" ${paint(s)}/>`);
  };
  let D = [130, 130 * (ch / C)];
  let padR = 62;

  if (style === 'classic') {
    const edge = '#39404f';
    put(`<rect x="-34" y="-34" width="${W + 68}" height="${H + 68}" rx="44" fill="${g('#fffdf6', '#e9dcc0', '#b99a63')}" filter="url(#lift)"/>`);
    put(`<rect x="-20" y="-20" width="${W + 40}" height="${H + 40}" rx="32" fill="${g('#7b4a22', '#5a3112', '#3c1e08')}"/><rect width="${W}" height="${H}" rx="10" fill="#fff"/>`);
    for (const [c, r] of TRACK) {
      const s = Math.max(seatOf(c, r), startOf(c, r));
      put(`<rect x="${X(c)}" y="${Y(r)}" width="${C}" height="${ch}" fill="${s >= 0 ? flat[s] : '#fffefb'}" stroke="${edge}" stroke-width="3"/>`);
      if (safe(c, r)) put(`<path d="${star(mx(c), my(r) + 2, 37)}" fill="#e9ecf2" stroke="${edge}" stroke-width="4" stroke-linejoin="round"/>`);
      if (startOf(c, r) >= 0) put(`<path d="${star(mx(c), my(r) + 2, 37)}" fill="#fff" stroke="${T[s].lo}" stroke-width="3" stroke-linejoin="round"/>`);
    }
    arrows((s) => `fill="${T[s].base}"`);
    for (const [s, [c, r]] of YARD.entries()) {
      put(`<rect x="${X(c)}" y="${Y(r)}" width="${6 * C}" height="${6 * ch}" fill="${flat[s]}" stroke="${edge}" stroke-width="3"/>`);
      put(`<rect x="${X(c) + 88}" y="${Y(r) + 88}" width="${6 * C - 176}" height="${6 * ch - 176}" rx="58" fill="${T[s].lo}" opacity=".55"/>`);
      put(`<rect x="${X(c) + 88}" y="${Y(r) + 94}" width="${6 * C - 176}" height="${6 * ch - 182}" rx="58" fill="${g('#ffffff', '#ffffff', '#eef0f5')}"/>`);
      for (const [x, y] of pads(s, ...D)) put(`<circle cx="${x}" cy="${y}" r="${padR + 6}" fill="${T[s].lo}" opacity=".35"/><circle cx="${x}" cy="${y}" r="${padR}" fill="${flat[s]}"/><circle cx="${x}" cy="${y}" r="${padR - 14}" fill="none" stroke="#fff" stroke-width="5" opacity=".85"/>`);
    }
    for (const s of [0, 1, 2, 3]) put(`<path d="${wedge(s)}" fill="${flat[s]}" stroke="${edge}" stroke-width="4" stroke-linejoin="round"/>`);
  }

  if (style === 'royal') {
    const gold = g('#fff0b8', '#d9a53a', '#8f5c12', 0.5, 1);
    padR = 60;
    put(`<rect x="-52" y="-52" width="${W + 104}" height="${H + 104}" rx="56" fill="#3a140b" filter="url(#lift)"/><rect x="-52" y="-52" width="${W + 104}" height="${H + 104}" rx="56" filter="url(#wood)"/>`);
    put(`<rect x="-44" y="-44" width="${W + 88}" height="${H + 88}" rx="50" fill="none" stroke="${gold}" stroke-width="5"/><rect x="-14" y="-14" width="${W + 28}" height="${H + 28}" rx="20" fill="#1d0a06" stroke="${gold}" stroke-width="7"/>`);
    const ivory = g('#fffaf0', '#f4e8d0', '#dcc8a0', 0.4, 1);
    for (const [c, r] of TRACK) {
      const s = Math.max(seatOf(c, r), startOf(c, r));
      put(`<rect x="${X(c) + 3}" y="${Y(r) + 3}" width="${C - 6}" height="${ch - 6}" rx="11" fill="${s >= 0 ? tone[s] : ivory}" stroke="${gold}" stroke-width="${s >= 0 ? 3.5 : 2}"/>`);
      if (safe(c, r)) put(`<g transform="translate(${mx(c)} ${my(r)})" fill="${gold}">${ring(8, () => `<path d="${petal(9, 38, 9)}"/>`)}<circle r="8"/></g>`);
      else if (startOf(c, r) >= 0) put(`<path d="${star(mx(c), my(r) + 2, 35)}" fill="${gold}" stroke="#fff3c4" stroke-width="2"/>`);
      else if (s >= 0) put(`<path d="M${mx(c)} ${my(r) - 18}L${mx(c) + 18} ${my(r)} ${mx(c)} ${my(r) + 18} ${mx(c) - 18} ${my(r)}Z" fill="none" stroke="${gold}" stroke-width="3" opacity=".8"/>`);
    }
    arrows(() => `fill="${gold}"`);
    for (const [s, [c, r]] of YARD.entries()) {
      const cx = X(c + 3), cy = Y(r + 3), clip = id();
      put(`<clipPath id="${clip}"><rect x="${X(c) + 5}" y="${Y(r) + 5}" width="${6 * C - 10}" height="${6 * ch - 10}" rx="26"/></clipPath>`);
      put(`<g clip-path="url(#${clip})"><rect x="${X(c)}" y="${Y(r)}" width="${6 * C}" height="${6 * ch}" fill="${tone[s]}"/>${mandala(cx, cy, 400, '#ffdf8e', 0.6, 3)}</g>`);
      put(`<rect x="${X(c) + 8}" y="${Y(r) + 8}" width="${6 * C - 16}" height="${6 * ch - 16}" rx="24" fill="none" stroke="${gold}" stroke-width="7"/>`);
      put(`<rect x="${cx - 218}" y="${cy - 218 - (ch - C) * 2.2}" width="436" height="${436 + (ch - C) * 4.4}" rx="218" fill="${ivory}" stroke="${gold}" stroke-width="9" filter="url(#low)"/>${mandala(cx, cy, 196, '#c08a2c', 0.45, 1.8)}`);
      D = [98, 98 + (ch - C) * 1.6];
      for (const [x, y] of pads(s, ...D)) put(`<circle cx="${x}" cy="${y}" r="${padR}" fill="${tone[s]}" stroke="${gold}" stroke-width="7"/>`);
    }
    for (const s of [0, 1, 2, 3]) put(`<path d="${wedge(s)}" fill="${tone[s]}" stroke="${gold}" stroke-width="6" stroke-linejoin="round"/>`);
    put(`<g transform="translate(${X(7.5)} ${Y(7.5)})">${ring(8, () => `<path d="${petal(6, 62, 19)}" fill="${gold}" stroke="#6b3d08" stroke-width="2"/>`)}<circle r="15" fill="#fff3c4" stroke="#8f5c12" stroke-width="3"/></g>`);
  }

  if (style === 'festival') {
    const cream = '#fff8e6';
    padR = 58;
    put(`<rect x="-56" y="-56" width="${W + 112}" height="${H + 112}" rx="40" fill="#7c1135" filter="url(#lift)"/>`);
    // A border of little flags in the four colours.
    const flags = [];
    const along = (len, f) => {
      const n = Math.round(len / 50);
      for (let i = 0; i < n; i++) flags.push(f((i + 0.5) * (len / n), T[i % 4].base, len / n / 2));
    };
    along(W, (p, k, h) => `<path d="M${p - h} -46H${p + h}L${p} -12Z" fill="${k}"/><path d="M${p - h} ${H + 46}H${p + h}L${p} ${H + 12}Z" fill="${k}"/>`);
    along(H, (p, k, h) => `<path d="M-46 ${p - h}V${p + h}L-12 ${p}Z" fill="${k}"/><path d="M${W + 46} ${p - h}V${p + h}L${W + 12} ${p}Z" fill="${k}"/>`);
    put(flags.join(''), `<rect x="-10" y="-10" width="${W + 20}" height="${H + 20}" rx="12" fill="#5b0c28"/>`);
    for (const [c, r] of TRACK) {
      const s = Math.max(seatOf(c, r), startOf(c, r));
      put(`<rect x="${X(c) + 2}" y="${Y(r) + 2}" width="${C - 4}" height="${ch - 4}" rx="7" fill="${s >= 0 ? flat[s] : cream}"/>`);
      if (safe(c, r)) put(`<g transform="translate(${mx(c)} ${my(r)})">${ring(8, () => `<circle cy="-27" r="13" fill="#ff8a00"/>`)}${ring(8, () => `<circle cy="-17" r="10" fill="#ffc21a"/>`)}<circle r="10" fill="#c73a00"/></g>`);
      else if (startOf(c, r) >= 0) put(`<path d="${star(mx(c), my(r) + 2, 36)}" fill="#fff"/>`);
      else if (s >= 0) put(`<g transform="translate(${mx(c)} ${my(r)})" fill="#fff" opacity=".85">${ring(6, () => `<path d="${petal(6, 24, 7)}"/>`)}</g>`);
    }
    arrows((s) => `fill="${T[s].base}"`);
    for (const [s, [c, r]] of YARD.entries()) {
      const cx = X(c + 3), cy = Y(r + 3), clip = id();
      put(`<clipPath id="${clip}"><rect x="${X(c) + 2}" y="${Y(r) + 2}" width="${6 * C - 4}" height="${6 * ch - 4}" rx="12"/></clipPath><g clip-path="url(#${clip})"><rect x="${X(c)}" y="${Y(r)}" width="${6 * C}" height="${6 * ch}" fill="${flat[s]}"/>`);
      for (const [a, b] of [[0, 0], [6, 0], [0, 6], [6, 6]]) put(mandala(X(c + a), Y(r + b), 190, '#ffffff', 0.9, 4));
      put('</g>');
      put(`<g transform="translate(${cx} ${cy})">${ring(24, (i) => `<circle cy="-244" r="31" fill="${i % 2 ? '#ffc21a' : '#ff8a00'}"/>`)}<circle r="236" fill="${cream}"/><circle r="222" fill="none" stroke="${T[s].base}" stroke-width="5" stroke-dasharray="2 14" stroke-linecap="round"/></g>`);
      D = [98, 98];
      for (const [x, y] of pads(s, ...D)) put(`<g transform="translate(${x} ${y})">${ring(10, () => `<circle cy="-49" r="19" fill="${T[s].base}"/>`)}<circle r="52" fill="${flat[s]}"/><circle r="38" fill="none" stroke="#fff" stroke-width="5"/></g>`);
    }
    for (const s of [0, 1, 2, 3]) put(`<path d="${wedge(s)}" fill="${flat[s]}" stroke="${cream}" stroke-width="7" stroke-linejoin="round"/>`);
    put(`<g transform="translate(${X(7.5)} ${Y(7.5)})">${ring(12, () => `<circle cy="-50" r="17" fill="#ff8a00"/>`)}${ring(12, () => `<circle cy="-34" r="14" fill="#ffc21a"/>`)}${ring(8, () => `<circle cy="-17" r="10" fill="#ff8a00"/>`)}<circle r="10" fill="#c73a00"/></g>`);
  }

  if (style === 'glossy') {
    padR = 64;
    put(`<rect x="-46" y="-40" width="${W + 92}" height="${H + 96}" rx="104" fill="#0c1660" filter="url(#lift)"/><rect x="-46" y="-46" width="${W + 92}" height="${H + 92}" rx="104" fill="${g('#6f8cff', '#3a4fd8', '#2534a8')}"/><rect x="-26" y="-26" width="${W + 52}" height="${H + 52}" rx="86" fill="${g('#1b2a8c', '#16226f', '#101a58')}"/>`);
    for (const [c, r] of TRACK) {
      const s = Math.max(seatOf(c, r), startOf(c, r));
      const t = s >= 0 ? T[s] : { hi: '#ffffff', base: '#f3f5ff', lo: '#aab3e6' };
      put(`<rect x="${X(c) + 5}" y="${Y(r) + 6}" width="${C - 10}" height="${ch - 8}" rx="24" fill="${t.lo}"/><rect x="${X(c) + 5}" y="${Y(r) + 3}" width="${C - 10}" height="${ch - 15}" rx="24" fill="${s >= 0 ? flat[s] : g('#ffffff', '#f7f8ff', '#e3e7ff')}"/>`);
      if (s >= 0) put(`<rect x="${X(c) + 16}" y="${Y(r) + 10}" width="${C - 32}" height="15" rx="7.5" fill="#fff" opacity=".4"/>`);
      if (safe(c, r)) put(`<path d="${star(mx(c), my(r), 33, 0.5)}" fill="#ffc21a" stroke="#e08a00" stroke-width="5" stroke-linejoin="round"/>`);
      if (startOf(c, r) >= 0) put(`<path d="${star(mx(c), my(r), 33, 0.5)}" fill="#fff" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>`);
    }
    arrows((s) => `fill="${T[s].base}" stroke="${T[s].base}" stroke-width="6" stroke-linejoin="round"`);
    for (const [s, [c, r]] of YARD.entries()) {
      const x = X(c) + 8, y = Y(r) + 8, w = 6 * C - 16, h = 6 * ch - 16;
      put(`<rect x="${x}" y="${y + 8}" width="${w}" height="${h}" rx="84" fill="${T[s].lo}"/><rect x="${x}" y="${y}" width="${w}" height="${h - 12}" rx="84" fill="${flat[s]}"/>`);
      put(`<path d="M${x + 70} ${y + 30}H${x + w - 70}" stroke="#fff" stroke-width="20" stroke-linecap="round" opacity=".42"/>`);
      put(`<rect x="${x + 64}" y="${y + 70}" width="${w - 128}" height="${h - 146}" rx="78" fill="${T[s].lo}" opacity=".6"/><rect x="${x + 64}" y="${y + 80}" width="${w - 128}" height="${h - 156}" rx="78" fill="${g('#ffffff', '#f7f8ff', '#e3e7ff')}"/>`);
      for (const [a, b] of pads(s, ...D)) put(`<circle cx="${a}" cy="${b}" r="${padR}" fill="${T[s].lo}"/><circle cx="${a}" cy="${b + 6}" r="${padR - 6}" fill="${flat[s]}"/>`);
    }
    const clip = id();
    put(`<clipPath id="${clip}"><rect x="${X(6) + 5}" y="${Y(6) + 5}" width="290" height="${3 * ch - 10}" rx="46"/></clipPath><g clip-path="url(#${clip})">`);
    for (const s of [0, 1, 2, 3]) put(`<path d="${wedge(s)}" fill="${flat[s]}" stroke="#fff" stroke-width="9"/>`);
    put(`</g><circle cx="${X(7.5)}" cy="${Y(7.5)}" r="54" fill="#fff"/><path d="${star(X(7.5), Y(7.5) + 2, 42, 0.5)}" fill="#ffc21a" stroke="#e08a00" stroke-width="5" stroke-linejoin="round"/>`);
  }

  // The pieces, the same position on every board.
  const foot = style === 'royal' ? ['#f3cf74', '#8f5c12'] : ['#ffffff', '#b9bfcc'];
  const men = [];
  const at = (s, c, r, dx = 0, dy = 0, size = 88) => men.push([mx(c) + dx, my(r) + 34 + dy, size, s]);
  const home = (s, which) => pads(s, ...D).forEach(([x, y], i) => which.includes(i) && men.push([x, y + 24, 100, s]));
  home(0, [1]);
  home(1, [0, 1, 3]);
  home(2, [0, 2]);
  home(3, [1, 2, 3]);
  at(0, 7, 10);
  at(0, 6, 11);
  at(0, 3, 6);
  at(1, 8, 3);
  at(2, 10, 6);
  at(2, 8, 10);
  at(3, 5, 8);
  men.sort((a, b) => a[1] - b[1]);
  for (const [x, y, s, seat] of men) put(pawn(x, y, s, T[seat], foot));
  put(die(X(3), Y(12), 92));
  return { W, H, defs: defs.join(''), body: out.join('') };
}

function mix(a, b, k) {
  const v = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [p, q] = [v(a), v(b)];
  return `#${p.map((n, i) => Math.round(n + (q[i] - n) * k).toString(16).padStart(2, '0')).join('')}`;
}

// ------------------------------------------------------------ the phone

const ROOM = {
  classic: 'radial-gradient(120% 70% at 50% 30%, #2f7d6b, #14463f 60%, #0a2926)',
  royal: 'radial-gradient(120% 70% at 50% 30%, #26473d, #10241f 60%, #070f0d)',
  festival: 'radial-gradient(120% 70% at 50% 30%, #ffcf70, #f59a3c 55%, #c9572a)',
  glossy: 'radial-gradient(120% 70% at 50% 30%, #58b4ff, #2f63e6 55%, #2a2fa6)',
};

const style = params.get('style') ?? 'classic';
const ch = C * Number(params.get('tall') ?? 1);
const { W, H, defs, body } = draw(style, ch);
const M = style === 'glossy' ? 52 : style === 'classic' ? 40 : 60;
const svg = `<svg class="board" viewBox="${-M} ${-M} ${W + 2 * M} ${H + 2 * M}" xmlns="http://www.w3.org/2000/svg"><defs>${defs}
  <filter id="soft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="5"/></filter>
  <filter id="low" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dy="5" stdDeviation="7" flood-opacity=".45"/></filter>
  <filter id="lift" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dy="26" stdDeviation="22" flood-opacity=".45"/></filter>
  <filter id="wood" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".004 .07" numOctaves="4" seed="7"/><feColorMatrix values="0 0 0 0 .42  0 0 0 0 .17  0 0 0 0 .08  1.9 0 0 0 -.55"/><feComposite in2="SourceGraphic" operator="in"/></filter>
</defs>${body}</svg>`;

document.body.style.background = ROOM[style];
document.body.dataset.style = style;
const tag = (where, name, face, s, on) => {
  const el = document.createElement('div');
  el.className = `tag ${where}${on ? ' on' : ''}`;
  el.style.setProperty('--c', TONES[style][s].base);
  const pic = document.createElement('span');
  pic.className = 'pic';
  pic.append(face);
  el.append(pic, name);
  return el;
};
const row = (...kids) => {
  const el = document.createElement('div');
  el.className = 'line';
  el.append(...kids);
  return el;
};
const menu = document.createElement('div');
menu.className = 'menu';
menu.innerHTML = '<i></i><i></i><i></i>';
const holder = document.createElement('div');
holder.innerHTML = svg;
const table = document.createElement('div');
table.className = 'table';
table.append(
  row(tag('l', 'Bunty', portrait('bruno'), 1), menu, tag('r', 'Meera', portrait('mei'), 2)),
  holder.firstElementChild,
  row(tag('l', 'Asha', personPicture('p5'), 0, true), tag('r', 'Jinx', portrait('jinx'), 3)),
);
const roll = document.createElement('div');
roll.className = 'rollbar';
roll.textContent = 'Roll';
document.body.append(table, roll);
document.title = 'ready';
