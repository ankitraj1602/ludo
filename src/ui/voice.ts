// Voice notes in the game on show: the microphone button, whose note is
// playing, and what the player can do about somebody they would rather not
// hear.
//
// The rules of who may send what are the server's (see `voice` in
// table/table.ts). What is decided here is this phone's own: whether its
// player has said yes to voice notes, whether a note that arrived is played
// (voice/settings.ts), and what the button looks like meanwhile.

import { language, m } from '../i18n';
import { PRIVACY_URL } from '../net/data';
import type { SeatInfo } from '../session';
import { packVoice, VOICE_MS, VOICE_REST_MS, VOICE_TO } from '../table/protocol';
import { sfx } from '../view/audio';
import { answerStrangers, isMuted, mute, setVoice, unmute, verdict, voiceIsOff, voiceSettings } from '../voice/settings';
import { canRecord, Recorder, Speaker } from '../voice/sound';
import { h } from './dom';
import type { Hud, VoiceHandlers } from './hud';
import { icon } from './icons';
import type { Shell } from './shell';
import { button } from './widgets';

/** The game voice notes are sent and heard in, as far as they are concerned. */
export interface VoiceTable {
  /** The seats, as the game on show has them. */
  seats: SeatInfo[];
  /** A game with anyone, as opposed to a room of friends. */
  strangers: boolean;
  /** Alternate seats are partners. */
  teams: boolean;
  send(frame: Uint8Array<ArrayBuffer>): void;
  /** Tell the server that this seat's voice note should not have been sent. */
  report(seat: number): void;
}

interface Note {
  sound: Uint8Array;
  codec: number;
}

/** Where the rules for voice notes are to be read, or null in a build without a server. */
const RULES_URL = PRIVACY_URL ? PRIVACY_URL.replace(/privacy$/, 'rules') : null;

export class VoiceDesk {
  private recorder = new Recorder();
  private speaker = new Speaker();
  private table: VoiceTable | null = null;
  /** The last note each seat sent, to be played again when its speaker is tapped. */
  private latest = new Map<number, Note>();
  /** The seats that have sent a voice note in this game, and the ones this phone has reported. */
  private spoke = new Set<number>();
  private reported = new Set<number>();
  /** A stranger's note that waits for the player's answer to whether strangers are heard at all. */
  private held: (Note & { seat: number }) | null = null;
  private pressing = false;
  /** Goes up with every press, so that a slow answer from the microphone can tell whether it is still wanted. */
  private presses = 0;
  /** Who the note being recorded is for: the player's own side only, or everybody. */
  private toTeam = false;
  private restUntil = 0;
  private restTimer = 0;
  /** The sound control's middle state: no voice notes in this game. */
  private quiet = false;

  constructor(
    private shell: Pick<Shell, 'dialog' | 'dismiss' | 'flash'>,
    private hud: Hud,
  ) {
    this.recorder.onFull = () => this.release(false, this.toTeam);
  }

  /** Whether a game with these seats has voice notes: there has to be somebody on another phone. */
  static fits(seats: readonly SeatInfo[]): boolean {
    return seats.some((s) => s.kind === 'human' && s.owner === 'remote');
  }

  /** What the panels round the board need to know and ask. Made before the game is drawn. */
  handlers(teams: boolean): VoiceHandlers {
    return {
      canSpeak: canRecord(),
      teams,
      onHold: (team) => void this.hold(team),
      onRelease: (cancel, team) => void this.release(cancel, team),
      onReplay: (seat) => this.replay(seat),
      onQuiet: (quiet) => {
        this.quiet = quiet;
        if (quiet) this.speaker.hush();
      },
    };
  }

  /** A game with people on other phones is on show. */
  open(table: VoiceTable): void {
    this.close();
    this.table = table;
    this.hud.micState(voiceIsOff() ? 'off' : 'idle');
    for (const info of table.seats) if (isMuted(idOf(info))) this.hud.setMuted(info.seat, true);
  }

