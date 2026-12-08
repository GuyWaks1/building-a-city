import { describe, it, expect } from 'vitest';
import { solveAll } from '../tools/solve.js';
import { runReadings } from '../tools/readings.js';
import { ANSWERS } from '../src/game/answer.js';

const sig = (L) => Object.keys(L).sort().map((id) => id + L[id]).join('|');

// The full searches guard against a clue change that adds or removes correct cities.
describe('the correct cities', () => {
  it('the full search finds exactly the cities in answer.js', () => {
    const { layouts } = solveAll();
    expect(layouts.map(sig).sort()).toEqual(ANSWERS.map(sig).sort());
  }, 300_000);

  it('the independent solver agrees, and the sheet answer holds under every accepted reading', () => {
    const res = runReadings({ withInfo: false });
    expect(res.main).toEqual({ count: ANSWERS.length, same: true });
    for (const a of res.accepted) expect({ reading: a.name, good: a.good }).toEqual({ reading: a.name, good: true });
    expect(res.agrees).toBe(true);
  }, 300_000);
});
