// Independent second solver + "other readings" check.
//
// It does NOT use src/game/rules.js or tools/solve.js: it builds every layout by following the
// clues that tie two sites together, then checks the rest of the clues with its own code. Each
// sentence can be read in more than one way by a player; for each reading it counts the cities.
//
// What must hold (exit code 1 otherwise):
//  - the main reading gives exactly the cities in src/game/answer.js (ANSWERS)
//  - the sheet's own answer (ANSWER) is right under every accepted reading
//  - src/game/rules.js accepts every city in ANSWERS
//
// Usage: node tools/readings.js      Tests import runReadings() and get the same results.
import { pathToFileURL } from 'node:url';
import { checkLayout } from '../src/game/rules.js';
import { ANSWER, ANSWERS } from '../src/game/answer.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const k = (r, c) => r * 1000 + c;
const man = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
const adj = (a, b) => man(a, b) === 1;

// walking distances over side-by-side tiles only
function dists(L, from) {
  const occ = new Map(Object.entries(L).map(([id, p]) => [k(p[0], p[1]), id]));
  const d = { [from]: 0 }, q = [from];
  while (q.length) {
    const id = q.shift(); const [r, c] = L[id];
    for (const [dr, dc] of DIRS) { const n = occ.get(k(r + dr, c + dc)); if (n !== undefined && d[n] === undefined) { d[n] = d[id] + 1; q.push(n); } }
  }
  return d;
}

// every clue, under reading v; L is a full layout
export function check(L, v) {
  const P = Object.values(L);
  const minR = Math.min(...P.map((p) => p[0])), maxR = Math.max(...P.map((p) => p[0]));
  const minC = Math.min(...P.map((p) => p[1])), maxC = Math.max(...P.map((p) => p[1]));
  const dk = dists(L, 'kindergarten');
  if (Object.keys(dk).length !== 14) return false;                                  // note
  if (L.field[0] !== minR || L.mall[1] !== minC || L.sarah[1] === minC) return false; // 1, 2, 3
  if (v.shops === 'mall' && !adj(L.mall, L.sarah)) return false;                    // 3 "shops right by her house"
  if (v.shops === 'mallWest' && !(L.mall[0] === L.sarah[0] && L.mall[1] === L.sarah[1] - 1)) return false;
  if (v.shops === 'anyShop' && !(adj(L.mall, L.sarah) || adj(L.grocery, L.sarah))) return false;
  if (!adj(L.sarah, L.kindergarten)) return false;                                  // 4
  const d = [L.kindergarten[0] - L.sarah[0], L.kindergarten[1] - L.sarah[1]];        // 5
  if (!['field', 'school'].every((id, i) => L[id][0] === L.kindergarten[0] + d[0] * (i + 1) && L[id][1] === L.kindergarten[1] + d[1] * (i + 1))) return false;
  if (v.hall === 'either' && !(adj(L.cityHall, L.school) || adj(L.cityHall, L.kindergarten))) return false; // 6
  if (v.hall === 'school' && !adj(L.cityHall, L.school)) return false;
  if (!adj(L.cityHall, L.beach)) return false;                                      // 7
  if (dk.beach < v.beachSteps) return false;                                        // 8
  if (!adj(L.pistuk, L.kindergarten) || !adj(L.pistuk, L.park)) return false;       // 9, 10
  { // 11: straight walk Pistuk -> bus over sites, through the grocery (and the park, if v.busPark)
    const a = L.pistuk, b = L.bus;
    if (a[0] !== b[0] && a[1] !== b[1]) return false;
    const n = man(a, b), s = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
    const occ = new Map(Object.entries(L).map(([id, p]) => [k(p[0], p[1]), id]));
    const on = [];
    for (let i = 1; i < n; i++) { const id = occ.get(k(a[0] + s[0] * i, a[1] + s[1] * i)); if (!id) return false; on.push(id); }
    if (!on.includes('grocery') || (v.busPark && !on.includes('park'))) return false;
  }
  const ends = (a, b, dirs) => (dirs.includes('ns') && maxR > minR && ((a[0] === minR && b[0] === maxR) || (b[0] === minR && a[0] === maxR))) ||
    (dirs.includes('we') && maxC > minC && ((a[1] === minC && b[1] === maxC) || (b[1] === minC && a[1] === maxC)));
  if (!ends(L.kindergarten, L.bus, v.ends)) return false;                           // 12
  if (!adj(L.mall, L.train) || !adj(L.train, L.synagogue)) return false;            // 13, 14
  if (adj(L.synagogue, L.field)) return false;                                      // 15
  { // 16: the synagogue on the way from the train to the police; "near" = a 2-step walk
    const dt = dists(L, 'train'), ds = dists(L, 'synagogue');
    if (dt.synagogue + ds.police !== dt.police) return false;
    if (v.policeNear && dt.police !== 2) return false;
  }
  if (!ends(L.police, L.cityHall, v.police)) return false;                          // 17
  return true;
}

