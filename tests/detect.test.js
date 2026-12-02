import { describe, it, expect } from 'vitest';
import { detectCards } from '../src/vision/detect.js';
import { ANSWER } from '../src/game/answer.js';
import { makePhoto, gridCards } from './fixtures/photo.js';

// every real card has exactly one detection whose centre is within `tol` px of the card's centre
function expectFound(found, cards, tol = 6) {
  expect(found).toHaveLength(cards.length);
  for (const c of cards) {
    const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
    const near = found.filter((f) => Math.abs(f.cx - cx) <= tol && Math.abs(f.cy - cy) <= tol);
    expect(near, `card ${c.id ?? ''} at ${cx},${cy}`).toHaveLength(1);
  }
}

describe('finding cards in a photo', () => {
  it('finds 14 separate cards laid out as the answer', () => {
    const cards = gridCards(ANSWER, { gap: 10 });
    const { cards: found, card } = detectCards(makePhoto({ width: 560, height: 420, cards }));
    expectFound(found, cards);
    expect(card.w).toBeGreaterThan(70);
    expect(card.w).toBeLessThan(90);
  });

  it('splits cards that touch each other (no gaps)', () => {
    const cards = gridCards(ANSWER, { gap: 0 });
    const { cards: found } = detectCards(makePhoto({ width: 520, height: 400, cards }));
    expectFound(found, cards, 8);
  });

  it('handles cards placed by hand (small shifts) with narrow gaps', () => {
    const cards = gridCards(ANSWER, { gap: 6, jitter: 2 });
    const { cards: found } = detectCards(makePhoto({ width: 560, height: 420, cards, seed: 5 }));
    expectFound(found, cards);
  });

  it('handles touching cards that are slightly out of line', () => {
    const cards = gridCards(ANSWER, { gap: 1, jitter: 3, seed: 11 });
    const { cards: found } = detectCards(makePhoto({ width: 560, height: 420, cards, seed: 7 }));
    expectFound(found, cards, 10);
  });

  it('keeps a card whole when part of its picture is the table colour', () => {
    const cards = gridCards(ANSWER, { gap: 10 });
    const { cards: found } = detectCards(makePhoto({ width: 560, height: 420, cards, holeIn: [0, 4, 9] }));
    expectFound(found, cards);
  });

  it('works on a dark table too', () => {
    const cards = gridCards(ANSWER, { gap: 10 });
    const { cards: found } = detectCards(makePhoto({ width: 560, height: 420, cards, table: [35, 38, 42] }));
    expectFound(found, cards);
  });

  it('copes with light falling off across the table', () => {
    const cards = gridCards(ANSWER, { gap: 8 });
    const { cards: found } = detectCards(makePhoto({ width: 560, height: 420, cards, shade: 0.45 }));
    expectFound(found, cards);
  });

  it('does not count an empty square that cards surround on all sides', () => {
    // a ring of touching cards around an empty middle square
    const ring = { a: [0, 0], b: [0, 1], c: [0, 2], d: [1, 0], e: [1, 2], f: [2, 0], g: [2, 1], h: [2, 2] };
    const cards = gridCards(ring, { gap: 1 });
    const { cards: found } = detectCards(makePhoto({ width: 360, height: 300, cards }), { expected: 8 });
    expectFound(found, cards, 8);
  });

  it('finds fewer cards when some are missing', () => {
    const { bus, grocery, ...rest } = ANSWER;
    const cards = gridCards(rest, { gap: 10 });
    const { cards: found } = detectCards(makePhoto({ width: 560, height: 420, cards }));
    expectFound(found, cards);
  });

  it('finds nothing on an empty table', () => {
    expect(detectCards(makePhoto({ width: 300, height: 200, cards: [] })).cards).toEqual([]);
  });

  it('is fast enough for a phone-sized image', () => {
    const cards = gridCards(ANSWER, { x0: 60, y0: 60, w: 130, h: 95, gap: 0 });
    const img = makePhoto({ width: 800, height: 640, cards });
    const t = performance.now();
    const { cards: found } = detectCards(img);
    expect(performance.now() - t).toBeLessThan(1500);
    expectFound(found, cards, 10);
  });
});
