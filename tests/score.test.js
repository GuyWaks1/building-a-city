import { describe, it, expect } from 'vitest';
import { scoreLayout, matchAnswer, isComplete } from '../src/game/score.js';
import { ANSWER, ANSWERS, BEST_INDEX, BEST_STEPS, parkToBeach } from '../src/game/answer.js';

const shift = (L, dr, dc) => Object.fromEntries(Object.entries(L).map(([id, [r, c]]) => [id, [r + dr, c + dc]]));

describe('scoring', () => {
  it('every correct city scores 19 of 19, and is recognised as that city', () => {
    ANSWERS.forEach((L, i) => expect(scoreLayout(L)).toMatchObject({ passed: 19, total: 19, exact: true, index: i }));
    const s = scoreLayout(ANSWER);
    expect(s.correct).toHaveLength(14);
  });

  it('the answer anywhere on the board is still exact', () => {
    expect(scoreLayout(shift(ANSWER, -2, 3))).toMatchObject({ passed: 19, exact: true });
  });

  it('swapping two cards: 12 right, and the failed clues are listed by number', () => {
    const s = scoreLayout({ ...ANSWER, grocery: ANSWER.bus, bus: ANSWER.grocery });
    expect(s.exact).toBe(false);
    expect(s.correct).toHaveLength(12);
    expect(s.correct).not.toContain('bus');
    expect(s.passed).toBe(17);
    expect(s.clues.filter((c) => !c.ok).map((c) => c.n)).toEqual([14, 15]);
  });

  it('one card moved away does not make the rest count as wrong', () => {
    // the bus moved to the far west: the city's west edge moves, but 13 cards are still in place
    const s = scoreLayout({ ...ANSWER, bus: [3, -1] });
    expect(s.correct).toHaveLength(13);
    expect(s.exact).toBe(false);
  });

  it('a mirrored city has few cards right even though they look similar', () => {
    const mirrored = Object.fromEntries(Object.entries(ANSWER).map(([id, [r, c]]) => [id, [r, 4 - c]]));
    expect(matchAnswer(mirrored).correct.length).toBeLessThan(14);
  });

  it('needs all 14 cards', () => {
    const { bus, ...rest } = ANSWER;
    expect(isComplete(rest)).toBe(false);
    expect(() => scoreLayout(rest)).toThrow();
  });

  it('a city close to another correct city is compared with that one', () => {
    // solution 5 (park east of Pistuk, beach east of city hall) with the bus moved
    const s = scoreLayout({ ...ANSWERS[4], bus: [3, 3] });
    expect(s.index).toBe(4);
    expect(s.correct).toHaveLength(13);
    expect(s.exact).toBe(false);
  });

  it('note is clue 0 and the sheet clues are 1..18', () => {
    const s = scoreLayout(ANSWER);
    expect(s.clues.map((c) => c.n)).toEqual([...Array(19).keys()]);
    expect(s.clues[1].text).toContain('מגרש הכדורגל');
  });
});

describe('the best city (shortest walk from the park to the beach)', () => {
  it('is city 3, the only one with a 2-step walk', () => {
    expect(ANSWERS.map(parkToBeach)).toEqual([6, 6, 2, 4, 4, 6, 6, 6]);
    expect(BEST_STEPS).toBe(2);
    expect(BEST_INDEX).toBe(2);
    expect(ANSWERS.filter((L) => parkToBeach(L) === BEST_STEPS)).toHaveLength(1);
  });

  it('only city 3 scores as best; the other 7 are good cities with their own walk', () => {
    ANSWERS.forEach((L, i) => {
      const s = scoreLayout(L);
      expect(s.exact).toBe(true);
      expect(s.best).toBe(i === 2);
      expect(s.steps).toBe(parkToBeach(L));
    });
  });

  it('city 3 anywhere on the board is still best', () => {
    expect(scoreLayout(shift(ANSWERS[2], 3, -1))).toMatchObject({ exact: true, best: true, steps: 2 });
  });

  it('a city that breaks a clue is never best, even with a 2-step walk', () => {
    const L = ANSWERS[2];
    const s = scoreLayout({ ...L, grocery: L.bus, bus: L.grocery });
    expect(s.steps).toBe(2);
    expect(s.exact).toBe(false);
    expect(s.best).toBe(false);
  });
});