  /** The game is put away. */
  close(): void {
    this.table = null;
    this.recorder.cancel();
    this.speaker.hush();
    clearTimeout(this.restTimer);
    this.pressing = false;
    this.presses++;
    this.quiet = false;
    this.restUntil = 0;
    this.held = null;
    this.latest.clear();
    this.spoke.clear();
    this.reported.clear();
  }

  // --------------------------------------------------------------- speaking

  private async hold(team: boolean): Promise<void> {
    if (!this.table || this.pressing) return;
    // Who the note is for is settled when the button goes down: a note that runs its full length is sent without a release.
    this.toTeam = team;
    const settings = voiceSettings();
    if (voiceIsOff(Date.now(), settings)) return this.switchedOff(settings.off);
    if (Date.now() < this.restUntil) return;
    // The first time ever: what voice notes are, before the phone asks about its microphone.
    if (!settings.accepted) return this.introduce();
    this.pressing = true;
    const press = ++this.presses;
    this.hud.micState('wait');
    const began = await this.recorder.start();
    // Let go and pressed again while the microphone was on its way: the later press has taken over.
    if (press !== this.presses) return;
    if (began === 'ok' && this.pressing) return this.hud.micState('recording', VOICE_MS);
    // Let go already, refused, or the microphone would not start.
    this.recorder.cancel();
    this.pressing = false;
    this.hud.micState('idle');
    if (began === 'denied') this.shell.flash(m.voice.denied);
    else if (began === 'failed') this.shell.flash(m.voice.failed);
  }

  private async release(cancel: boolean, team: boolean): Promise<void> {
    if (!this.pressing) return;
    this.pressing = false;
    const table = this.table;
    if (cancel || !this.recorder.recording || !table) {
      // Before the microphone was there, or slid away from the button: nothing is sent.
      const begun = this.recorder.recording;
      this.recorder.cancel();
      this.hud.micState('idle');
      this.shell.flash(cancel && begun ? m.voice.cancelled : m.voice.hold);
      return;
    }
    const note = await this.recorder.stop();
    if (this.table !== table) return;
    if (!note) {
      this.hud.micState('idle');
      return this.shell.flash(m.voice.hold);
    }
    table.send(packVoice(note.sound, team && table.teams ? VOICE_TO.team : VOICE_TO.all, note.codec));
    // The button rests for as long as the server would not pass another one on.
    this.restUntil = Date.now() + VOICE_REST_MS;
    this.hud.micState('resting', VOICE_REST_MS);
    this.restTimer = window.setTimeout(() => {
      if (this.table === table) this.hud.micState(voiceIsOff() ? 'off' : 'idle');
    }, VOICE_REST_MS);
  }

  /** The first time ever: one sheet that says what voice notes are, with one button. */
  private introduce(): void {
    this.shell.dialog(
      h('div', { class: 'voice-pic' }, icon('mic')),
      h('h2', {}, m.voice.title),
      h('p', { class: 'tag' }, m.voice.what(VOICE_MS / 1000)),
      h(
        'p',
        { class: 'fine' },
        m.voice.rule,
        RULES_URL && ' ',
        RULES_URL && h('a', { target: '_blank', rel: 'noopener', href: RULES_URL }, m.voice.rules),
      ),
      button(
        m.voice.allow,
        () => {
          setVoice({ accepted: true });
          this.shell.dismiss();
          this.shell.flash(m.voice.hold);
        },
        'primary',
      ),
      button(m.voice.notNow, () => this.shell.dismiss(), 'ghost'),
    );
  }

  /** The server says the player's voice notes are switched off until then. */
  switchedOff(until: number): void {
    setVoice({ off: until });
    if (!this.table) return;
    this.recorder.cancel();
    this.pressing = false;
    clearTimeout(this.restTimer);
    const off = until > Date.now();
    this.hud.micState(off ? 'off' : 'idle');
    if (off) this.shell.flash(m.voice.offUntil(new Date(until).toLocaleDateString(language(), { weekday: 'long' })));
  }

