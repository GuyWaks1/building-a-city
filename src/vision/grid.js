// Puts the recognised cards on the board: card centres in the photo -> rows and columns.
// The top of the photo is north. A slightly turned phone is fine: the tilt is measured from
// neighbouring cards and undone first. Empty squares inside the city are kept (a missing card
// leaves a gap, it doesn't pull the rest of the row over).
//
// placeOnGrid(cards, cardSize?) with cards [{ cx, cy, w, h, id, sure }]
// -> { layout: { id: [row, col] }, unsure: [ids], moved: [ids] }  (moved = put next door because
//    two cards landed on the same square)

export const ROAD = 'road';

export function placeOnGrid(cards, cardSize) {
  // the main road isn't a square of the city (it runs along the west side), so its card is left out
  const items = cards.filter((c) => c.id && c.id !== ROAD);
  if (!items.length) return { layout: {}, unsure: [], moved: [] };
  const size = cardSize || { w: median(items.map((c) => c.w)), h: median(items.map((c) => c.h)) };

  // tilt: direction to the nearest neighbour on the right (and below, turned by 90°). Under 2° it
  // can't move a card to another square, and hand-placed cards would make it noisy, so it's ignored.
  const right = neighbours(items, size, 'x'), below = neighbours(items, size, 'y');
  const angles = [...right.map((d) => Math.atan2(d.dy, d.dx)), ...below.map((d) => -Math.atan2(d.dx, d.dy))];
  let tilt = angles.length ? median(angles) : 0;
  if (Math.abs(tilt) < (2 * Math.PI) / 180) tilt = 0;
  const cos = Math.cos(-tilt), sin = Math.sin(-tilt);
  const pts = items.map((c) => ({ c, x: c.cx * cos - c.cy * sin, y: c.cx * sin + c.cy * cos }));

  // distance from one square to the next: from the closest neighbours, not the card size alone
  const px = pitch(right.map((d) => Math.hypot(d.dx, d.dy)), size.w);
  const py = pitch(below.map((d) => Math.hypot(d.dx, d.dy)), size.h);
  const cols = fitAxis(pts.map((p) => p.x), px), rows = fitAxis(pts.map((p) => p.y), py);

  // Cards side by side in one row keep their order from west to east: when two round to the same
  // square (small cards close together, or a row that isn't spaced quite like the others), the
  // eastern one, and any after it, goes one square further east rather than to another row.
  // (Two cards above one another, or on top of one another, are left to the step below.)
  const byRow = new Map();
  pts.forEach((p, i) => byRow.set(rows.idx[i], [...(byRow.get(rows.idx[i]) ?? []), i]));
  for (const list of byRow.values()) {
    list.sort((a, b) => pts[a].x - pts[b].x);
    for (let k = 1; k < list.length; k++) {
      const i = list[k], j = list[k - 1];
      // real neighbours: apart by more than half a square, and more across than up or down (a card
      // lying almost on top of another is a real clash, handled below)
      const gap = Math.abs(pts[i].x - pts[j].x);
      const sideBySide = gap > 0.6 * px && gap > Math.abs(pts[i].y - pts[j].y);
      if (sideBySide && cols.idx[i] <= cols.idx[j]) cols.idx[i] = cols.idx[j] + 1;
    }
  }

  // put each card on its square; if two land on one square, the one closer to the square's
  // centre stays and the other goes to the nearest free square
  const order = pts.map((p, i) => ({ i, err: Math.hypot(rows.err[i], cols.err[i]) })).sort((a, b) => a.err - b.err);
  const taken = new Map(), layout = {}, moved = [];
  for (const { i } of order) {
    let r = rows.idx[i], c = cols.idx[i];
    if (taken.has(r + ',' + c)) {
      [r, c] = nearestFree(taken, r, c, rows.frac[i], cols.frac[i]);
      moved.push(pts[i].c.id);
    }
    taken.set(r + ',' + c, true);
    layout[pts[i].c.id] = [r, c];
  }
  // north row and west column are 0
  const minR = Math.min(...Object.values(layout).map((p) => p[0])), minC = Math.min(...Object.values(layout).map((p) => p[1]));
  for (const id of Object.keys(layout)) layout[id] = [layout[id][0] - minR, layout[id][1] - minC];
  const unsure = items.filter((c) => !c.sure || moved.includes(c.id)).map((c) => c.id);
  return { layout, unsure, moved, tilt };
}

