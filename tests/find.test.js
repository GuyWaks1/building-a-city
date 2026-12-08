import { describe, it, expect, beforeAll } from 'vitest';
import { cardTemplates } from '../src/vision/find.js';
import { readPhoto } from '../src/vision/read.js';
import { ANSWER } from '../src/game/answer.js';
import { TILE_IDS } from '../src/game/board.js';
import { cityPhoto, loadCard } from './fixtures/photo.js';

let cards, templates;
beforeAll(() => {
  cards = Object.fromEntries([...TILE_IDS, 'road'].map((id) => [id, loadCard(id)]));
  templates = cardTemplates(cards);
});

// read a photo; returns { id found at each true card position } and the reader's result
function read(photo) {
  const res = readPhoto(photo.image, templates);
  const got = {};
  for (const t of photo.truth) {
    const near = res.recognized.find((r) => Math.abs(r.cx - t.cx) < 20 && Math.abs(r.cy - t.cy) < 20);
    got[t.id] = near?.id ?? 'not found';
  }
  return { got, res, rec: res.recognized };
}
const expectAllRight = ({ got }) => expect(got).toEqual(Object.fromEntries(Object.keys(got).map((id) => [id, id])));

describe('finding the cards in a photo', () => {
  it('reads the answer city', () => {
    const r = read(cityPhoto(ANSWER, { cards }));
    expectAllRight(r);
    expect(r.rec.filter((c) => c.sure).length).toBeGreaterThanOrEqual(12);
  });

  it('reads a city with mistakes (cards swapped)', () => {
    const L = { ...ANSWER, mall: ANSWER.beach, beach: ANSWER.mall, bus: ANSWER.grocery, grocery: ANSWER.bus };
    expectAllRight(read(cityPhoto(L, { cards, seed: 4 })));
  });

  it('copes with a darker photo and warm light', () => {
    expectAllRight(read(cityPhoto(ANSWER, { cards, light: 0.7, tint: [1.08, 1, 0.85], seed: 5 })));
  });

  it('copes with bluish light and with cards that have no white border', () => {
    expectAllRight(read(cityPhoto(ANSWER, { cards, tint: [0.85, 0.95, 1.12], seed: 9 })));
    expectAllRight(read(cityPhoto(ANSWER, { cards, border: 0, tint: [1.1, 1, 0.85], seed: 11 })));
  });

  it('copes with touching, hand-placed cards on a light table', () => {
    expectAllRight(read(cityPhoto(ANSWER, { cards, gap: 1, jitter: 3, table: [225, 222, 214], seed: 6 })));
  });

  it('reads cards that lie upside down', () => {
    expectAllRight(read(cityPhoto(ANSWER, { cards, turn: { mall: 2, beach: 2, police: 2, school: 2 }, seed: 12 })));
  });

  it('reads a pale print (a printer low on ink)', () => {
    expectAllRight(read(cityPhoto(ANSWER, { cards, fade: { synagogue: 0.4, park: 0.5 }, seed: 14 })));
  });

  it('knows the main-road card, and gives no name to a mark on the table', () => {
    // the road card standing upright east of the city, and a dark blotch in an empty square
    const photo = cityPhoto({ ...ANSWER, road: [1, 5] }, {
      cards, sizes: { road: [80, 110] }, marks: [{ x: 125, y: 585, r: 40, colour: [95, 75, 60] }], seed: 13,
    });
    const r = read(photo);
    expectAllRight(r);
    expect(r.rec.length).toBe(15);
    expect(r.rec.filter((c) => Math.abs(c.cx - 125) < 40 && Math.abs(c.cy - 585) < 40)).toEqual([]);
  });

  it('copes with small cards (photo taken from further away)', () => {
    expectAllRight(read(cityPhoto(ANSWER, { cards, w: 70, h: 52, gap: 6, border: 3, x0: 30, y0: 30, seed: 8 })));
  });

  it('an unfinished city: cards spread out with empty squares between them', () => {
    const L = {
      field: [0, 0], school: [0, 1], cityHall: [1, 1],
      beach: [1, 5], bus: [3, 6],
      mall: [4, 0], train: [5, 0], police: [5, 3],
    };
    const r = read(cityPhoto(L, { cards, seed: 15 }));
    expectAllRight(r);
    expect(r.rec.length).toBe(8);
    expect(r.res.placed.layout).toEqual(L);
  });
});
