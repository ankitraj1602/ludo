import './ui/styles.css';
import { Capacitor } from '@capacitor/core';
import { startLanguage } from './i18n';
import { identify } from './player';
import { watchErrors } from './report';
import { startTheme } from './theme';
import { App } from './ui/app';
import { readyPictures } from './ui/art/pictures';
import { BoardView } from './view/scene';

// First of all, so that a fault in starting up is reported too.
watchErrors(Capacitor.getPlatform());

// Before anything is drawn at all, so that the first frame is already in the player's colours.
startTheme();
// Before anything is drawn that has words on it.
startLanguage();

const view = new BoardView(document.getElementById('stage') as HTMLCanvasElement);
// Who the player is has to be known before the first screen, which lists their groups.
void Promise.all([identify(), readyPictures()]).finally(() => {
  new App(view, document.getElementById('ui')!, document.getElementById('hud')!);
  // The logo that index.html shows until now fades off the first screen.
  const start = document.getElementById('start');
  if (start) start.style.opacity = '0';
  setTimeout(() => start?.remove(), 300);
});
