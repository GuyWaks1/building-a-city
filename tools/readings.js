// Independent second solver + "other readings" check.
//
// It does NOT use solver/solve.js or its shortcuts: it builds every layout by following the
// clues that tie two sites together (side by side, straight lines, "right south of"), with no
// board-size limit, then checks the rest of the clues with its own code. Each clue can be read
// in more than one way by a player; every reading we accept must give exactly the one answer.
//
// Usage: node tools/readings.js      (exit code 1 if an accepted reading has != 1 answer)
// Tests import runReadings() and get the same results without printing.
import { pathToFileURL } from 'node:url';
import { checkLayout } from '../src/game/rules.js';
import { ANSWER } from '../src/game/answer.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const k = (r, c) => r + ',' + c;
const man = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
const adj = (a, b) => man(a, b) === 1;

// walking distances over side-by-side tiles only
function allDist(L, from) {
  const occ = new Map(Object.entries(L).map(([id, p]) => [k(p[0], p[1]), id]));
  const d = { [from]: 0 }, q = [from];
  while (q.length) {
    const id = q.shift(); const [r, c] = L[id];
    for (const [dr, dc] of DIRS) {
      const n = occ.get(k(r + dr, c + dc));
      if (n !== undefined && d[n] === undefined) { d[n] = d[id] + 1; q.push(n); }
    }
  }
  return d;
}

function check(L, v) {
  const P = Object.values(L);
  const minR = Math.min(...P.map((p) => p[0])), maxR = Math.max(...P.map((p) => p[0]));
  const minC = Math.min(...P.map((p) => p[1])), maxC = Math.max(...P.map((p) => p[1]));
  // note: connected city / every site has a neighbour
  if (v.conn === 'full') { if (Object.keys(allDist(L, 'mall')).length !== 14) return false; }
  else for (const [id, p] of Object.entries(L)) if (!Object.entries(L).some(([j, q]) => j !== id && adj(p, q))) return false;
  const dist = v.walk === 'grid' ? (a, b) => man(L[a], L[b]) : (a, b) => allDist(L, a)[b];
  if (L.field[0] !== minR) return false;                                   // 1
  if (L.mall[1] !== minC) return false;                                    // 2 mall by the road (west)
  if (L.sarah[1] === minC) return false;                                   // 3 Sarah not by the road
  if (v.sarah === 'strictWest' && !(L.mall[0] === L.sarah[0] && L.mall[1] === L.sarah[1] - 1)) return false;
  if (v.sarah === 'adjMall' && !adj(L.mall, L.sarah)) return false;
  if (v.sarah === 'adjShopAny' && !(adj(L.mall, L.sarah) || adj(L.grocery, L.sarah))) return false;
  const kb = dist('kindergarten', 'beach');                                // 7
  if (kb !== undefined && kb < v.beachSteps) return false;
  const K = L.kindergarten, B = L.bus;                                     // 10
  const ns = (K[0] === minR && B[0] === maxR) || (B[0] === minR && K[0] === maxR);
  const we = (K[1] === minC && B[1] === maxC) || (B[1] === minC && K[1] === maxC);
  if (v.ends === 'edges' && !((maxR > minR && ns) || (maxC > minC && we))) return false;
  if (v.ends === 'ns' && !(maxR > minR && ns)) return false;
  if (v.ends === 'farthest') { const d = allDist(L, 'kindergarten'); if (d.bus !== Math.max(...Object.values(d))) return false; }
  if (adj(L.synagogue, L.field)) return false;                             // 13
  const p = L.police, a = L.cityHall;                                      // 15
  const pw = (p[1] === minC && a[1] === maxC) || (a[1] === minC && p[1] === maxC);
  const pn = (p[0] === minR && a[0] === maxR) || (a[0] === minR && p[0] === maxR);
  if (v.police === 'edges' && !((maxC > minC && pw) || (maxR > minR && pn))) return false;
  if (v.police === 'ew' && !(maxC > minC && pw)) return false;
  if (v.police === 'diameter') { let D = 0; for (const x of P) for (const y of P) D = Math.max(D, man(x, y)); if (man(p, a) !== D) return false; }
  return true;
}

