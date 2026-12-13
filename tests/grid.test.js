import { describe, it, expect, beforeAll } from 'vitest';
import { placeOnGrid } from '../src/vision/grid.js';
import { cardTemplates } from '../src/vision/find.js';
import { readPhoto } from '../src/vision/read.js';
import { ANSWER } from '../src/game/answer.js';
import { TILE_IDS } from '../src/game/board.js';
import { seeded, cityPhoto, loadCard } from './fixtures/photo.js';

// made-up card centres for a layout: pitch, hand-placement jitter, phone tilt (degrees)
function centres(layout, { w = 100, h = 75, gap = 10, jitter = 0, tilt = 0, seed = 1, x0 = 200, y0 = 150 } = {}) {
  const rnd = seeded(seed), a = (tilt * Math.PI) / 180;
  return Object.entries(layout).map(([id, [r, c]]) => {
    const x = c * (w + gap) + (rnd() - 0.5) * 2 * jitter, y = r * (h + gap) + (rnd() - 0.5) * 2 * jitter;
    return { id, sure: true, w, h, cx: x0 + x * Math.cos(a) - y * Math.sin(a), cy: y0 + x * Math.sin(a) + y * Math.cos(a) };
  });
}

describe('placing cards on the board', () => {
  it('neat photo: exactly the layout', () => {
    expect(placeOnGrid(centres(ANSWER)).layout).toEqual(ANSWER);
  });

  it('cards placed by hand (shifted up to a fifth of a card)', () => {
    for (const seed of [1, 2, 3, 4, 5]) expect(placeOnGrid(centres(ANSWER, { jitter: 18, seed })).layout).toEqual(ANSWER);
  });

  it('phone held a little turned (up to 8 degrees either way)', () => {
    for (const tilt of [-8, -4, 3, 8]) expect(placeOnGrid(centres(ANSWER, { tilt, jitter: 6 })).layout).toEqual(ANSWER);
  });

  it('cards touching (no gap) and far apart (big gaps)', () => {
    expect(placeOnGrid(centres(ANSWER, { gap: 0 })).layout).toEqual(ANSWER);
    expect(placeOnGrid(centres(ANSWER, { gap: 45 })).layout).toEqual(ANSWER);
  });

  it('keeps empty squares: a missing card leaves a gap', () => {
    const { pistuk, park, ...rest } = ANSWER; // column 2 now has a hole at rows 1-2
    expect(placeOnGrid(centres(rest)).layout).toEqual(rest);
  });

  it('a different city shape (not the answer)', () => {
    const L = { mall: [0, 0], sarah: [0, 1], bus: [0, 3], police: [1, 3], beach: [2, 0], park: [2, 1], field: [2, 2], train: [2, 3], school: [3, 3] };
    expect(placeOnGrid(centres(L, { jitter: 8, tilt: 3 })).layout).toEqual(L);
  });

  it('a long straight row of small cards stays one row, in order', () => {
    // as read from a real photo taken from far away: 10 cards in one row, unevenly spaced, and a
    // second row offset to the west (two of the row used to round to one square, and one jumped up)
    const at = { bus: [121, 365], grocery: [177, 365], beach: [223, 366], cityHall: [269, 356], school: [320, 351],
      field: [364, 356], sarah: [404, 355], kindergarten: [458, 357], pistuk: [503, 357], park: [549, 363],
      mall: [103, 439], police: [152, 443], synagogue: [191, 436], train: [240, 436] };
    const cs = Object.entries(at).map(([id, [cx, cy]]) => ({ id, cx, cy, w: 42, h: 29, sure: true }));
    const { layout, moved } = placeOnGrid(cs);
    expect(moved).toEqual([]);
    const top = ['bus', 'grocery', 'beach', 'cityHall', 'school', 'field', 'sarah', 'kindergarten', 'pistuk', 'park'];
    expect(new Set(top.map((id) => layout[id][0])).size).toBe(1);
    top.slice(1).forEach((id, k) => expect(layout[id][1]).toBe(layout[top[k]][1] + 1));
  });

  it('two cards on one square: one moves next door and both are marked to check', () => {
    const cs = centres({ mall: [0, 0], sarah: [0, 1], kindergarten: [0, 2] });
    cs.push({ ...cs[1], id: 'bus', cx: cs[1].cx + 8, cy: cs[1].cy + 4 });
    const { layout, unsure, moved } = placeOnGrid(cs);
    expect(new Set(Object.values(layout).map(String)).size).toBe(4);
    expect(moved).toHaveLength(1);
    expect(unsure).toContain(moved[0]);
  });

  it('cards it is not sure about are listed', () => {
    const cs = centres(ANSWER);
    cs.find((c) => c.id === 'beach').sure = false;
    expect(placeOnGrid(cs).unsure).toEqual(['beach']);
  });

  it('the main-road card is not a square of the city', () => {
    const cs = centres(ANSWER);
    cs.push({ id: 'road', sure: true, w: 75, h: 100, cx: -60, cy: 200 });
    const { layout } = placeOnGrid(cs);
    expect(layout.road).toBeUndefined();
    expect(layout).toEqual(ANSWER);
  });

  it('cards with no picture matched are left off the board', () => {
    const cs = centres(ANSWER);
    cs.push({ id: null, sure: false, w: 100, h: 75, cx: 900, cy: 900 });
    expect(Object.keys(placeOnGrid(cs).layout)).toHaveLength(14);
  });
});

describe('photo to board, end to end', () => {
  let cards, templates;
  beforeAll(() => {
    cards = Object.fromEntries([...TILE_IDS, 'road'].map((id) => [id, loadCard(id)]));
    templates = cardTemplates(cards);
  });
  const read = (photo) => readPhoto(photo.image, templates).placed;

  it('a photo of the answer becomes the answer on the board', () => {
    const res = read(cityPhoto(ANSWER, { cards, jitter: 3, seed: 12 }));
    expect(res.layout).toEqual(ANSWER);
    expect(res.unsure).toEqual([]);
  });

  it('a photo of a city with mistakes becomes that city', () => {
    const L = { ...ANSWER, mall: ANSWER.beach, beach: ANSWER.mall, police: [3, 1] };
    expect(read(cityPhoto(L, { cards, gap: 2, seed: 13 })).layout).toEqual(L);
  });
});
