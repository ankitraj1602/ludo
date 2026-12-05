import './ui/styles.css';
import { App } from './ui/app';
import { BoardView } from './view/scene';

const view = new BoardView(document.getElementById('stage') as HTMLCanvasElement);
new App(view, document.getElementById('ui')!, document.getElementById('hud')!);
