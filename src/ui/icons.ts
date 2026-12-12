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
  check: '<path d="M5 12.6l4.5 4.4L19 7.5"/>',
  trophy:
    '<path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 5.5H4.6c0 3 1.2 4.6 3.4 5"/><path d="M16.5 5.5h2.9c0 3-1.2 4.6-3.4 5"/><path d="M12 14v3.5"/><path d="M8.5 20h7"/><path d="M9.5 17.5h5"/>',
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