function solve(v) {
  const maxGap = v.gaps ? 3 : 1;
  // clues 4, 5, 6, 8, 9, 11, 12, 14 are built in here; clue 3 too unless the reading frees the mall
  const steps = [
    { id: 'sarah', from: 'kindergarten', kind: 'adj' },
    { id: 'field', from: 'kindergarten', kind: 'line', prev: 'sarah' },
    { id: 'school', from: 'field', kind: 'line', prev: 'kindergarten' },
    { id: 'cityHall', from: 'school', kind: 'dir', d: [1, 0] },
    { id: 'beach', from: 'cityHall', kind: 'dir', d: [1, 0] },
    { id: 'pistuk', from: 'kindergarten', kind: 'adj' },
    { id: 'park', from: 'pistuk', kind: 'adj' },
    { id: 'grocery', from: 'park', kind: 'line', prev: 'pistuk' },
    { id: 'bus', from: 'grocery', kind: 'line', prev: 'park' },
    v.sarah === 'adjShopAny' || v.sarah === 'notRoadOnly' ? { id: 'mall', kind: 'free' } : { id: 'mall', from: 'sarah', kind: 'adj' },
    { id: 'train', from: 'mall', kind: 'adj' },
    { id: 'synagogue', from: 'train', kind: 'adj' },
    { id: 'police', from: 'synagogue', kind: 'line', prev: 'train' },
  ];
  const L = { kindergarten: [0, 0] }, used = new Set([k(0, 0)]), found = new Map();
  function go(i) {
    if (i === steps.length) {
      if (!check(L, v)) return;
      const mr = Math.min(...Object.values(L).map((p) => p[0])), mc = Math.min(...Object.values(L).map((p) => p[1]));
      const N = {}; for (const [id, [r, c]] of Object.entries(L)) N[id] = [r - mr, c - mc];
      found.set(Object.keys(N).sort().map((id) => id + N[id]).join('|'), N);
      return;
    }
    const s = steps[i]; const cands = [];
    if (s.kind === 'adj') { const [r, c] = L[s.from]; for (const [dr, dc] of DIRS) cands.push([r + dr, c + dc]); }
    else if (s.kind === 'dir') { const [r, c] = L[s.from]; cands.push([r + s.d[0], c + s.d[1]]); }
    else if (s.kind === 'line') {
      const [r, c] = L[s.from], [pr, pc] = L[s.prev]; const ur = Math.sign(r - pr), uc = Math.sign(c - pc);
      for (let g = 1; g <= maxGap; g++) cands.push([r + ur * g, c + uc * g]);
    } else for (let r = -10; r <= 10; r++) for (let c = -12; c <= 12; c++) cands.push([r, c]);
    for (const [r, c] of cands) {
      if (used.has(k(r, c))) continue;
      L[s.id] = [r, c]; used.add(k(r, c)); go(i + 1); used.delete(k(r, c)); delete L[s.id];
    }
  }
  go(0);
  return [...found.values()];
}

const BASE = { conn: 'full', walk: 'tiles', sarah: 'strictWest', beachSteps: 3, ends: 'edges', police: 'edges', gaps: false };
// Readings a player could reasonably take from the current sentences: each must give exactly 1 answer.
const ACCEPTED = [
  ['current reading', {}],
  ['note 2 word for word: each site only needs one neighbour', { conn: 'each' }],
  ['clue 7: "at least 3 sites" counted without the beach', { beachSteps: 4 }],
  ['clue 10: far ends = north and south only', { ends: 'ns' }],
  ['clue 15: end to end = east and west only', { police: 'ew' }],
  ['clue 3: the "shops" may be the grocery or the mall', { sarah: 'adjShopAny' }],
  ['clue 3: shops next to Sarah on any side', { sarah: 'adjMall' }],
];
// Readings the sentences/notes rule out; printed for information only.
const INFO = [
  ['walking through empty squares (ruled out by the note)', { walk: 'grid' }],
  ['straight walks skipping squares (ruled out by the note)', { gaps: true, walk: 'grid' }],
  ['clue 3 read only as "not next to the road"', { sarah: 'notRoadOnly' }],
  ['clue 10: bus is the site farthest from the kindergarten', { ends: 'farthest' }],
  ['clue 15: the two sites farthest apart in the city', { police: 'diameter' }],
];

const sig = (L) => Object.keys(L).sort().map((id) => id + L[id]).join('|');

// Returns { ok, accepted: [{ name, count, good }], agrees, info: [{ name, count }] }.
// "good" = exactly one answer, and it is src/game/answer.js.
export function runReadings({ withInfo = true } = {}) {
  const accepted = ACCEPTED.map(([name, over]) => {
    const sols = solve({ ...BASE, ...over });
    return { name, count: sols.length, good: sols.length === 1 && sig(sols[0]) === sig(ANSWER) };
  });
  const agrees = checkLayout(ANSWER).every((r) => r.ok);
  const info = withInfo ? INFO.map(([name, over]) => ({ name, count: solve({ ...BASE, ...over }).length })) : [];
  return { ok: agrees && accepted.every((a) => a.good), accepted, agrees, info };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const res = runReadings();
  for (const a of res.accepted) console.log(`${a.good ? 'ok  ' : 'FAIL'} ${a.count} answer(s) – ${a.name}`);
  console.log(`${res.agrees ? 'ok  ' : 'FAIL'} src/game/rules.js accepts the same answer`);
  for (const i of res.info) console.log(`info ${i.count} answer(s) – ${i.name}`);
  process.exit(res.ok ? 0 : 1);
}
