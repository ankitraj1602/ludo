import { describe, expect, it } from 'vitest';
import { lastSquare, TRACK_IDS, TRACKS } from '../engine/snakes';
import { ART_IDS, ART_LABEL, artOf, artUrl, linkOf } from './art';

describe('the drawings on the squares', () => {
  it('has a file for every drawing, and no file that nothing uses', () => {
    const files = Object.keys(import.meta.glob('./art/*.svg')).map((path) => path.slice('./art/'.length, -'.svg'.length));
    expect(files.sort()).toEqual([...ART_IDS].sort());
    for (const id of ART_IDS) {
      expect(artUrl(id)).toContain(`${id}`);
      expect(ART_LABEL[id].length).toBeGreaterThan(0);
    }
  });

  for (const id of TRACK_IDS) {
    const track = TRACKS[id];
    const art = artOf(track);

    it(`${id}: gives both ends of every ladder and snake a drawing, each pair its own`, () => {
      const stories = [...track.ladders, ...track.snakes].map(([from, to]) => `${art.get(from)}>${art.get(to)}`);
      expect(stories.every((story) => !story.includes('undefined'))).toBe(true);
      expect(new Set(stories).size).toBe(stories.length);
      // No drawing is on two squares: a square is known by its drawing.
      expect(new Set(art.values()).size).toBe(art.size);
    });

    it(`${id}: leaves the first and the last square alone, and most plain squares plain`, () => {
      const last = lastSquare(track);
      expect(art.has(1)).toBe(false);
      expect(art.has(last)).toBe(false);
      expect([...art.keys()].every((n) => n > 1 && n < last)).toBe(true);
      const ends = 2 * (track.ladders.length + track.snakes.length);
      const plain = art.size - ends;
      expect(plain).toBeGreaterThan(0);
      expect(plain).toBeLessThan((last - ends) / 4);
    });

    it(`${id}: is the same board every time`, () => {
      expect([...artOf(track)]).toEqual([...art]);
    });
  }

  it('knows the ladder or snake a square belongs to, from either end', () => {
    const track = TRACKS.climb;
    const [from, to] = track.ladders[0];
    expect(linkOf(track, from)).toEqual({ kind: 'ladder', from, to });
    expect(linkOf(track, to)).toEqual({ kind: 'ladder', from, to });
    const [head, tail] = track.snakes[0];
    expect(linkOf(track, tail)).toEqual({ kind: 'snake', from: head, to: tail });
    expect(linkOf(track, 2)).toBeNull();
  });
});
