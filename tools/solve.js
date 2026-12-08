// Finds every layout that passes all rules in src/game/rules.js.
// Usage: node tools/solve.js [--out file.json]
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { RULES, bounds } from '../src/game/rules.js';

const SLOW = new Set(['connected', 'kindergartenFarBeach', 'policeTrain', 'busStraight']);
// cheap rules first, walking-distance rules last; stop at the first failure
const ORDERED = [...RULES].sort((a, b) => SLOW.has(a.id) - SLOW.has(b.id));
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const k = (r, c) => r * 1000 + c;

// Returns { layouts, tried }; layouts are normalised so the north row and west column are 0.
// The search builds the city from the clues that tie two sites together (side by side, the
// straight walk to school), then places the grocery and the bus stop anywhere next to the city,
// and checks every rule.
export function solveAll() {
  const L = {}, used = new Set(), results = new Map();
  const put = (id, p) => { L[id] = p; used.add(k(...p)); };
  const del = (id) => { used.delete(k(...L[id])); delete L[id]; };
  const around = (id) => DIRS.map(([dr, dc]) => [L[id][0] + dr, L[id][1] + dc]);
  const frontier = () => {
    const out = new Map();
    for (const [r, c] of Object.values(L)) for (const [dr, dc] of DIRS) if (!used.has(k(r + dr, c + dc))) out.set(k(r + dr, c + dc), [r + dr, c + dc]);
    return [...out.values()];
  };
  // things that can't be undone by placing more sites: nothing north of the field, nothing west of
  // the mall, Sarah not in the mall's column, the synagogue not next to the field
  const okSoFar = () => {
    const P = Object.values(L);
    if (L.field && P.some((p) => p[0] < L.field[0])) return false;
    if (L.mall && P.some((p) => p[1] < L.mall[1])) return false;
    if (L.mall && L.sarah[1] === L.mall[1]) return false;
    if (L.synagogue && Math.abs(L.synagogue[0] - L.field[0]) + Math.abs(L.synagogue[1] - L.field[1]) === 1) return false;
    return true;
  };
  const ahead = (from, prev) => [[2 * L[from][0] - L[prev][0], 2 * L[from][1] - L[prev][1]]];
  const steps = [
    ['sarah', () => around('kindergarten')],
    ['field', () => ahead('kindergarten', 'sarah')],
    ['school', () => ahead('field', 'kindergarten')],
    ['pistuk', () => around('kindergarten')],
    ['park', () => around('pistuk')],
    ['cityHall', () => [...around('school'), ...around('kindergarten')]],
    ['beach', () => around('cityHall')],
    ['mall', () => around('sarah')],
    ['train', () => around('mall')],
    ['synagogue', () => around('train')],
    ['police', () => around('synagogue')],
  ];
  let tried = 0;
  function finish() {
    const x = { b: bounds(L) };
    if (!ORDERED.every((r) => r.check(L, x))) return;
    const norm = {};
    for (const [id, [r, c]] of Object.entries(L)) norm[id] = [r - x.b.minR, c - x.b.minC];
    results.set(Object.keys(norm).sort().map((id) => id + norm[id].join(':')).join('|'), norm);
  }
  function go(order, i) {
    if (i === order.length) { tried++; finish(); return; }
    const [id, cands] = order[i];
    const seen = new Set();
    for (const p of cands()) {
      if (used.has(k(...p)) || seen.has(k(...p))) continue;
      seen.add(k(...p));
      put(id, p);
      if (okSoFar()) go(order, i + 1);
      del(id);
    }
  }
  put('kindergarten', [0, 0]);
  // the grocery and the bus stop go next to the city, in both orders (one may hang off the other)
  for (const last of [['grocery', 'bus'], ['bus', 'grocery']]) go([...steps, ...last.map((id) => [id, frontier])], 0);
  return { layouts: [...results.values()], tried };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const oi = args.indexOf('--out');
  const { layouts, tried } = solveAll();
  console.log(`layouts tried: ${tried}  valid layouts: ${layouts.length}`);
  for (const L of layouts) console.log(JSON.stringify(L));
  if (oi >= 0) fs.writeFileSync(args[oi + 1], JSON.stringify({ layouts }, null, 1));
}