const median = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

// For each card, its nearest neighbour to the right (axis 'x') or below (axis 'y'), roughly in
// line with it. Returns the offsets { dx, dy }.
function neighbours(items, size, axis) {
  const out = [];
  const along = axis === 'x' ? size.w : size.h, across = axis === 'x' ? size.h : size.w;
  for (const a of items) {
    let best = null;
    for (const b of items) {
      const dx = b.cx - a.cx, dy = b.cy - a.cy;
      const d = axis === 'x' ? dx : dy, off = axis === 'x' ? dy : dx;
      if (d > along * 0.6 && d < along * 3 && Math.abs(off) < across * 0.6 && (!best || d < best.d)) best = { d, dx, dy };
    }
    if (best) out.push(best);
  }
  return out;
}

// square-to-square distance: the step that best explains every neighbour distance as a whole
// number of squares (a neighbour across an empty square is 2 steps away). A square is at least
// about one card long, so steps below 0.9 card aren't tried (they'd fit by halving).
function pitch(dists, cardLen) {
  if (!dists.length) return cardLen * 1.05;
  let best = null;
  for (let p = cardLen * 0.9; p <= cardLen * 2.2; p += cardLen * 0.005) {
    let err = 0;
    for (const d of dists) { const k = Math.max(1, Math.round(d / p)); err += Math.abs(d / p - k) / k; }
    if (!best || err < best.err - 1e-9) best = { p, err };
  }
  // refine: mean of the distances, each divided by its number of steps
  const p = best.p;
  return dists.reduce((s, d) => s + d / Math.max(1, Math.round(d / p)), 0) / dists.length;
}

// index = round((v - origin) / step), then refine origin and step by least squares
function fitAxis(vals, step) {
  let origin = Math.min(...vals);
  let idx = [];
  for (let it = 0; it < 3; it++) {
    idx = vals.map((v) => Math.round((v - origin) / step));
    const n = vals.length, mi = idx.reduce((a, b) => a + b, 0) / n, mv = vals.reduce((a, b) => a + b, 0) / n;
    let sxy = 0, sxx = 0;
    for (let k = 0; k < n; k++) { sxy += (idx[k] - mi) * (vals[k] - mv); sxx += (idx[k] - mi) ** 2; }
    if (sxx > 0) {
      const s = sxy / sxx;
      if (s > step * 0.7 && s < step * 1.3) step = s;
    }
    origin = mv - step * mi;
  }
  idx = vals.map((v) => Math.round((v - origin) / step));
  const frac = vals.map((v, k) => (v - origin) / step - idx[k]); // -0.5..0.5: where in the square
  return { idx, frac, err: frac.map(Math.abs), step, origin };
}

function nearestFree(taken, r, c, fr, fc) {
  // prefer the side the card leans towards
  const tries = [];
  for (let d = 1; d <= 3; d++) for (let dr = -d; dr <= d; dr++) for (let dc = -d; dc <= d; dc++) {
    if (Math.max(Math.abs(dr), Math.abs(dc)) !== d) continue;
    tries.push([r + dr, c + dc, Math.abs(dr) + Math.abs(dc) - 0.4 * (dr * Math.sign(fr) + dc * Math.sign(fc))]);
  }
  tries.sort((a, b) => a[2] - b[2]);
  for (const [rr, cc] of tries) if (!taken.has(rr + ',' + cc)) return [rr, cc];
  return [r, c];
}
