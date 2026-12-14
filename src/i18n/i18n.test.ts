import { describe, expect, it } from 'vitest';
import { LEVEL_IDS } from '../ai/bots';
import { BOT_IDS, CAST } from '../ai/cast';
import { MODES, rulesFor } from '../engine/game';
import { TRACK_IDS } from '../engine/snakes';
import { ART_IDS } from '../view/art';
import { en } from './en';
import { hi } from './hi';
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

  it('speaks Hindi to a phone that is set to Hindi, and English to one set to anything else', () => {
    startLanguage(['hi-IN', 'en-IN']);
    expect(language()).toBe('hi');
    expect(m).toBe(hi);
    startLanguage(['ta-IN', 'en-IN']);
    expect(language()).toBe('en');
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

describe.each([
  ['English', en],
  ['Hindi', hi],
])('the %s catalogue', (_name, words) => {
  it('has no empty text', () => {
    const all = texts(words);
    expect(all.length).toBeGreaterThan(200);
    for (const [where, text] of all) expect(text.trim(), where).not.toBe('');
  });

  it('has words for every level, game, board, drawing and member of the cast, and for nothing else', () => {
    expect(Object.keys(words.levels).sort()).toEqual([...LEVEL_IDS].sort());
    expect(Object.keys(words.modes).sort()).toEqual(Object.keys(MODES).sort());
    expect(Object.keys(words.tracks).sort()).toEqual([...TRACK_IDS].sort());
    expect(Object.keys(words.art).sort()).toEqual([...ART_IDS].sort());
    expect(Object.keys(words.cast).sort()).toEqual([...BOT_IDS].sort());
  });

  it('says the same things as the English one, in the same places', () => {
    expect(texts(words).map(([where]) => where)).toEqual(texts(en).map(([where]) => where));
  });
});

describe('the Hindi catalogue', () => {
  it('leaves nothing in English but names the world writes in English', () => {
    // A text with no Devanagari in it is one that was forgotten, unless it is a name or has no letters at all.
    const asItIs = ['WhatsApp', 'Telegram', 'Ludo', 'ltr'];
    for (const [where, text] of texts(hi)) {
      if (asItIs.includes(text) || !/[A-Za-z]/.test(text)) continue;
      expect(/[\u0900-\u097F]/.test(text), `${where}: ${text}`).toBe(true);
    }
  });

  it('says who won without saying whether they are a man or a woman, and counts tokens', () => {
    expect(hi.hud.wins(['आशा'])).toBe('आशा की जीत!');
    expect(hi.hud.wins(['आशा', 'रवि'])).toBe('आशा और रवि की जीत!');
    expect(hi.rules(rulesFor('rush', 6))).toContain('1 गोटी घर');
    expect(hi.rules(rulesFor('classic', 4))).toContain('4 गोटियाँ घर');
  });
});

describe('the English catalogue', () => {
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