// Builds every city from the clues that tie two sites together; free sites (the grocery, the bus
// stop, and the police or mall when a reading frees them) go anywhere next to the city.
export function solve(v) {
  const L = {}, used = new Set(), found = new Map();
  const put = (id, p) => { L[id] = p; used.add(k(...p)); };
  const del = (id) => { used.delete(k(...L[id])); delete L[id]; };
  const around = (id) => DIRS.map(([dr, dc]) => [L[id][0] + dr, L[id][1] + dc]);
  const frontier = () => {
    const out = new Map();
    for (const [r, c] of Object.values(L)) for (const [dr, dc] of DIRS) if (!used.has(k(r + dr, c + dc))) out.set(k(r + dr, c + dc), [r + dr, c + dc]);
    return [...out.values()];
  };
  const okSoFar = () => {
    const P = Object.values(L);
    if (L.field && P.some((p) => p[0] < L.field[0])) return false;
    if (L.mall && P.some((p) => p[1] < L.mall[1])) return false;
    if (L.mall && L.sarah[1] === L.mall[1]) return false;
    if (L.synagogue && adj(L.synagogue, L.field)) return false;
    return true;
  };
  const ahead = (from, prev) => [[2 * L[from][0] - L[prev][0], 2 * L[from][1] - L[prev][1]]];
  const core = [
    ['sarah', () => around('kindergarten')],
    ['field', () => ahead('kindergarten', 'sarah')],
    ['school', () => ahead('field', 'kindergarten')],
    ['pistuk', () => around('kindergarten')],
    ['park', () => around('pistuk')],
    ['cityHall', () => (v.hall === 'school' ? around('school') : [...around('school'), ...around('kindergarten')])],
    ['beach', () => around('cityHall')],
  ];
  const mallFree = v.shops === 'anyShop';
  const mall = ['mall', mallFree ? frontier : () => around('sarah')];
  const rail = [['train', () => around('mall')], ['synagogue', () => around('train')]];
  const police = ['police', v.policeNear ? () => around('synagogue') : frontier];
  const free = [['grocery', frontier], ['bus', frontier], ...(v.policeNear ? [] : [police])];
  const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
  function go(order, i) {
    if (i === order.length) {
      if (!check(L, v)) return;
      const P = Object.values(L), mr = Math.min(...P.map((p) => p[0])), mc = Math.min(...P.map((p) => p[1]));
      const N = {}; for (const [id, [r, c]] of Object.entries(L)) N[id] = [r - mr, c - mc];
      found.set(sig(N), N);
      return;
    }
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
  for (const f of perms(free)) {
    // a free mall must come before the train and synagogue that hang off it
    const order = v.policeNear ? [...core, mall, ...rail, police, ...f] : [...core, mall, ...rail, ...f];
    go(order, 0);
  }
  return [...found.values()];
}

const sig = (L) => Object.keys(L).sort().map((id) => id + L[id]).join('|');

// the main reading: what src/game/rules.js checks
const MAIN = { shops: 'mall', hall: 'either', beachSteps: 3, ends: ['ns', 'we'], police: ['ns', 'we'], policeNear: true, busPark: false };
// Other ways a player might read the sentences. The sheet's answer must be right under each;
// the number of cities may change a little.
const ACCEPTED = [
  ['3: the shops right west of Sarah', { shops: 'mallWest' }],
  ['3: the shops may be the grocery or the mall', { shops: 'anyShop' }],
  ['6: close to education = next to the school only', { hall: 'school' }],
  ['8: "at least 3 sites" counted without the beach', { beachSteps: 4 }],
  ['11: the straight way also goes through the park', { busPark: true }],
  ['12: opposite ends = north and south only', { ends: ['ns'] }],
  ['17: end to end = east and west only', { police: ['we'] }],
];
// Readings the sentences rule out; printed for information only.
const INFO = [
  ['16: police anywhere, as long as the synagogue is on the way (ignores "near")', { policeNear: false }],
];

// Returns { ok, main: { count, same }, accepted: [{ name, count, good }], agrees, info: [{ name, count }] }.
export function runReadings({ withInfo = true } = {}) {
  const want = new Set(ANSWERS.map(sig));
  const mainSols = solve(MAIN);
  const main = { count: mainSols.length, same: mainSols.length === want.size && mainSols.every((L) => want.has(sig(L))) };
  const accepted = ACCEPTED.map(([name, over]) => {
    const sols = solve({ ...MAIN, ...over });
    return { name, count: sols.length, good: sols.some((L) => sig(L) === sig(ANSWER)) };
  });
  const agrees = ANSWERS.every((L) => checkLayout(L).every((r) => r.ok));
  const info = withInfo ? INFO.map(([name, over]) => ({ name, count: solve({ ...MAIN, ...over }).length })) : [];
  return { ok: main.same && agrees && accepted.every((a) => a.good), main, accepted, agrees, info };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const res = runReadings();
  console.log(`${res.main.same ? 'ok  ' : 'FAIL'} ${res.main.count} cities – main reading (must be the ${ANSWERS.length} in src/game/answer.js)`);
  for (const a of res.accepted) console.log(`${a.good ? 'ok  ' : 'FAIL'} ${a.count} cities – ${a.name}`);
  console.log(`${res.agrees ? 'ok  ' : 'FAIL'} src/game/rules.js accepts all ${ANSWERS.length} cities`);
  for (const i of res.info) console.log(`info ${i.count} cities – ${i.name}`);
  process.exit(res.ok ? 0 : 1);
}
