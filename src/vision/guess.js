// The last step of reading a photo: cards the search couldn't name (a very pale print, a card partly
// under another one, a card washed out by glare) still lie somewhere on the floor. Each card-shaped
// spot that is left over gets the best-fitting card among those not found yet, never one that is
// already on the board. These are guesses: they are marked (guess: true, sure: false) so the player
// checks them.
//
// The comparison here is more forgiving than in find.js, because it only has to choose between the
// few missing cards, not between all 14:
//  - the normal colour correlation;
//  - the same after a rank transform of each channel (a faded print keeps the order of its
//    brightnesses even when the contrast is nearly gone);
//  - the best 10 of 16 blocks (a covered or glared part of the card doesn't count against it).
// The highest of the three is the evidence for that card at that spot.
import { TILE_IDS } from '../game/board.js';
import { INNER, overlap, shared, onCard, turnedSample, normalise } from './find.js';
import { onPaper } from './detect.js';

const TILTS = [0, -0.17, 0.17, -0.35, 0.35]; // small turns, radians
const SCALES = [0.92, 1.08];
const NEAR = 1.7; // a spot this many card sizes from a found card is "next to the city"
const FLOOR_NEAR = 0.15; // weakest evidence that still gets a guess, next to the city
const FLOOR_FAR = 0.3; // and away from it

// img: ImageData-like; templates: cardTemplates(); found: findCards() result (with .cands);
// det: detectCards() result; seen: card-or-glare mask; size: usual card size (sqrt of area).
// Returns the guessed cards, in the same form as findCards' cards.
export function guessRest(img, templates, found, det, seen, size) {
  const W = img.width;
  const have = new Set(found.map((c) => c.id));
  const missing = TILE_IDS.filter((id) => !have.has(id));
  if (!missing.length || !size) return [];
  const city = found.filter((c) => c.id && c.id !== 'road');

  // 1. leftover spots: blobs that look like a card, and places the search compared closely
  const raw = [
    ...(det.cards ?? []).map((b) => ({ cx: b.cx ?? b.x + b.w / 2, cy: b.cy ?? b.y + b.h / 2, w: b.w, h: b.h })),
    ...(found.cands ?? []).filter((c) => c.id !== 'road').map((c) => ({ cx: c.cx, cy: c.cy, w: c.w, h: c.h })),
    // the squares next to each found card (cards lie in a grid, a missing one leaves a gap there),
    // touching it or with a small space between
    ...city.flatMap((c) => [1.05, 1.3].flatMap((k) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ cx: c.cx + dx * c.w * k, cy: c.cy + dy * c.h * k, w: c.w, h: c.h })))),
  ];
  const spots = [];
  for (const s of raw) {
    const L = Math.sqrt(s.w * s.h);
    if (L < size * 0.6 || L > size * 1.6) continue; // a sheet of paper, a speck
    if (found.some((c) => overlap(c, s) || shared(c, s) > 0.3)) continue; // already a card there
    if (s.cx - s.w * 0.4 < 0 || s.cy - s.h * 0.4 < 0 || s.cx + s.w * 0.4 > W || s.cy + s.h * 0.4 > img.height) continue; // off the photo
    if (onCard(seen, W, s) < 0.4) continue; // mostly floor (or a see-through bag)
    if (onPaper(det, s)) continue; // on the rules sheet: never a place for a card
    if (spots.some((o) => Math.hypot(o.cx - s.cx, o.cy - s.cy) < size * 0.5)) continue; // seen already
    const d = city.length ? Math.min(...city.map((c) => Math.hypot(c.cx - s.cx, c.cy - s.cy))) : 0;
    spots.push({ ...s, near: d < size * NEAR });
  }
  if (!spots.length) return [];

  // 2. evidence for each missing card at each spot
  const pairs = [];
  for (const id of missing) {
    const ft = templates.fine[id];
    const T = { col: ft.t, rank: normalise(rank(ft.raw)), raw: ft.raw };
    // a quick look at every spot first, then the full comparison at the best few
    const quick = spots.map((s, k) => ({ k, v: evidence(img, ft, T, s, size, found, true).score })).sort((a, b) => b.v - a.v);
    const near = quick.filter((q) => spots[q.k].near).slice(0, 3), far = quick.filter((q) => !spots[q.k].near).slice(0, 1);
    for (const { k } of [...near, ...far]) pairs.push({ id, k, near: spots[k].near, ...evidence(img, ft, T, spots[k], size, found) });
  }

  // 3. best pair first, one card per spot and one spot per card
  // spots next to the city first (a city's cards lie together), then the rest
  pairs.sort((a, b) => b.near - a.near || b.score - a.score);
  const usedId = new Set(), usedSpot = new Set(), out = [];
  for (const p of pairs) {
    const s = spots[p.k];
    if (usedId.has(p.id) || usedSpot.has(p.k)) continue;
    if (p.score < (s.near ? FLOOR_NEAR : FLOOR_FAR)) continue;
    // where the card ended up after the small shifts must still be free and mostly card: not a
    // place across the gap between two real cards, with half of each in it
    if ([...found, ...out].some((c) => overlap(c, p) || shared(c, p) > 0.2) || onCard(seen, W, p) < 0.4 || onPaper(det, p)) continue;
    usedId.add(p.id);
    usedSpot.add(p.k);
    // spots that overlap the one just taken are taken too (two views of the same card)
    spots.forEach((o, j) => { if (overlap(o, p)) usedSpot.add(j); });
    const others = pairs.filter((q) => q.k === p.k && q.id !== p.id).slice(0, 2).map((q) => ({ id: q.id, score: q.score }));
    out.push({
      id: p.id, turn: p.turn, tilt: p.tilt, x: Math.round(p.cx - p.w / 2), y: Math.round(p.cy - p.h / 2),
      w: Math.round(p.w), h: Math.round(p.h), cx: p.cx, cy: p.cy, score: p.score, on: onCard(seen, W, p),
      confidence: 0, sure: false, guess: true, best: [{ id: p.id, score: p.score }, ...others],
    });
  }
  return out;
}

