import { beforeEach, describe, expect, it } from 'vitest';
import { pack, unpack } from '../carry';
import { identify } from '../player';
import { save } from '../storage';
import { answerStrangers, cleanVoice, isMuted, MOST_MUTED, mute, setVoice, unmute, verdict, voiceIsOff, voiceSettings } from './settings';

beforeEach(() => {
  // The tests run outside a browser, so they bring their own storage.
  const data = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
});

const id = (n: number): string => n.toString(16).padStart(24, '0');
const friend = { id: id(1), stranger: false };
const stranger = { id: id(2), stranger: true };

describe('what this phone has been told about voice notes', () => {
  it('starts with nothing said: not accepted, everyone heard, nobody muted', () => {
    expect(voiceSettings()).toEqual({ accepted: false, hearing: 'everyone', asked: false, muted: [], off: 0 });
  });

  it('plays friends from the start, and asks once before the first stranger', () => {
    expect(verdict(voiceSettings(), friend)).toBe('play');
    expect(verdict(voiceSettings(), stranger)).toBe('ask');
    answerStrangers(true);
    expect(verdict(voiceSettings(), stranger)).toBe('play');
    expect(voiceSettings()).toMatchObject({ asked: true, hearing: 'everyone' });
  });

  it('remembers "not from strangers", and still plays friends', () => {
    answerStrangers(false);
    expect(verdict(voiceSettings(), stranger)).toBe('drop');
    expect(verdict(voiceSettings(), friend)).toBe('play');
    // Changed under Me, strangers are heard without being asked again.
    setVoice({ hearing: 'everyone', asked: true });
    expect(verdict(voiceSettings(), stranger)).toBe('play');
  });

  it('plays nobody when that is the choice', () => {
    setVoice({ hearing: 'nobody' });
    expect(verdict(voiceSettings(), friend)).toBe('drop');
    expect(verdict(voiceSettings(), stranger)).toBe('drop');
  });

  it('drops a muted player, friend or stranger, until they are unmuted', () => {
    answerStrangers(true);
    mute(friend.id, 'Ravi', 1000);
    mute(stranger.id, 'Mina', 2000);
    expect(verdict(voiceSettings(), friend)).toBe('drop');
    expect(verdict(voiceSettings(), stranger)).toBe('drop');
    expect(isMuted(friend.id)).toBe(true);
    expect(voiceSettings().muted).toEqual([
      { id: stranger.id, name: 'Mina', at: 2000 },
      { id: friend.id, name: 'Ravi', at: 1000 },
    ]);
    // Muted again, somebody is still in the list once.
    mute(friend.id, 'Ravi', 3000);
    expect(voiceSettings().muted.map((m) => m.id)).toEqual([friend.id, stranger.id]);
    unmute(friend.id);
    expect(verdict(voiceSettings(), friend)).toBe('play');
    expect(isMuted(friend.id)).toBe(false);
    // Somebody the phone has no way to know again cannot be muted, and is not taken for muted.
    mute('', 'Nobody');
    expect(isMuted(undefined)).toBe(false);
    expect(voiceSettings().muted.length).toBe(1);
  });

  it('keeps the newest of more muted players than anybody has', () => {
    for (let n = 0; n < MOST_MUTED + 5; n++) mute(id(100 + n), `P${n}`, n);
    const { muted } = voiceSettings();
    expect(muted.length).toBe(MOST_MUTED);
    expect(muted[0].name).toBe(`P${MOST_MUTED + 4}`);
    expect(isMuted(id(100))).toBe(false);
  });

  it("knows until when the player's own voice notes are switched off", () => {
    expect(voiceIsOff(1000)).toBe(false);
    setVoice({ off: 5000 });
    expect(voiceIsOff(4999)).toBe(true);
    expect(voiceIsOff(5000)).toBe(false);
  });

  it('makes whatever is stored safe to use', () => {
    expect(cleanVoice(null)).toEqual(voiceSettings());
    expect(cleanVoice('voice')).toEqual(voiceSettings());
    save('voice', {
      accepted: 'yes',
      hearing: 'the walls',
      asked: 1,
      off: -5,
      muted: [
        { id: id(1), name: 'Ravi', at: 7 },
        { id: id(1), name: 'Ravi again' },
        { id: 'not an id', name: 'X' },
        'somebody',
        { id: id(3) },
      ],
    });
    expect(voiceSettings()).toEqual({
      accepted: false,
      hearing: 'everyone',
      asked: false,
      off: 0,
      muted: [
        { id: id(1), name: 'Ravi', at: 7 },
        { id: id(3), name: 'Player', at: 0 },
      ],
    });
  });

  it('stays behind when another player moves in to the phone', async () => {
    await identify();
    const moving = pack()!;
    setVoice({ accepted: true, off: 9_999_999_999_999 });
    mute(id(1), 'Ravi');
    expect(unpack(moving)).toBe(true);
    expect(voiceSettings()).toEqual({ accepted: false, hearing: 'everyone', asked: false, muted: [], off: 0 });
  });
});
