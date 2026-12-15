// The privacy policy, as a page anybody can read: the app links to it, and so
// does the app's page in the store, which is required to.
//
// Every sentence in it is a statement about what this code does. Whoever
// changes what the server or the app keeps about a player changes this page in
// the same commit, and the date at its top.

import { APP, pageOf, reachOf } from './pages';
import type { Env } from './shared';

const UPDATED = '15 December 2026';

export function privacyPage(env: Env): Response {
  const reach = reachOf(env.CONTACT);
  return pageOf(
    `${APP}: privacy`,
    UPDATED,
    `
<div class="short">
<p><strong>In short.</strong> You play without an account. We never ask for your email address, phone number, contacts,
location or photos. The game keeps a random number that stands for you, the name you type, and how many games you have
played and won. The microphone is used only while you hold the button to record a voice note, and voice notes are
passed on to the other players without being kept. You can delete all of it from inside the app at any time.</p>
</div>

<h2>What is kept on your phone</h2>
<ul>
<li>A random key the app makes the first time it runs. It is how the game server knows you again. It is never shown and
says nothing about who you are.</li>
<li>The name you type for yourself. It can be anything; it does not have to be your real name.</li>
<li>Your results against the computer, your medals, your settings, and a copy of the scoreboards of the friends you have
played with.</li>
<li>What you have chosen about voice notes: whose you hear, and the players you have muted, with the names they
played under.</li>
<li>A game on your phone that you have not finished, so that you can continue it, and the kind of game you played last.
With them are the names typed in for the people sharing the phone.</li>
</ul>
<p>If your phone backs up its apps to your own Google or Apple account, this is part of that backup. That copy is yours
and is held by them, not by us.</p>

<h2>What is kept on the game server</h2>
<p>Only when you play online, and only this:</p>
<ul>
<li><strong>A player number.</strong> It is worked out from your key and cannot be turned back into it.</li>
<li><strong>Your record:</strong> for Ludo and for Snakes &amp; Ladders, how many games you played against other people
and how many you won, your runs of wins, and the same counted by who you played with (anyone, or friends) and by the
size of the table, next to your player number. Only numbers: no name, and nothing about any single game. People in the
same online game as you can tap your picture and see how many games of Ludo and of Snakes &amp; Ladders you have played
and won. The rest of it only you can see.</li>
<li><strong>You and each friend:</strong> for every person you have played with in a room, both player numbers, the names
the two of you typed, how many games you played together and how many each of you won. The two of you can see this, and
nobody else. People you meet in games with anyone are not kept like this.</li>
<li><strong>Groups of friends:</strong> when the same people play together in a room, the server keeps that group: each
member's player number, the name they typed, and how many games each has played and won in the group. The members of
the group can see this, and nobody else.</li>
<li><strong>While a game is on:</strong> the names at the table and the moves played. This is forgotten when the table
closes.</li>
</ul>

<h2>Voice notes</h2>
<p>In a game with people on other phones you can send a voice note of up to five seconds.</p>
<ul>
<li><strong>The microphone.</strong> The app asks your phone for the microphone the first time you record. It listens
only while you hold the button, and lets go of the microphone the moment you release it.</li>
<li><strong>Where a voice note goes.</strong> Through the game server to the phones of the players it is for, where it
is played. The server passes it on and keeps no copy. The phones that received it hold it until the game ends, so
that it can be played again, and then it is gone. We cannot take a voice note back once you have sent it, and we
cannot stop somebody who hears it from recording it with something else.</li>
<li><strong>Muting.</strong> Whose voice notes are played is decided on your own phone. The server is not told who you
have muted. So that your phone can know a stranger again and keep them muted, it is given a mark for each player at
a table of strangers. The mark is worked out from your player number and theirs, cannot be turned back into either,
and is different on every phone.</li>
<li><strong>Reports.</strong> When a player reports a voice note, the server keeps the player number of who was
reported, the player number of who reported, and the time. It keeps no sound. Reports are counted by the server, and
a player reported by several others has voice notes switched off for some days; for that the server keeps their
player number and the day it ends. The <a href="rules">rules for voice notes</a> say how this works.</li>
</ul>

<h2>Your network address</h2>
<p>Like every internet service, the server sees the network (IP) address of each phone that connects to it. We use it
for one thing: to stop a single address from flooding the server or guessing room numbers. Wrong room numbers are
counted against an address for ten minutes and then forgotten. We do not use your address to find out where you are,
and we do not keep it with your player number.</p>

<h2>Error reports</h2>
<p>If the app runs into an error, it tells the server what went wrong, which version of the app it was, and what kind
of device and browser it ran on. A report does not contain your key, your player number or your name.</p>

<h2>What we do not do</h2>
<ul>
<li>We do not sell or rent anything we keep about players.</li>
<li>We do not show advertising in this version of the app, and it contains no advertising or tracking software.</li>
<li>We do not read your contacts, messages, photos or location, and we do not use the microphone for anything but the
voice notes you record yourself.</li>
<li>We do not keep, listen to, or learn from voice notes.</li>
</ul>

<h2>Who else handles it</h2>
<p>The game server runs on the network of Cloudflare, Inc., which stores and carries the data above on our behalf and
keeps its own short-lived technical logs. Their computers are in many countries, so your data may be handled outside
the country you live in. Nobody else is given it.</p>

<h2>How long it is kept</h2>
<ul>
<li>Your record, and what is kept about you and a friend: until you delete your data (if either of the two does, what
is kept about the two of you goes), or for two years after the last game it counts.</li>
<li>A group of friends: until its members delete their data, or for two years after the group's last game.</li>
<li>A report about a voice note: seven days. A voice that has been switched off: until the day it is on again.</li>
<li>When you move to another phone: what the old phone hands over is held for at most ten minutes, and is deleted the
moment the new phone has taken it.</li>
</ul>

<h2>Deleting your data</h2>
<p>In the app, open <strong>Me</strong> and choose <strong>Delete my data</strong>. This deletes your results from the
server, takes your name and score out of every group of friends, removes any reports about your voice notes and any
you made, and clears the app on your phone. It cannot be
undone. A friend's phone may still show an old scoreboard with your name until it next opens that group.</p>
<p>If you have already removed the app, we have no way to tell which data was yours: there was never an account, and
the key that pointed to it was on your phone. It is deleted by itself after two years, as described above.</p>

<h2>Children</h2>
<p>The game is for players aged 13 and over. It asks nobody for personal information. The only thing a player types is
a name, and it is best not to use a full real name. A voice note carries the voice of whoever records it; voice notes
from strangers, or from everybody, can be switched off under <strong>Me</strong>.</p>

<h2>Changes and questions</h2>
<p>If what the game keeps ever changes, this page changes first, with a new date at the top. For any question about
your data, ${reach}.</p>
`,
  );
}
