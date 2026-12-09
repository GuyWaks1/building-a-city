import { describe, it, expect } from 'vitest';
import { scoreLayout, matchAnswer, isComplete } from '../src/game/score.js';
import { ANSWER, ANSWERS } from '../src/game/answer.js';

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
