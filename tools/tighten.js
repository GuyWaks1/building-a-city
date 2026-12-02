// Tests candidate extra conditions against the layouts the current clues allow.
// Adding a condition can only remove layouts, so filtering the search results is exact.
// Usage: node tools/tighten.js [--loose-sarah]   (the loose reading of clue 3 leaves 2 layouts)
import { bounds, DEFAULT_OPTS } from '../src/game/rules.js';
import { ANSWER as MINE } from '../src/game/answer.js';
import { solveAll } from './solve.js';

const opts = { ...DEFAULT_OPTS, sarahStrict: !process.argv.includes('--loose-sarah') };
const { layouts } = solveAll(opts);
console.log('layouts the clues allow:', layouts.length, JSON.stringify(opts));

const south = (a, b) => a[1] === b[1] && a[0] === b[0] + 1; // a directly south of b
const adj = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
const line = (L, ids) => { // consecutive straight line in given order
  const p = ids.map((i) => L[i]); const dr = p[1][0] - p[0][0], dc = p[1][1] - p[0][1];
  if (Math.abs(dr) + Math.abs(dc) !== 1) return false;
  return p.every((q, i) => q[0] === p[0][0] + dr * i && q[1] === p[0][1] + dc * i);
};

const C = {
  beachEast: { he: 'חוף הים נמצא בקצה המזרחי של העיר', f: (L) => L.beach[1] === bounds(L).maxC },
  beachEastOnly: { he: 'חוף הים הוא המקום המזרחי ביותר בעיר (אין אתר מזרחי ממנו)', f: (L) => Object.entries(L).every(([id, p]) => id === 'beach' || p[1] < L.beach[1]) },
  cityHallSouthOfSchool: { he: 'ראש העיר רואה מהחלון את בית הספר שנמצא צפונית לו', f: (L) => south(L.cityHall, L.school) },
  beachSouthOfCityHall: { he: 'רוחות הים מגיעות לעירייה מדרום', f: (L) => south(L.beach, L.cityHall) },
  parkSouthOfPistuk: { he: 'פיסטוק יורד דרומה לפארק', f: (L) => south(L.park, L.pistuk) },
  synagogueSouthOfTrain: { he: 'בית הכנסת נמצא מדרום לתחנת הרכבת', f: (L) => south(L.synagogue, L.train) },
  policeSouthOfSynagogue: { he: 'המשטרה נמצאת מדרום לבית הכנסת', f: (L) => south(L.police, L.synagogue) },
  pistukStraightToBus: { he: 'פיסטוק הולך בקו ישר: פארק, מכולת, תחנת אוטובוס', f: (L) => line(L, ['pistuk', 'park', 'grocery', 'bus']) },
  groceryNorthOfBus: { he: 'המכולת צמודה לתחנת האוטובוס מצפון', f: (L) => south(L.bus, L.grocery) },
  groceryAdjPark: { he: 'המכולת צמודה לפארק', f: (L) => adj(L.grocery, L.park) },
  westColumn4: { he: 'קניון, רכבת, בית כנסת, משטרה בקו ישר מצפון לדרום', f: (L) => line(L, ['mall', 'train', 'synagogue', 'police']) },
  policeSouthwest: { he: 'המשטרה בפינה הדרום-מערבית', f: (L) => L.police[1] === 0 && L.police[0] === Math.max(...Object.values(L).filter((p) => p[1] === 0).map((p) => p[0])) },
  busSouthOnly: { he: 'תחנת האוטובוס היא המקום הדרומי ביותר בעיר (אין אתר נוסף בשורה שלה)', f: (L) => Object.entries(L).every(([id, p]) => id === 'bus' || p[0] < L.bus[0]) },
};

const mineOk = Object.entries(C).filter(([, c]) => c.f(MINE)).map(([k]) => k);
console.log('candidates your answer passes:', mineOk.length, '/', Object.keys(C).length);
for (const [k, c] of Object.entries(C)) console.log(String(layouts.filter(c.f).length).padStart(4), k, c.f(MINE) ? '' : '  (breaks your answer)');

// smallest combinations (only ones your answer passes) that leave <= 10
const keys = mineOk;
const best = [];
for (let size = 1; size <= 3; size++) {
  const combos = (arr, n, s = 0, cur = []) => n === 0 ? [cur] : arr.slice(s).flatMap((x, i) => combos(arr, n - 1, s + i + 1, [...cur, x]));
  for (const combo of combos(keys, size)) {
    const n = layouts.filter((L) => combo.every((k) => C[k].f(L))).length;
    if (n <= 10) best.push([size, n, combo.join(' + ')]);
  }
  if (best.length) break;
}
best.sort((a, b) => a[1] - b[1]);
console.log('\nsmallest sets leaving <= 10:');
for (const b of best) console.log(b[1], ':', b[2]);
