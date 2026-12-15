// The rules for playing with others, as a page anybody can read. The app links
// to it from the page a player says yes to before their first game with people
// on other phones, and again before their first voice note.
//
// The numbers in it are the ones the code works with. Whoever changes those
// (protocol.ts for the length of a note, voice.ts for what a report does)
// changes this page in the same commit, and the date at its top.

import { VOICE_MS } from '../../src/table/protocol';
import { APP, complaintsOf, pageOf, reachOf } from './pages';
import type { Env } from './shared';
import { REPORT_WINDOW_MS, REPORTS_TO_SILENCE, VOICE_OFF_MS } from './voice';

const UPDATED = '15 December 2026';
const DAY_MS = 24 * 60 * 60 * 1000;

export function rulesPage(env: Env): Response {
  const seconds = VOICE_MS / 1000;
  const window = Math.round(REPORT_WINDOW_MS / DAY_MS);
  const off = Math.round(VOICE_OFF_MS / DAY_MS);
  return pageOf(
    `${APP}: rules for playing with others`,
    UPDATED,
    `
<div class="short">
<p><strong>In short.</strong> Talk to the others the way you would across a real board. You have to be 13 or older to
play with people on other phones. If somebody spoils it, tap their picture: you can block them, and report them.</p>
</div>
<p>These rules are for everything other players can see or hear of you: the name you type, your reactions, and your
voice notes. By playing with people on other phones you agree to them, and to the <a href="privacy">privacy policy</a>.</p>

<h2>What a voice note is</h2>
<p>You hold the microphone button and talk, for up to ${seconds} seconds. When you let go, everybody at your table hears
it; in a game in teams you can send it to your own side only. A voice note cannot be taken back once it is sent.</p>

<h2>What is not allowed</h2>
<ul>
<li>Insults, threats, or picking on another player.</li>
<li>Hate against people for who they are: their religion, caste, region, language, colour, sex, or disability.</li>
<li>Sexual talk, and anything that is not fit for a young player to hear or read. Anything sexual about a child, or that
could harm one, is a crime, and we pass it on to the police.</li>
<li>Asking for, or giving out, phone numbers, addresses, money, or anything else that is private. This matters most for
young players: never tell a stranger in a game who you are or where you live.</li>
<li>Pretending to be somebody else, in your name or with a voice made by a computer.</li>
<li>Betting, or playing for money. This game is for fun and has no stakes of any kind.</li>
<li>Advertising, and playing music or other people's recordings into the game.</li>
<li>Anything else that is against the law.</li>
</ul>

<h2>If somebody breaks them</h2>
<ul>
<li><strong>Block.</strong> Tap the player's picture and choose <strong>Block</strong>. You no longer hear them or see
their reactions, in this game or in any later one. They are not told.</li>
<li><strong>Report.</strong> In a game with people you do not know, tap the player's picture and choose
<strong>Report</strong>, for their name or for what they said. They are not told who reported them.</li>
<li><strong>Switch voice notes off.</strong> In <strong>Settings</strong> you can choose to hear friends only, or nobody.
The sound button in a game also has a setting for sound without voice notes.</li>
</ul>

<h2>What a report does</h2>
<p>Reports are counted by the game server; nobody listens to the voice note, because the server does not keep it. When
${REPORTS_TO_SILENCE} different players report the same player within ${window} days, that player's voice notes are
switched off for ${off} days, and people they do not know see "Player" in place of their name. They can go on playing.
The same happens again if they are reported again afterwards.</p>
<p>Reporting somebody who has done nothing wrong, to get them switched off, is itself against these rules.</p>

<h2>Among friends</h2>
<p>In a room of friends there is no report button: you know each other, and whoever runs the room decides who plays in
it. You can still block anybody, and you can always write to us.</p>

<h2>Complaints and questions</h2>
<p>${complaintsOf(env)} Something urgent, such as a danger to a child or a sexual recording of a person, is dealt with
first. For anything else about these rules, ${reachOf(env.CONTACT)}.</p>
`,
  );
}
