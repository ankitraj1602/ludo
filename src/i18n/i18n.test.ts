import { describe, expect, it } from 'vitest';
import { LEVEL_IDS } from '../ai/bots';
import { BOT_IDS, CAST } from '../ai/cast';
import { MODES, rulesFor } from '../engine/game';
import { TRACK_IDS } from '../engine/snakes';
import { ART_IDS } from '../view/art';
import { en } from './en';
import { choose, LANGUAGE_IDS, language, languageName, m, setLanguage, startLanguage } from './index';

/** Every text in a catalogue, with where it is. A function is called with stand-ins to see what it says. */
function texts(node: unknown, path = ''): [string, string][] {
  if (typeof node === 'string') return [[path, node]];
  if (Array.isArray(node)) return node.flatMap((item, i) => texts(item, `${path}[${i}]`));
  if (typeof node === 'object' && node !== null)
    return Object.entries(node).flatMap(([key, value]) => texts(value, path ? `${path}.${key}` : key));
  return [];
}

describe('the language of the app', () => {
  it('picks the language the phone asks for, by its exact name or its family', () => {
    expect(choose(['hi-IN', 'en'], ['en', 'hi'])).toBe('hi');
    expect(choose(['pt'], ['en', 'pt-BR'])).toBe('pt-BR');
    expect(choose(['EN-gb'], ['en'])).toBe('en');
    expect(choose(['fr', 'de'], ['en', 'hi'])).toBeNull();
    expect(choose([], ['en'])).toBeNull();
    expect(choose([''], ['en'])).toBeNull();
  });

  it('starts in English when the phone wants a language it does not have, and stays what it is set to', () => {
    startLanguage(['xx-YY']);
    expect(language()).toBe('en');
    expect(m).toBe(en);
    for (const id of LANGUAGE_IDS) {
      setLanguage(id, false);
      expect(language()).toBe(id);
      expect(languageName(id).length).toBeGreaterThan(0);
    }
    setLanguage('en', false);
  });
});

describe('the English catalogue', () => {
  it('has no empty text', () => {
    const all = texts(en);
    expect(all.length).toBeGreaterThan(200);
    for (const [where, text] of all) expect(text.trim(), where).not.toBe('');
  });

  it('has words for every level, game, board, drawing and member of the cast, and for nothing else', () => {
    expect(Object.keys(en.levels).sort()).toEqual([...LEVEL_IDS].sort());
    expect(Object.keys(en.modes).sort()).toEqual(Object.keys(MODES).sort());
    expect(Object.keys(en.tracks).sort()).toEqual([...TRACK_IDS].sort());
    expect(Object.keys(en.art).sort()).toEqual([...ART_IDS].sort());
    expect(Object.keys(en.cast).sort()).toEqual([...BOT_IDS].sort());
  });

  it('calls the cast what the game server calls them', () => {
    // The server names computer players in a game it runs; English is the language it does that in.
    for (const id of BOT_IDS) expect(en.cast[id].name).toBe(CAST[id].name);
  });

  it('says a number of things in the singular and in the plural', () => {
    expect(en.rules(rulesFor('rush', 6))).toContain('1 token home');
    expect(en.rules(rulesFor('classic', 4))).toContain('4 tokens home');
    expect(en.rules(rulesFor('surge', 4))).toContain('powers');
    expect(en.groups.shared('Ludo', 1)).toContain('1 game');
    expect(en.groups.shared('Ludo', 2)).toContain('2 games');
    expect(en.hud.wins(['Asha'])).toBe('Asha wins!');
    expect(en.hud.wins(['Asha', 'Ravi'])).toBe('Asha & Ravi win!');
  });
});
