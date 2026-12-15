// The small pictures beside the words. They are drawn here, as lines in the
// colour of the words they stand with, so that they look the same on every
// phone and in every look. (The faces on a phone's own keyboard do neither.)

const NS = 'http://www.w3.org/2000/svg';
/** A dot: a line of no length, which round ends make into a spot. */
const dot = (x: number, y: number): string => `<path d="M${x} ${y}h.01" stroke-width="2.6"/>`;

// Every picture is drawn on a 24 by 24 grid with a line 2 wide.
const PATHS = {
  die: `<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/>${dot(8.5, 8.5)}${dot(12, 12)}${dot(15.5, 15.5)}`,
  friends:
    '<circle cx="9" cy="8.2" r="3.3"/><path d="M2.8 19.8c0-3.5 2.8-5.8 6.2-5.8s6.2 2.3 6.2 5.8"/><path d="M15.6 5.4a3 3 0 0 1 0 5.6"/><path d="M17.6 14.4c2.2.6 3.6 2.4 3.6 5"/>',
  me: '<circle cx="12" cy="8" r="3.7"/><path d="M4.6 20.4c0-4 3.3-6.4 7.4-6.4s7.4 2.4 7.4 6.4"/>',
  computer: `<rect x="4" y="8" width="16" height="11.5" rx="3.5"/><path d="M12 8V5"/>${dot(12, 3.8)}${dot(9, 13)}${dot(15, 13)}<path d="M10 16.4h4"/>`,
  phone: '<rect x="6.5" y="2.8" width="11" height="18.4" rx="2.8"/><path d="M10.6 17.8h2.8"/>',
  online:
    '<circle cx="12" cy="12" r="8.8"/><path d="M3.2 12h17.6"/><path d="M12 3.2c3 3.2 3 14.4 0 17.6"/><path d="M12 3.2c-3 3.2-3 14.4 0 17.6"/>',
  invite:
    '<circle cx="10" cy="8" r="3.7"/><path d="M3 20.4c0-4 3-6.4 7-6.4 1.3 0 2.5.2 3.5.7"/><path d="M18 14.5v6"/><path d="M15 17.5h6"/>',
  number: `<rect x="3" y="5.5" width="18" height="13" rx="3.5"/>${dot(7.6, 10)}${dot(12, 10)}${dot(16.4, 10)}${dot(7.6, 14)}${dot(12, 14)}${dot(16.4, 14)}`,
  arrow: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
  back: '<path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/>',
  chevron: '<path d="M9.5 5.5l6.5 6.5-6.5 6.5"/>',
  go: '<path d="M8.5 5.6v12.8l10.5-6.4z" fill="currentColor"/>',
  again: '<path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5"/><path d="M19.8 4.2v4.6h-4.6"/>',
  statistics: '<path d="M5.5 20v-8"/><path d="M12 20V4.5"/><path d="M18.5 20v-5"/>',
  medal:
    '<circle cx="12" cy="14.6" r="5.6"/><path d="M8.3 3.2l2 5.8"/><path d="M15.7 3.2l-2 5.8"/><path d="M12 12.3v4.6"/><path d="M10.7 13.4l1.3-1.1"/>',
  themes: `<path d="M12 3.2a8.8 8.8 0 1 0 0 17.6c1.5 0 2.1-1.1 1.6-2.3-.6-1.5.4-2.9 2-2.9h1.9a3.3 3.3 0 0 0 3.3-3.3c0-5.1-3.9-9.1-8.8-9.1z"/>${dot(7.6, 11.5)}${dot(10.4, 7.6)}${dot(15.2, 8.2)}`,
  settings:
    '<path d="M4 7.5h8.5"/><path d="M17.5 7.5H20"/><circle cx="15" cy="7.5" r="2.3"/><path d="M4 16.5h2.5"/><path d="M11.5 16.5H20"/><circle cx="9" cy="16.5" r="2.3"/>',
  data: '<path d="M12 3l7.5 2.9v5.4c0 4.6-3.1 8-7.5 9.7-4.4-1.7-7.5-5.1-7.5-9.7V5.9z"/><path d="M8.8 12l2.3 2.3 4.3-4.7"/>',
  pencil: '<path d="M5 19l1-4L16.500 4.500a2.100 2.100 0 0 1 3 3L9 18z"/><path d="M14.500 6.500l3 3"/>',
  vibrate: '<rect x="8" y="4" width="8" height="16" rx="2"/><path d="M4.500 9v6M19.500 9v6M2 10.500v3M22 10.500v3"/>',
  check: '<path d="M5 12.6l4.5 4.4L19 7.5"/>',
  trophy:
    '<path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 5.5H4.6c0 3 1.2 4.6 3.4 5"/><path d="M16.5 5.5h2.9c0 3-1.2 4.6-3.4 5"/><path d="M12 14v3.5"/><path d="M8.5 20h7"/><path d="M9.5 17.5h5"/>',
  leave: '<path d="M14 4.5H7.5A2.5 2.5 0 0 0 5 7v10a2.5 2.5 0 0 0 2.5 2.5H14"/><path d="M10.5 12H20"/><path d="M16.5 8.5L20 12l-3.5 3.5"/>',
  sound: '<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18 6.5a7.8 7.8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z"/><path d="M16 9.5l5 5"/><path d="M21 9.5l-5 5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3"/>',
  micOff: '<path d="M9 9.5V6a3 3 0 0 1 6 0v5"/><path d="M5.5 11.5a6.5 6.5 0 0 0 10.5 5.1"/><path d="M12 18v3"/><path d="M4 4l16 16"/>',
  smile: `<circle cx="12" cy="12" r="8.8"/><path d="M8.3 14a4.3 4.3 0 0 0 7.4 0"/>${dot(9, 9.8)}${dot(15, 9.8)}`,
  everyone:
    '<circle cx="12" cy="8.5" r="3"/><path d="M6.5 19.5c0-3.2 2.4-5.3 5.5-5.3s5.5 2.1 5.5 5.3"/><path d="M5.8 6.2a2.5 2.5 0 0 0 0 4.8"/><path d="M2.6 17.5c0-2.2 1-3.8 2.7-4.5"/><path d="M18.2 6.2a2.5 2.5 0 0 1 0 4.8"/><path d="M21.4 17.5c0-2.2-1-3.8-2.7-4.5"/>',
  pawn: '<circle cx="12" cy="6.5" r="3.2"/><path d="M9.5 10.5h5"/><path d="M10.3 10.5c-.2 3.5-1.2 6-3.3 8.5h10c-2.1-2.5-3.1-5-3.3-8.5"/><path d="M6 20.5h12"/>',
  star: '<path d="M12 3.6l2.5 5.3 5.8.7-4.3 4 1.1 5.8-5.1-2.9-5.1 2.9 1.1-5.8-4.3-4 5.8-.7z" fill="currentColor"/>',
  home: '<path d="M4 11.2L12 4.5l8 6.7"/><path d="M6.2 9.8v9.7h11.6V9.8"/><path d="M10 19.5v-5h4v5"/>',
  clock: '<circle cx="12" cy="13.2" r="7.3"/><path d="M12 9.5v3.9l2.6 1.6"/><path d="M9.8 3.2h4.4"/>',
  bolt: '<path d="M13.2 3L6 13.2h5.2L10.2 21 18 10.4h-5.4z" fill="currentColor"/>',
  globe:
    '<circle cx="12" cy="12" r="8.6"/><path d="M3.4 12h17.2"/><path d="M12 3.4c2.8 2.6 4.1 5.4 4.1 8.6s-1.3 6-4.1 8.6c-2.8-2.6-4.1-5.4-4.1-8.6S9.2 6 12 3.4z"/>',
  flame:
    '<path d="M12 21c-3.6 0-6.2-2.5-6.2-5.9 0-2.6 1.5-4.3 3-6.1.9 1 1.5 1.7 1.9 2.7C10.9 8.5 12 6 14 3.5c.4 3.2 4.2 5.9 4.2 11.2 0 3.6-2.6 6.3-6.2 6.3z"/>',
  chart: '<path d="M4 19.5h16"/><path d="M5.5 15.5l4.3-4.5 3.4 3 5.3-6.5"/><path d="M15 7.5h3.5V11"/>',
  crown: '<path d="M4.5 17.5L3.3 8.2 8 11.8l4-6.3 4 6.3 4.7-3.6-1.2 9.3z"/><path d="M5 20.3h14"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  trash: '<path d="M4.5 7h15"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7l.9 12.5h9.2L17.5 7"/><path d="M10.2 11v5"/><path d="M13.8 11v5"/>',
  share:
    '<circle cx="6.5" cy="12" r="2.5"/><circle cx="17" cy="6" r="2.5"/><circle cx="17" cy="18" r="2.5"/><path d="M8.7 10.8l6.1-3.5"/><path d="M8.7 13.2l6.1 3.5"/>',
  wait: '<path d="M7 3.5h10"/><path d="M7 20.5h10"/><path d="M8 3.5c0 4.5 4 5.5 4 8.5s-4 4-4 8.5"/><path d="M16 3.5c0 4.5-4 5.5-4 8.5s4 4 4 8.5"/>',
  cross: '<path d="M6.5 6.5l11 11"/><path d="M17.5 6.5l-11 11"/>',
  flag: '<path d="M6 21V4"/><path d="M6 5h11l-2.5 3.5 2.5 3.5H6"/>',
  ladder: '<path d="M8 3v18"/><path d="M16 3v18"/><path d="M8 7h8"/><path d="M8 12h8"/><path d="M8 17h8"/>',
  snake: `<path d="M17 5.5c-4.5-2-9 0-9 3s8 3 8 6.5-5 4.5-9.5 3"/>${dot(16.2, 4.4)}`,
  menu: '<path d="M5 7h14"/><path d="M5 12h14"/><path d="M5 17h14"/>',
  room: '<path d="M4 11.2L12 4l8 7.2"/><path d="M6.2 9.8V20h11.6V9.8"/><path d="M10 20v-5.5h4V20"/>',
} as const;

export type IconId = keyof typeof PATHS;

/** One of the pictures, as an element that takes its size and colour from where it is put. */
export function icon(id: IconId, cls = ''): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls ? `ico ${cls}` : 'ico');
  svg.setAttribute('aria-hidden', 'true');
  // What is put in is written above and nowhere else: no word from a player ever comes this way.
  svg.innerHTML = PATHS[id];
  return svg;
}
