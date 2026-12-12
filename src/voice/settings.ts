// What this phone has been told about voice notes: whether its player has
// said yes to them, whose it plays, and who is muted.
//
// All of it is the listener's own business and stays on the phone. The server
// passes every voice note on to everybody it is for; whether it is played is
// decided here, which is why muting somebody needs no word to anybody, and
// cannot be found out by the one who is muted.

import { load, save } from '../storage';
import { cleanName } from '../table/protocol';

/** Whose voice notes the player hears. */
export type Hearing = 'everyone' | 'friends' | 'nobody';
export const HEARINGS: readonly Hearing[] = ['everyone', 'friends', 'nobody'];

/**
 * A player this phone does not want to hear. `id` is what the server lets
 * this phone know them by: a friend's player number, or for a stranger a
 * mark that only this phone is given for them (see `tag` in the protocol).
 */
export interface Muted {
  id: string;
  name: string;
  at: number;
}

export interface VoiceSettings {
  /** The player has been shown what voice notes are, and said yes. Asked once, before the phone's own question about the microphone. */
  accepted: boolean;
  hearing: Hearing;
  /** The first voice note from a stranger brings a question. This says it has been answered. */
  asked: boolean;
  /** Newest first. */
  muted: Muted[];
  /** The player's own voice notes are switched off until then (milliseconds since 1970), because several people reported them. */
  off: number;
}

/** More than anybody mutes; the oldest go when there are more. */
export const MOST_MUTED = 100;
const KEY = 'voice';
const ID = /^[a-f0-9]{16,64}$/;
const isId = (x: unknown): x is string => typeof x === 'string' && ID.test(x);

/** What is stored, made safe to use: it may be from an older version, or damaged. */
export function cleanVoice(raw: unknown): VoiceSettings {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const seen = new Set<string>();
  const muted: Muted[] = [];
  for (const item of Array.isArray(o.muted) ? o.muted : []) {
    const m = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
    if (!isId(m.id) || seen.has(m.id) || muted.length >= MOST_MUTED) continue;
    seen.add(m.id);
    muted.push({ id: m.id, name: cleanName(m.name), at: Number.isSafeInteger(m.at) ? (m.at as number) : 0 });
  }
  return {
    accepted: o.accepted === true,
    hearing: HEARINGS.includes(o.hearing as Hearing) ? (o.hearing as Hearing) : 'everyone',
    asked: o.asked === true,
    muted,
    off: Number.isSafeInteger(o.off) && (o.off as number) > 0 ? (o.off as number) : 0,
  };
}

export const voiceSettings = (): VoiceSettings => cleanVoice(load(KEY));

export function setVoice(change: Partial<VoiceSettings>): VoiceSettings {
  const next = cleanVoice({ ...voiceSettings(), ...change });
  save(KEY, next);
  return next;
}

export const isMuted = (id: string | undefined, settings = voiceSettings()): boolean => !!id && settings.muted.some((m) => m.id === id);

/** Stop hearing a player: their voice notes and their reactions, in this game and in any later one. */
export function mute(id: string, name: string, now = Date.now()): void {
  if (!isId(id)) return;
  const { muted } = voiceSettings();
  setVoice({ muted: [{ id, name, at: now }, ...muted.filter((m) => m.id !== id)].slice(0, MOST_MUTED) });
}

export function unmute(id: string): void {
  setVoice({ muted: voiceSettings().muted.filter((m) => m.id !== id) });
}

/** What becomes of a voice note that has arrived: it is played, held while the player is asked, or dropped. */
export type Verdict = 'play' | 'ask' | 'drop';

/**
 * Whether a voice note is played. `id` is how the phone knows the speaker,
 * if it does; `stranger` says the game is one with anyone, not a room of
 * friends.
 */
export function verdict(settings: VoiceSettings, from: { id?: string; stranger: boolean }): Verdict {
  if (settings.hearing === 'nobody' || isMuted(from.id, settings)) return 'drop';
  if (!from.stranger) return 'play';
  if (settings.hearing === 'friends') return 'drop';
  // Friends are heard from the start. The first stranger ever is not, until the player has said so.
  return settings.asked ? 'play' : 'ask';
}

/** The player's answer to the question a stranger's first voice note brought. */
export function answerStrangers(listen: boolean): VoiceSettings {
  return setVoice({ asked: true, hearing: listen ? 'everyone' : 'friends' });
}

/** Whether the player's own voice notes are switched off right now. */
export const voiceIsOff = (now = Date.now(), settings = voiceSettings()): boolean => settings.off > now;
