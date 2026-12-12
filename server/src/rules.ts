// The rules for voice notes, as a page anybody can read. The app links to it
// from the sheet a player says yes to before their first voice note.
//
// The numbers in it are the ones the code works with. Whoever changes those
// (protocol.ts for the length of a note, voice.ts for what a report does)
// changes this page in the same commit, and the date at its top.

import { VOICE_MS } from '../../src/table/protocol';
import { APP, pageOf, reachOf } from './pages';
import type { Env } from './shared';
import { REPORT_WINDOW_MS, REPORTS_TO_SILENCE, VOICE_OFF_MS } from './voice';

const UPDATED = '12 December 2026';
const DAY_MS = 24 * 60 * 60 * 1000;

export function rulesPage(env: Env): Response {
  const seconds = VOICE_MS / 1000;
  const window = Math.round(REPORT_WINDOW_MS / DAY_MS);
  const off = Math.round(VOICE_OFF_MS / DAY_MS);
  return pageOf(
    `${APP}: rules for voice notes`,
    UPDATED,
    `
<div class="short">
<p><strong>In short.</strong> Voice notes are for the fun of the game: a cheer, a groan, a joke between players. Talk to
the others the way you would across a real board. You have to be 13 or older to use them.</p>
</div>

<h2>What a voice note is</h2>
<p>You hold the microphone button and talk, for up to ${seconds} seconds. When you let go, everybody at your table hears
it; in a game in teams you can send it to your own side only. A voice note cannot be taken back once it is sent.</p>

<h2>What is not allowed</h2>
<ul>
<li>Insults, threats, or picking on another player.</li>
<li>Hate against people for who they are: their religion, caste, region, language, colour, sex, or disability.</li>
<li>Sexual talk, and anything that is not fit for a young player to hear.</li>
<li>Asking for, or giving out, phone numbers, addresses, money, or anything else that is private. This matters most for
young players: never tell a stranger in a game who you are or where you live.</li>
<li>Advertising, and playing music or other people's recordings into the game.</li>
</ul>

<h2>If you hear something you do not want to hear</h2>
<ul>
<li><strong>Mute.</strong> Tap the player's picture and choose <strong>Mute</strong>. You no longer hear them or see their
reactions, in this game or in any later one. They are not told.</li>
<li><strong>Report.</strong> In a game with people you do not know, tap the player's picture and choose
<strong>Report</strong>. They are not told who reported them.</li>
<li><strong>Switch voice notes off.</strong> Under <strong>Me</strong> you can choose to hear friends only, or nobody. The
sound button in a game also has a setting for sound without voice notes.</li>
</ul>

<h2>What a report does</h2>
<p>Reports are counted by the game server; nobody listens to the voice note, because the server does not keep it. When
${REPORTS_TO_SILENCE} different players report the same player within ${window} days, that player's voice notes are
switched off for ${off} days. They can go on playing. The same happens again if they are reported again afterwards.</p>
<p>Reporting somebody who has done nothing wrong, to get them switched off, is itself against these rules.</p>

<h2>Among friends</h2>
<p>In a room of friends there is no report button: you know each other, and whoever runs the room decides who plays in
it. You can still mute anybody.</p>

<h2>Questions</h2>
<p>For anything about these rules, or to tell us about something a report does not cover, ${reachOf(env.CONTACT)}.</p>
`,
  );
}
