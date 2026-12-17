// The logo: the name of the game with a board and four pieces. How it was
// made, and the app icon from its parts: design/logo/final/.

import { m } from '../../i18n';
import { h } from '../dom';
import src from './pictures/logo.webp';

export const LOGO_SRC = src;

export const logo = (cls = ''): HTMLElement =>
  h('img', { class: `logo ${cls}`, src, alt: m.logo.join(' '), width: 1000, height: 404, draggable: 'false', decoding: 'sync' });
