// Scores a finished board: which clues hold, and how close the city is to the answer.
import { checkClues } from './rules.js';
import { ANSWER } from './answer.js';
import { TILE_IDS } from './board.js';

export const isComplete = (layout) => TILE_IDS.every((id) => Array.isArray(layout[id]));

// Cards in their answer square. The board may sit anywhere on the grid, so we try every shift
// that puts at least one card on its answer square and keep the best one; a single misplaced
// card on the edge then doesn't make the rest of the city count as "wrong".
export function matchAnswer(layout) {
  let best = { offset: [0, 0], correct: [] };
  const tried = new Set();
  for (const id of TILE_IDS) {
    if (!layout[id]) continue;
    const off = [ANSWER[id][0] - layout[id][0], ANSWER[id][1] - layout[id][1]];
    if (tried.has(String(off))) continue;
    tried.add(String(off));
    const correct = TILE_IDS.filter((t) => layout[t] && layout[t][0] + off[0] === ANSWER[t][0] && layout[t][1] + off[1] === ANSWER[t][1]);
    if (correct.length > best.correct.length) best = { offset: off, correct };
  }
  return best;
}

// { clues: [{ n, text, ok }], passed, total, correct: [ids], exact }
// n = 0 for the note ("every site touches another"), 1..15 for the clues on the sheet.
export function scoreLayout(layout) {
  if (!isComplete(layout)) throw new Error('scoreLayout needs all 14 cards on the board');
  const clues = checkClues(layout).map((c, n) => ({ n, text: c.text, ok: c.ok }));
  const passed = clues.filter((c) => c.ok).length;
  const { correct } = matchAnswer(layout);
  return { clues, passed, total: clues.length, correct, exact: correct.length === TILE_IDS.length };
}
