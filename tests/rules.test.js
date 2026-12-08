import { describe, it, expect } from 'vitest';
import { checkClues, checkLayout, CLUES, TILES } from '../src/game/rules.js';
import { ANSWER, ANSWERS } from '../src/game/answer.js';

// copy of the sheet's answer with some tiles moved: { tileId: [row, col] }
const moved = (changes) => ({ ...ANSWER, ...changes });
const failedRules = (layout) => checkLayout(layout).filter((r) => !r.ok).map((r) => r.id).sort();
const failedClues = (layout) => checkClues(layout).map((c, i) => (c.ok ? null : i)).filter((i) => i !== null);

describe('the correct cities', () => {
  it('each places every tile once, on different squares', () => {
    for (const L of ANSWERS) {
      expect(Object.keys(L).sort()).toEqual(Object.keys(TILES).sort());
      expect(new Set(Object.values(L).map(String)).size).toBe(14);
    }
  });

  it('each passes every rule and every clue', () => {
    expect(CLUES).toHaveLength(17);
    for (const L of ANSWERS) {
      expect(failedRules(L)).toEqual([]);
      const clues = checkClues(L);
      expect(clues).toHaveLength(CLUES.length + 1); // the note + 17 clues
      expect(clues.every((c) => c.ok)).toBe(true);
    }
  });

  it('still pass when the whole city is shifted on the board', () => {
    const shifted = Object.fromEntries(Object.entries(ANSWER).map(([id, [r, c]]) => [id, [r + 3, c + 5]]));
    expect(failedRules(shifted)).toEqual([]);
  });
});

// Layouts with a known mistake must fail exactly the expected rules.
// Clue numbers below are positions in checkClues(): 0 = the note, 1..17 = the clues.
describe('layouts with a mistake', () => {
  it('swapping the grocery and the bus: the straight way to the bus no longer passes the grocery', () => {
    const L = moved({ grocery: ANSWER.bus, bus: ANSWER.grocery });
    expect(failedRules(L)).toEqual(['busStraight', 'kindergartenBusEnds']);
    expect(failedClues(L)).toEqual([11, 12]);
  });

  it('a tile on its own breaks "every site touches another"', () => {
    const L = moved({ bus: [6, 2] });
    expect(failedRules(L)).toContain('connected');
    expect(failedClues(L)).toContain(0);
  });

  it('a diagonal neighbour does not count as next to', () => {
    // park diagonal to Pistuk instead of right below
    const L = moved({ park: [2, 3] });
    expect(failedRules(L)).toContain('pistukPark');
    expect(failedClues(L)).toContain(10);
  });

  it('city hall away from the school and the kindergarten breaks clue 6', () => {
    const L = moved({ cityHall: [2, 3], beach: [2, 4] });
    expect(failedRules(L)).toContain('cityHallEducation');
    expect(failedClues(L)).toContain(6);
  });

  it('the beach away from city hall breaks clue 7', () => {
    const L = moved({ beach: [4, 3] });
    expect(failedRules(L)).toContain('cityHallBeach');
    expect(failedClues(L)).toContain(7);
  });

  it('a short walk from the kindergarten to the beach breaks clue 8', () => {
    // beach right under Pistuk's east side: kindergarten -> field -> (1,3) is 2 steps
    const L = moved({ beach: [1, 3], cityHall: [1, 4] });
    expect(failedRules(L)).toContain('kindergartenFarBeach');
    expect(failedClues(L)).toContain(8);
  });

  it('the synagogue next to the field breaks clue 15', () => {
    const L = moved({ synagogue: [1, 3], train: [1, 2], pistuk: [1, 0] });
    expect(failedRules(L)).toContain('synagogueNotField');
    expect(failedClues(L)).toContain(15);
  });

  it('the police not past the synagogue from the train breaks clue 16', () => {
    // police next to the train, beside the synagogue's path
    const L = moved({ police: [1, 1] });
    expect(failedRules(L)).toContain('policeTrain');
    expect(failedClues(L)).toContain(16);
  });

  it('Sarah next to the road breaks clue 3', () => {
    const L = moved({ sarah: ANSWER.mall, mall: ANSWER.sarah });
    expect(failedRules(L)).toContain('sarahQuiet');
    expect(failedClues(L)).toContain(3);
  });

  it('flipping the city east-west puts the mall away from the road', () => {
    const flipped = Object.fromEntries(Object.entries(ANSWER).map(([id, [r, c]]) => [id, [r, 4 - c]]));
    expect(failedRules(flipped)).toContain('mallRoad');
  });

  it('police not at the far end from city hall breaks clue 17', () => {
    // police moved next to the synagogue's east side keeps it off the west edge
    const L = moved({ police: [2, 1] });
    expect(failedRules(L)).toContain('policeFarCityHall');
    expect(failedClues(L)).toContain(17);
  });
});