// the best fit of one card at one spot, over a few sizes, small shifts, both turns and small tilts
// (quick: one size, no shifts, fewer tilts), never across a card already found (blockers)
function evidence(img, ft, T, s, size, blockers, quick = false) {
  let best = { score: -1 };
  const sa = Math.sqrt(ft.aspect);
  for (const sc of quick ? [1] : SCALES) {
    const w = size * sc * sa, h = (size * sc) / sa;
    for (const [dx, dy] of quick ? [[0, 0]] : [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const cx = s.cx + dx * w * 0.08, cy = s.cy + dy * h * 0.08;
      // only places that leave the cards already found free
      const box = { cx, cy, w, h };
      if (blockers.some((c) => overlap(c, box) || shared(c, box) > 0.2)) continue;
      for (const turn of [0, 2]) for (const tilt of quick ? [0, -0.26, 0.26] : TILTS) {
        const P = turnedSample(img, ft.w, ft.h, cx, cy, w * INNER, h * INNER, tilt + (turn ? Math.PI : 0));
        const v = Math.max(dot(normalise(P), T.col), dot(normalise(rank(P)), T.rank), blocks(P, T.raw, ft.w, ft.h));
        if (v > best.score) best = { score: v, cx, cy, w, h, turn, tilt };
      }
    }
  }
  return best;
}

const dot = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

// each channel replaced by the rank of its values (0..1)
function rank(t) {
  const n = t.length / 3, out = new Float32Array(t.length), idx = new Uint32Array(n);
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < n; i++) idx[i] = i;
    idx.sort((a, b) => t[a * 3 + c] - t[b * 3 + c]);
    for (let r = 0; r < n; r++) out[idx[r] * 3 + c] = r / n;
  }
  return out;
}

// the photo and the picture cut into 4 x 4 blocks, compared block by block; the mean of the best
// 10 blocks, so a third of the card may be covered or washed out
function blocks(P, R, w, h) {
  const scores = [];
  for (let by = 0; by < 4; by++) for (let bx = 0; bx < 4; bx++) {
    const x0 = Math.floor((bx * w) / 4), x1 = Math.floor(((bx + 1) * w) / 4);
    const y0 = Math.floor((by * h) / 4), y1 = Math.floor(((by + 1) * h) / 4);
    const n = (x1 - x0) * (y1 - y0) * 3, a = new Float32Array(n), b = new Float32Array(n);
    let k = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++, k++) {
      a[k] = P[(y * w + x) * 3 + c];
      b[k] = R[(y * w + x) * 3 + c];
    }
    // a block with almost nothing in it (plain sky, plain glare) says nothing either way
    scores.push(spread(a) < 4 || spread(b) < 4 ? 0 : dot(normalise(a), normalise(b)));
  }
  scores.sort((x, y) => y - x);
  let s = 0;
  for (let i = 0; i < 10; i++) s += scores[i];
  return s / 10;
}

function spread(a) {
  let m = 0, q = 0;
  for (const v of a) { m += v; q += v * v; }
  m /= a.length;
  return Math.sqrt(Math.max(0, q / a.length - m * m));
}
