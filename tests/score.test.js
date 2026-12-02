import { describe, it, expect } from 'vitest';
import { scoreLayout, matchAnswer, isComplete } from '../src/game/score.js';
import { ANSWER } from '../src/game/answer.js';

const shift = (L, dr, dc) => Object.fromEntries(Object.entries(L).map(([id, [r, c]]) => [id, [r + dr, c + dc]]));

describe('scoring', () => {
  it('the answer scores 16 of 16 and every card is right', () => {
    const s = scoreLayout(ANSWER);
    expect(s).toMatchObject({ passed: 16, total: 16, exact: true });
    expect(s.correct).toHaveLength(14);
  });

  it('the answer anywhere on the board is still exact', () => {
    expect(scoreLayout(shift(ANSWER, -2, 3))).toMatchObject({ passed: 16, exact: true });
  });

  it('swapping two cards: 12 right, and the failed clues are listed by number', () => {
    const s = scoreLayout({ ...ANSWER, grocery: ANSWER.bus, bus: ANSWER.grocery });
    expect(s.exact).toBe(false);
    expect(s.correct).toHaveLength(12);
    expect(s.correct).not.toContain('bus');
    expect(s.passed).toBe(14);
    expect(s.clues.filter((c) => !c.ok).map((c) => c.n)).toEqual([9, 10]);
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

  it('note is clue 0 and the sheet clues are 1..15', () => {
    const s = scoreLayout(ANSWER);
    expect(s.clues.map((c) => c.n)).toEqual([...Array(16).keys()]);
    expect(s.clues[1].text).toContain('מגרש הכדורגל');
  });
});
