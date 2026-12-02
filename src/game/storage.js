// The board is kept on the phone between visits (and the photo reader writes its city here).
import { cleanLayout } from './board.js';

const STORE = 'board-v1';

export function loadBoard() {
  try { return cleanLayout(JSON.parse(localStorage.getItem(STORE))); } catch { return {}; }
}

export function saveBoard(layout) {
  try { localStorage.setItem(STORE, JSON.stringify(layout)); } catch { /* private mode: board just isn't kept */ }
}
