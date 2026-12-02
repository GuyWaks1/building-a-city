import { describe, it, expect } from 'vitest';
import { checkClues, checkLayout, CLUES, TILES } from '../src/game/rules.js';
import { ANSWER } from '../src/game/answer.js';

// copy of the answer with some tiles moved: { tileId: [row, col] }
const moved = (changes) => ({ ...ANSWER, ...changes });
const failedRules = (layout) => checkLayout(layout).filter((r) => !r.ok).map((r) => r.id).sort();
const failedClues = (layout) => checkClues(layout).map((c, i) => (c.ok ? null : i)).filter((i) => i !== null);

describe('the answer', () => {
  it('places every tile once, on different squares', () => {
    expect(Object.keys(ANSWER).sort()).toEqual(Object.keys(TILES).sort());
    expect(new Set(Object.values(ANSWER).map(String)).size).toBe(14);
  });

  it('passes every rule and every clue', () => {
    expect(failedRules(ANSWER)).toEqual([]);
    const clues = checkClues(ANSWER);
    expect(clues).toHaveLength(CLUES.length + 1); // the note + 15 clues
    expect(clues.every((c) => c.ok)).toBe(true);
  });

  it('still passes when the whole city is shifted on the board', () => {
    const shifted = Object.fromEntries(Object.entries(ANSWER).map(([id, [r, c]]) => [id, [r + 3, c + 5]]));
    expect(failedRules(shifted)).toEqual([]);
  });
});

// Layouts with a known mistake must fail exactly the expected rules.
// Clue numbers below are positions in checkClues(): 0 = the note, 1..15 = the clues.
describe('layouts with a mistake', () => {
  it('swapping the grocery and the bus breaks the straight walk and the far ends', () => {
    const L = moved({ grocery: ANSWER.bus, bus: ANSWER.grocery });
    expect(failedRules(L)).toEqual(['groceryOnWay', 'kindergartenBusEnds']);
    expect(failedClues(L)).toEqual([9, 10]);
  });

  it('a tile on its own breaks "every site touches another"', () => {
    const L = moved({ bus: [6, 2] });
    expect(failedRules(L)).toContain('connected');
    expect(failedClues(L)).toContain(0);
  });

  it('a diagonal neighbour does not count as next to', () => {
    // park diagonal to Pistuk instead of right below
    const L = moved({ park: [2, 3] });
    expect(failedRules(L)).toEqual(expect.arrayContaining(['pistukPark', 'groceryOnWay']));
  });

  it('beach north of city hall breaks clue 6', () => {
    const L = moved({ beach: [2, 5], cityHall: [1, 4] });
    expect(failedRules(L)).toContain('cityHallBeach');
    expect(failedClues(L)).toContain(6);
  });

  it('the synagogue next to the field breaks clue 13', () => {
    const L = moved({ synagogue: [1, 3], train: [1, 2], pistuk: [1, 0] });
    expect(failedRules(L)).toContain('synagogueNotField');
    expect(failedClues(L)).toContain(13);
  });

  it('Sarah next to the road breaks clue 3', () => {
    const L = moved({ sarah: ANSWER.mall, mall: ANSWER.sarah });
    expect(failedRules(L)).toContain('sarahQuiet');
    expect(failedClues(L)).toContain(3);
  });

  it('flipping the city east-west breaks the road clues', () => {
    const flipped = Object.fromEntries(Object.entries(ANSWER).map(([id, [r, c]]) => [id, [r, 4 - c]]));
    expect(failedRules(flipped)).toEqual(expect.arrayContaining(['mallRoad', 'sarahQuiet']));
  });

  it('police not at the far end from city hall breaks clue 15', () => {
    // police moved up next to the synagogue's east side keeps it off the west edge
    const L = moved({ police: [2, 1] });
    expect(failedRules(L)).toContain('policeFarCityHall');
    expect(failedClues(L)).toContain(15);
  });
});
