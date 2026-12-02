import { describe, it, expect, beforeAll } from 'vitest';
import { detectCards } from '../src/vision/detect.js';
import { fingerprint, recognizeCards, assign, difference } from '../src/vision/recognize.js';
import { ANSWER } from '../src/game/answer.js';
import { TILE_IDS } from '../src/game/board.js';
import { cityPhoto, loadCard } from './fixtures/photo.js';

let refs, cards;
beforeAll(() => {
  cards = Object.fromEntries(TILE_IDS.map((id) => [id, loadCard(id)]));
  refs = Object.fromEntries(TILE_IDS.map((id) => [id, fingerprint(cards[id])]));
});

// detect + recognise; returns { id at each true card position } and the recognition results
function read(photo) {
  const { cards: found } = detectCards(photo.image);
  const rec = recognizeCards(photo.image, found, refs);
  const got = {};
  for (const t of photo.truth) {
    const near = rec.find((r) => Math.abs(r.cx - t.cx) < 20 && Math.abs(r.cy - t.cy) < 20);
    got[t.id] = near?.id ?? 'not found';
  }
  return { got, rec };
}
const expectAllRight = ({ got }) => expect(got).toEqual(Object.fromEntries(Object.keys(got).map((id) => [id, id])));

describe('one-to-one matching', () => {
  it('gives each picture to one card at lowest total cost', () => {
    // best total is 3 + 1 + 6 = 10 (row 0 -> col 2, row 1 -> col 0, row 2 -> col 1)
    expect(assign([[1, 2, 3], [1, 4, 6], [3, 6, 9]])).toEqual([2, 0, 1]);
    expect(assign([[5, 1], [4, 2], [0, 9]])).toEqual([1, -1, 0]); // more cards than pictures
  });
});

describe('recognising cards', () => {
  it('each card picture is closest to itself', () => {
    for (const id of TILE_IDS) {
      const d = TILE_IDS.map((o) => [o, difference(refs[id], refs[o])]).sort((a, b) => a[1] - b[1]);
      expect(d[0][0]).toBe(id);
    }
  });

  it('reads the answer city from a photo', () => {
    const res = read(cityPhoto(ANSWER, { cards }));
    expectAllRight(res);
    expect(res.rec.filter((r) => r.sure).length).toBeGreaterThanOrEqual(12);
  });

  it('reads a city with mistakes (cards swapped)', () => {
    const L = { ...ANSWER, mall: ANSWER.beach, beach: ANSWER.mall, bus: ANSWER.grocery, grocery: ANSWER.bus };
    expectAllRight(read(cityPhoto(L, { cards, seed: 4 })));
  });

  it('copes with a darker photo and warm light', () => {
    expectAllRight(read(cityPhoto(ANSWER, { cards, light: 0.7, tint: [1.08, 1, 0.85], seed: 5 })));
  });

  it('copes with bluish light and with cards that have no white border', () => {
    const blue = read(cityPhoto(ANSWER, { cards, tint: [0.85, 0.95, 1.12], seed: 9 }));
    expectAllRight(blue);
    expect(blue.rec.every((r) => r.sure)).toBe(true);
    expectAllRight(read(cityPhoto(ANSWER, { cards, border: 0, tint: [1.1, 1, 0.85], seed: 11 })));
  });

  it('copes with touching, hand-placed cards on a light table', () => {
    expectAllRight(read(cityPhoto(ANSWER, { cards, gap: 1, jitter: 3, table: [225, 222, 214], seed: 6 })));
  });

  it('copes with small cards (photo taken from further away)', () => {
    expectAllRight(read(cityPhoto(ANSWER, { cards, w: 70, h: 52, gap: 6, border: 3, x0: 30, y0: 30, seed: 8 })));
  });
});
