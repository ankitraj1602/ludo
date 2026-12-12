// The microphone and the loudspeaker, as far as voice notes need them.
//
// Recording: the microphone is asked for when the player presses the button
// and let go of the moment they release it. It is never held open between
// voice notes, so the phone's own "microphone in use" sign shows only while
// the player is in fact speaking.
//
// The sound is recorded as the phone's browser records speech (Opus, where
// it can), at a rate that is plenty for a voice and small on a slow network:
// five seconds come to some ten kilobytes.

import { VOICE_CODECS, VOICE_MOST, VOICE_MS } from '../table/protocol';

/** A voice note as it was recorded. `codec` is the place of its format in VOICE_CODECS. */
export interface Recorded {
  sound: Uint8Array;
  codec: number;
  ms: number;
}

/** Shorter than this is a slip of the thumb, not a voice note. */
export const SHORTEST_MS = 500;
const BITS_PER_SECOND = 16_000;

/** The format this phone records in, as its place in VOICE_CODECS; -1 if it cannot record at all. */
function recordable(): number {
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return -1;
  return VOICE_CODECS.findIndex((type) => MediaRecorder.isTypeSupported(type));
}

/** Whether this phone can record a voice note at all. */
export const canRecord = (): boolean => recordable() >= 0;

export class Recorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private began = 0;
  private codec = 0;
  private limit = 0;
  /** Goes up with every start and every end, so that what a slow answer comes back to can be told. */
  private turn = 0;

  /** Called when the longest a voice note may be has passed while recording. */
  onFull: () => void = () => {};

  get recording(): boolean {
    return this.recorder?.state === 'recording';
  }

  /**
   * Ask for the microphone and begin. 'denied': the player, or the phone's
   * settings, said no. 'stopped': the button was let go before the microphone
   * was there. 'failed': anything else.
   */
  async start(): Promise<'ok' | 'denied' | 'stopped' | 'failed'> {
    this.cancel();
    const turn = ++this.turn;
    const codec = recordable();
    if (codec < 0) return 'failed';
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      const name = (err as { name?: string } | null)?.name;
      return name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'failed';
    }
    if (turn !== this.turn) {
      for (const track of stream.getTracks()) track.stop();
      return 'stopped';
    }
    try {
      const recorder = new MediaRecorder(stream, { mimeType: VOICE_CODECS[codec], audioBitsPerSecond: BITS_PER_SECOND });
      this.chunks = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) this.chunks.push(e.data);
      };
      recorder.start();
      this.stream = stream;
      this.recorder = recorder;
      this.codec = codec;
      this.began = performance.now();
      this.limit = window.setTimeout(() => this.onFull(), VOICE_MS);
      return 'ok';
    } catch {
      for (const track of stream.getTracks()) track.stop();
      return 'failed';
    }
  }

  /** Stop, and hand over what was recorded. Null if there is nothing fit to send: too short, too large, or nothing at all. */
  async stop(): Promise<Recorded | null> {
    const recorder = this.recorder;
    if (!recorder) {
      this.cancel();
      return null;
    }
    const ms = Math.min(performance.now() - this.began, VOICE_MS);
    const { codec, chunks } = this;
    const ended = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });
    try {
      recorder.stop();
    } catch {
      this.cancel();
      return null;
    }
    this.release();
    await ended;
    if (ms < SHORTEST_MS) return null;
    const sound = new Uint8Array(await new Blob(chunks).arrayBuffer());
    return sound.byteLength > 0 && sound.byteLength <= VOICE_MOST ? { sound, codec, ms } : null;
  }

  /** Stop and throw away what was recorded. */
  cancel(): void {
    this.turn++;
    try {
      this.recorder?.stop();
    } catch {
      /* it had stopped already */
    }
    this.release();
  }

  /** Let go of the microphone. */
  private release(): void {
    clearTimeout(this.limit);
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = null;
    this.recorder = null;
  }
}

/**
 * Plays voice notes one after another, so that two people talking at once
 * can both be understood.
 */
export class Speaker {
  private queue: { sound: Uint8Array; codec: number; began: () => void; ended: () => void }[] = [];
  private playing: HTMLAudioElement | null = null;

  /** Play a voice note when the ones before it are done. `began` and `ended` are called as it starts and stops. */
  play(sound: Uint8Array, codec: number, began: () => void = () => {}, ended: () => void = () => {}): void {
    this.queue.push({ sound, codec, began, ended });
    if (!this.playing) this.next();
  }

  /** Stop what is playing and forget what was waiting. */
  hush(): void {
    this.queue = [];
    const audio = this.playing;
    if (!audio) return;
    audio.pause();
    audio.dispatchEvent(new Event('ended'));
  }

  private next(): void {
    const note = this.queue.shift();
    if (!note) return;
    const url = URL.createObjectURL(new Blob([note.sound.slice()], { type: VOICE_CODECS[note.codec] ?? VOICE_CODECS[0] }));
    const audio = new Audio(url);
    this.playing = audio;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(guard);
      URL.revokeObjectURL(url);
      if (this.playing === audio) this.playing = null;
      note.ended();
      this.next();
    };
    // A sound that never says it has ended must not hold up the ones behind it.
    const guard = window.setTimeout(finish, VOICE_MS + 3000);
    audio.onended = finish;
    audio.onerror = finish;
    audio.play().then(note.began, finish);
  }
}
