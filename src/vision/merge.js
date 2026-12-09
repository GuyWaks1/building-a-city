// Two photos of the same city, taken from a little apart: the glare moves, so a card washed out in
// one photo is usually clear in the other. Each photo is read on its own (readPhoto); here the two
// boards are lined up and joined, square by square.
//
// 1. Line up: the cards both photos read for sure give the shift from one board to the other
//    (one photo may miss a whole edge row, so the boards can start at different squares).
// 2. Join: every card from either photo claims its square. A sure reading beats an unsure one,
//    an unsure one beats a guess, and between equals the better match wins. Each card gets one
//    square and each square one card. Where the photos are each sure of something different, the
//    card is marked for checking.

import { ROAD } from './grid.js';

const MIN_AGREE = 3; // sure cards both photos must agree on, or they aren't the same city
const SHIFT = 3; // largest shift tried, in squares

// a, b: readPhoto() results. Returns { layout, unsure, moved, agree, fromSecond } or null when the
// two photos don't line up (not the same city, or too little read in one of them).
export function mergeReadings(a, b) {
  const A = cardsOf(a), B = cardsOf(b);
  // 1. the shift that makes the most sure cards land on the same square
  let best = null;
  for (let dr = -SHIFT; dr <= SHIFT; dr++) for (let dc = -SHIFT; dc <= SHIFT; dc++) {
    let agree = 0, clash = 0;
    for (const [id, x] of A) {
      const y = B.get(id);
      if (!x.sure || !y?.sure) continue;
      if (y.pos[0] + dr === x.pos[0] && y.pos[1] + dc === x.pos[1]) agree++; else clash++;
    }
    if (!best || agree - clash > best.agree - best.clash) best = { dr, dc, agree, clash };
  }
  if (!best || best.agree < MIN_AGREE || best.clash > best.agree / 3) return null;

  // 2. every reading claims its square, strongest first
  const claims = [
    ...[...A].map(([id, x]) => ({ id, ...x, from: 'a' })),
    ...[...B].map(([id, y]) => ({ id, ...y, pos: [y.pos[0] + best.dr, y.pos[1] + best.dc], from: 'b' })),
  ].sort((p, q) => q.rank - p.rank || q.score - p.score);
  const layout = {}, taken = new Set(), sure = new Set(), fromSecond = [];
  for (const c of claims) {
    const key = c.pos.join(',');
    if (layout[c.id] || taken.has(key)) continue;
    layout[c.id] = c.pos;
    taken.add(key);
    if (c.rank === 2) sure.add(c.id);
    if (c.from === 'b' && !(A.get(c.id)?.pos.join(',') === key)) fromSecond.push(c.id);
  }
  // where the two photos are each sure of something different (this card on another square, or
  // another card on this square), the card is left for the player to check
  for (const id of [...sure]) {
    const key = layout[id].join(',');
    if (claims.some((c) => c.rank === 2 && (c.id === id ? c.pos.join(',') !== key : c.pos.join(',') === key))) sure.delete(id);
  }
  // the north row and the west column are 0 again
  const minR = Math.min(...Object.values(layout).map((p) => p[0])), minC = Math.min(...Object.values(layout).map((p) => p[1]));
  for (const id of Object.keys(layout)) layout[id] = [layout[id][0] - minR, layout[id][1] - minC];
  return { layout, unsure: Object.keys(layout).filter((id) => !sure.has(id)), moved: [], agree: best.agree, fromSecond };
}

// id -> { pos, sure, score, rank } for the city's cards a reading put on the board
// (rank: 2 sure, 1 unsure, 0 a guess; a card moved to the next square is unsure)
function cardsOf(res) {
  const out = new Map(), { layout, unsure } = res.placed;
  for (const c of res.recognized) {
    if (!c.id || c.id === ROAD || !layout[c.id]) continue;
    const sure = c.sure && !unsure.includes(c.id);
    out.set(c.id, { pos: layout[c.id], sure, score: c.score ?? 0, rank: sure ? 2 : c.guess ? 0 : 1 });
  }
  return out;
}
