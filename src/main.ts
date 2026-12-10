import './ui/styles.css';
import { App } from './ui/app';
import { BoardView } from './view/scene';

import { identify } from './player';

const view = new BoardView(document.getElementById('stage') as HTMLCanvasElement);
// Who the player is has to be known before the first screen, which lists their groups.
void identify().finally(() => new App(view, document.getElementById('ui')!, document.getElementById('hud')!));
