import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** The texts of one kind in the store listing: English, then Hindi. */
const texts = (kind: string): string[] => {
  const listing = readFileSync('docs/store/listing.md', 'utf8').replace(/\r/g, '');
  return listing
    .split(`\n### ${kind}\n`)
    .slice(1)
    .map((rest) => rest.split(/\n##/)[0].trim());
};

it.each([
  ['Title', 30],
  ['Short description', 80],
  ['Full description', 4000],
])('the store takes each %s, of %i characters at most', (kind, most) => {
  const found = texts(kind);
  expect(found.length).toBe(2);
  for (const text of found) {
    expect(text.length).toBeGreaterThan(0);
    expect(text.length).toBeLessThanOrEqual(most);
  }
});