  // ---------------------------------------------------------------- hearing

  /** A voice note arrived from this seat. */
  heard(seat: number, codec: number, sound: Uint8Array): void {
    const table = this.table;
    const info = table?.seats.find((s) => s.seat === seat);
    if (!table || info?.kind !== 'human' || info.owner !== 'remote') return;
    this.spoke.add(seat);
    // All sound off, or voice notes off for this game: it is not played now, and not kept for later.
    if (this.quiet || sfx.isMuted()) return;
    const what = verdict(voiceSettings(), { id: idOf(info), stranger: table.strangers });
    if (what === 'drop') return;
    if (what === 'play') return this.play(seat, { sound, codec });
    // The first voice note ever from a stranger: it waits while the player is asked, once.
    const asking = !!this.held;
    this.held = { seat, sound, codec };
    if (asking) return;
    const answer = (listen: boolean) => {
      answerStrangers(listen);
      this.shell.dismiss();
      const held = this.held;
      this.held = null;
      if (listen && held && this.table === table) this.play(held.seat, held);
    };
    this.shell.dialog(
      h('div', { class: 'voice-pic' }, icon('mic')),
      h('h2', {}, m.voice.fromStranger(info.name)),
      button(m.voice.listen, () => answer(true), 'primary', 'sound'),
      button(m.voice.notStrangers, () => answer(false), '', 'micOff'),
      h('p', { class: 'fine' }, m.voice.changeLater),
    );
  }

  private play(seat: number, note: Note): void {
    this.latest.set(seat, note);
    this.speaker.play(
      note.sound,
      note.codec,
      () => this.hud.speaking(seat, true),
      () => this.hud.speaking(seat, false),
    );
  }

  /** The speaker on a player's panel was tapped: their latest note, once more. */
  private replay(seat: number): void {
    const note = this.latest.get(seat);
    if (note && !sfx.isMuted()) this.play(seat, note);
  }

  // -------------------------------------------------------- staying in control

  /** Whether this seat's reactions and voice notes are not wanted. */
  ignores(seat: number): boolean {
    return isMuted(idOf(this.table?.seats.find((s) => s.seat === seat)));
  }

  /**
   * What the player can do about the person in this seat: stop hearing them,
   * and, if they are a stranger who has sent a voice note, report it. Buttons
   * for a dialog; none for somebody the phone has no way to know again.
   */
  actions(seat: number, done: () => void): HTMLElement[] {
    const table = this.table;
    const info = table?.seats.find((s) => s.seat === seat);
    const id = idOf(info);
    if (!table || !info || !id) return [];
    const muted = isMuted(id);
    const nodes = [
      button(
        muted ? m.voice.unmute : m.voice.mute,
        () => {
          if (muted) unmute(id);
          else mute(id, info.name);
          this.hud.setMuted(seat, !muted);
          done();
        },
        '',
        muted ? 'sound' : 'mute',
      ),
      h('p', { class: 'fine' }, m.voice.muteNote),
    ];
    if (table.strangers && this.spoke.has(seat) && !this.reported.has(seat)) {
      nodes.push(
        button(
          m.voice.report,
          () => {
            this.reported.add(seat);
            table.report(seat);
            // Whoever reports somebody does not want to hear them again either.
            mute(id, info.name);
            this.hud.setMuted(seat, true);
            done();
            this.shell.flash(m.voice.reported);
          },
          '',
          'flag',
        ),
        h('p', { class: 'fine' }, m.voice.reportNote),
      );
    }
    return nodes;
  }
}

/** What this phone knows a person on another phone by: a friend's player number, or the mark it is given for a stranger. */
const idOf = (info: SeatInfo | undefined): string | undefined =>
  info?.kind === 'human' && info.owner === 'remote' ? (info.pid ?? info.tag) : undefined;
