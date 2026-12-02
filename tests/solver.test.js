import { describe, it, expect } from 'vitest';
import { solveAll } from '../tools/solve.js';
import { runReadings } from '../tools/readings.js';
import { ANSWER } from '../src/game/answer.js';

const sig = (L) => Object.keys(L).sort().map((id) => id + L[id]).join('|');

// The full searches take a while; they guard against a clue change that adds or removes answers.
describe('only one correct city', () => {
  it('the full search finds exactly the answer', () => {
    const { layouts } = solveAll();
    expect(layouts).toHaveLength(1);
    expect(sig(layouts[0])).toBe(sig(ANSWER));
  }, 300_000);

  it('the independent solver agrees under every accepted reading', () => {
    const res = runReadings({ withInfo: false });
    for (const a of res.accepted) expect({ reading: a.name, count: a.count, good: a.good }).toEqual({ reading: a.name, count: 1, good: true });
    expect(res.agrees).toBe(true);
  }, 300_000);
});
