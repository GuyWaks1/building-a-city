// Scores a finished board: which clues hold, and how close the city is to the nearest correct city.
import { checkClues } from './rules.js';
import { ANSWERS, BEST_INDEX, parkToBeach } from './answer.js';
import { TILE_IDS } from './board.js';

export const isComplete = (layout) => TILE_IDS.every((id) => Array.isArray(layout[id]));

// Cards in the right square of one correct city. The board may sit anywhere on the grid, so we
// try every shift that puts at least one card on its square and keep the best one; a single
// misplaced card on the edge then doesn't make the rest of the city count as "wrong".
function matchOne(layout, answer) {
  let best = { offset: [0, 0], correct: [] };
  const tried = new Set();
  for (const id of TILE_IDS) {
    if (!layout[id]) continue;
    const off = [answer[id][0] - layout[id][0], answer[id][1] - layout[id][1]];
    if (tried.has(String(off))) continue;
    tried.add(String(off));
    const correct = TILE_IDS.filter((t) => layout[t] && layout[t][0] + off[0] === answer[t][0] && layout[t][1] + off[1] === answer[t][1]);
    if (correct.length > best.correct.length) best = { offset: off, correct };
  }
  return best;
}

// The correct city closest to this layout: { index, answer, offset, correct: [ids in place] }.
export function matchAnswer(layout) {
  let best = null;
  ANSWERS.forEach((answer, index) => {
    const m = matchOne(layout, answer);
    if (!best || m.correct.length > best.correct.length) best = { index, answer, ...m };
  });
  return best;
}

// { clues: [{ n, text, ok }], passed, total, correct: [ids], exact, answer, index, best, steps }
// n = 0 for the note ("every site touches another"), 1..18 for the clues on the sheet.
// exact = the city is one of the correct cities (then every clue holds); answer = the nearest one.
// best = it is the best correct city (shortest walk from the park to the beach); steps = that walk.
export function scoreLayout(layout) {
  if (!isComplete(layout)) throw new Error('scoreLayout needs all 14 cards on the board');
  const clues = checkClues(layout).map((c, n) => ({ n, text: c.text, ok: c.ok }));
  const passed = clues.filter((c) => c.ok).length;
  const { correct, answer, index } = matchAnswer(layout);
  const exact = correct.length === TILE_IDS.length;
  return { clues, passed, total: clues.length, correct, exact, answer, index, best: exact && index === BEST_INDEX, steps: parkToBeach(layout) };
}
