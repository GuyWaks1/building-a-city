// Finds every layout that passes all rules.
// Usage: node solve.js [--loose-sarah] [--police-steps N] [--out file.json]
const fs = require('fs');
const { RULES, bounds, DEFAULT_OPTS } = require('./rules');
const SLOW = new Set(['connected', 'kindergartenFarBeach']);

const args = process.argv.slice(2);
const opts = { ...DEFAULT_OPTS };
if (args.includes('--loose-sarah')) opts.sarahStrict = false;
const ps = args.indexOf('--police-steps');
if (ps >= 0) opts.policeMinSteps = Number(args[ps + 1]);
const oi = args.indexOf('--out');
const outFile = oi >= 0 ? args[oi + 1] : null;

const N = 12; // grid limit (rows and cols 0..N-1); 14 tiles can't usefully spread further
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const inGrid = (r, c) => r >= 0 && c >= 0 && r < N && c < N;

const layout = {};
const used = new Set();
const k = (r, c) => r * 100 + c;
const put = (id, r, c) => { layout[id] = [r, c]; used.add(k(r, c)); };
const del = (id) => { const [r, c] = layout[id]; used.delete(k(r, c)); delete layout[id]; };
const free = (r, c) => inGrid(r, c) && !used.has(k(r, c));

const results = new Map();

// place `id` next to tile `anchor`, then continue
function nextTo(id, anchor, cont) {
  const [r, c] = layout[anchor];
  for (const [dr, dc] of DIRS) {
    const nr = r + dr, nc = c + dc;
    if (!free(nr, nc)) continue;
    put(id, nr, nc); cont(); del(id);
  }
}

// cells next to any placed tile
function frontier() {
  const out = new Map();
  for (const [r, c] of Object.values(layout))
    for (const [dr, dc] of DIRS) if (free(r + dr, c + dc)) out.set(k(r + dr, c + dc), [r + dr, c + dc]);
  return [...out.values()];
}

// cheap rules first, walking-distance rules last; stop at the first failure
const ORDERED = [...RULES].sort((a, b) => SLOW.has(a.id) - SLOW.has(b.id));
function finish() {
  const x = { b: bounds(layout), opts };
  if (ORDERED.every((r) => r.check(layout, x))) {
    // normalise so the northernmost row is 0 and westernmost col is 0
    let minR = Infinity, minC = Infinity;
    for (const [r, c] of Object.values(layout)) { minR = Math.min(minR, r); minC = Math.min(minC, c); }
    const norm = {};
    for (const [id, [r, c]] of Object.entries(layout)) norm[id] = [r - minR, c - minC];
    const sig = Object.keys(norm).sort().map((id) => id + norm[id].join(':')).join('|');
    results.set(sig, norm);
  }
}

// grocery and bus: each placed next to something already placed (both orders, so G–B chains are covered)
function placeGroceryBus() {
  for (const [a, b] of [['grocery', 'bus'], ['bus', 'grocery']]) {
    for (const [r1, c1] of frontier()) {
      put(a, r1, c1);
      for (const [r2, c2] of frontier()) { put(b, r2, c2); finish(); del(b); }
      del(a);
    }
  }
}

let count = 0;
// Row 0 holds the straight line Sarah–kindergarten–field–school (field must be northernmost,
// so the line can't be vertical). Mall is in column 0 (next to the road).
for (const d of [1, -1]) {
  for (let h = 0; h < N; h++) {
    const cols = [h, h + d, h + 2 * d, h + 3 * d];
    if (cols.some((c) => c < 0 || c >= N)) continue;
    put('sarah', 0, cols[0]); put('kindergarten', 0, cols[1]); put('field', 0, cols[2]); put('school', 0, cols[3]);
    for (let mr = 0; mr < N; mr++) {
      if (!free(mr, 0)) continue;
      put('mall', mr, 0);
      nextTo('train', 'mall', () =>
        nextTo('synagogue', 'train', () =>
          nextTo('police', 'synagogue', () =>
            nextTo('pistuk', 'kindergarten', () =>
              nextTo('park', 'pistuk', () =>
                nextTo('cityHall', 'school', () =>
                  nextTo('beach', 'cityHall', () => { count++; placeGroceryBus(); })))))));
      del('mall');
    }
    ['sarah', 'kindergarten', 'field', 'school'].forEach(del);
  }
}

const list = [...results.values()];
console.log(`options: ${JSON.stringify(opts)}  partial layouts tried: ${count}  valid layouts: ${list.length}`);
if (outFile) fs.writeFileSync(outFile, JSON.stringify({ opts, layouts: list }, null, 1));
