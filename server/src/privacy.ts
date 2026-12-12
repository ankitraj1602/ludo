// The privacy policy, as a page anybody can read: the app links to it, and so
// does the app's page in the store, which is required to.
//
// Every sentence in it is a statement about what this code does. Whoever
// changes what the server or the app keeps about a player changes this page in
// the same commit, and the date at its top.

import type { Env } from './shared';

const APP = 'Ludo Baithak';
const UPDATED = '12 December 2026';

const safe = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

const STYLE = `
  :root { color-scheme: light dark; }
  body { font: 17px/1.6 system-ui, sans-serif; max-width: 42rem; margin: 0 auto; padding: 1.5rem 1.25rem 4rem; }
  h1 { font-size: 1.7rem; line-height: 1.25; margin-bottom: 0.25rem; }
  h2 { font-size: 1.2rem; margin-top: 2.2rem; }
  .date { opacity: 0.7; margin-top: 0; }
  .short { border-left: 4px solid #f5a623; padding: 0.25rem 0 0.25rem 1rem; }
  li { margin: 0.35rem 0; }
`;

function page(contact: string): string {
  const reach = contact
    ? `write to <a href="mailto:${safe(contact)}">${safe(contact)}</a>`
    : `use the developer contact shown on the app's page in the app store`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${APP}: privacy</title>
<style>${STYLE}</style>
</head>
<body>
<h1>${APP}: privacy</h1>
<p class="date">Last changed on ${UPDATED}</p>

<div class="short">
<p><strong>In short.</strong> You play without an account. We never ask for your email address, phone number, contacts,
location or photos. The game keeps a random number that stands for you, the name you type, and how many games you have
played and won. You can delete all of it from inside the app at any time.</p>
</div>

<h2>What is kept on your phone</h2>
<ul>
<li>A random key the app makes the first time it runs. It is how the game server knows you again. It is never shown and
says nothing about who you are.</li>
<li>The name you type for yourself. It can be anything; it does not have to be your real name.</li>
<li>Your results against the computer, your medals, your settings, and a copy of the scoreboards of the friends you have
played with.</li>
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
size of the table, next to your player number. Only numbers: no name, and nothing about any single game. Only you can
see it.</li>
<li><strong>You and each friend:</strong> for every person you have played with in a room, both player numbers, the names
the two of you typed, how many games you played together and how many each of you won. The two of you can see this, and
nobody else. People you meet in games with anyone are not kept like this.</li>
<li><strong>Groups of friends:</strong> when the same people play together in a room, the server keeps that group: each
member's player number, the name they typed, and how many games each has played and won in the group. The members of
the group can see this, and nobody else.</li>
<li><strong>While a game is on:</strong> the names at the table and the moves played. This is forgotten when the table
closes.</li>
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
<li>We do not read your contacts, messages, photos, microphone or location.</li>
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
<li>When you move to another phone: what the old phone hands over is held for at most ten minutes, and is deleted the
moment the new phone has taken it.</li>
</ul>

<h2>Deleting your data</h2>
<p>In the app, open <strong>Me</strong> and choose <strong>Delete my data</strong>. This deletes your results from the
server, takes your name and score out of every group of friends, and clears the app on your phone. It cannot be
undone. A friend's phone may still show an old scoreboard with your name until it next opens that group.</p>
<p>If you have already removed the app, we have no way to tell which data was yours: there was never an account, and
the key that pointed to it was on your phone. It is deleted by itself after two years, as described above.</p>

<h2>Children</h2>
<p>The game asks nobody for personal information, whatever their age. The only thing a player types is a name, and it
is best not to use a full real name.</p>

<h2>Changes and questions</h2>
<p>If what the game keeps ever changes, this page changes first, with a new date at the top. For any question about
your data, ${reach}.</p>
</body>
</html>
`;
}

export function privacyPage(env: Env): Response {
  return new Response(page(String(env.CONTACT ?? '').trim()), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
