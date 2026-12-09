// Two photos of one city with glare on different cards: joined, they give the whole city.
import { describe, it, expect, beforeAll } from 'vitest';
import { cardTemplates } from '../src/vision/find.js';
import { readPhoto } from '../src/vision/read.js';
import { mergeReadings } from '../src/vision/merge.js';
import { ANSWER } from '../src/game/answer.js';
import { TILE_IDS } from '../src/game/board.js';
import { cityPhoto, loadCard } from './fixtures/photo.js';

let cards, templates;
beforeAll(() => {
  cards = Object.fromEntries([...TILE_IDS, 'road'].map((id) => [id, loadCard(id)]));
  templates = cardTemplates(cards);
});

const shine = (ids) => Object.fromEntries(ids.map((id, i) => [id, [0.35 + 0.3 * (i % 2), 0.5, 1.8, 1]]));
const read = (layout, opts) => readPhoto(cityPhoto(layout, { cards, ...opts }).image, templates);
// cards on the wrong square, against the answer
const wrongIn = (layout) => TILE_IDS.filter((id) => String(layout[id]) !== String(ANSWER[id]));

describe('joining two photos', () => {
  it('glare on different cards in each photo: the joined board is the whole city', () => {
    const a = read(ANSWER, { glare: shine(['police', 'synagogue', 'grocery', 'bus']), seed: 51 });
    const b = read(ANSWER, { glare: shine(['school', 'kindergarten', 'beach', 'park']), seed: 52, x0: 90, light: 0.9 });
    const m = mergeReadings(a, b);
    expect(m).not.toBeNull();
    // each photo alone gets a card wrong; together they get the whole city
    expect(wrongIn(a.placed.layout).length + wrongIn(b.placed.layout).length).toBeGreaterThan(0);
    expect(wrongIn(m.layout)).toEqual([]);
  });

  it('the second photo misses the west column: the boards still line up', () => {
    const a = read(ANSWER, { glare: shine(['pistuk', 'park', 'grocery', 'bus']), seed: 56 });
    const east = Object.fromEntries(Object.entries(ANSWER).filter(([, [, c]]) => c > 0).map(([id, [r, c]]) => [id, [r, c - 1]]));
    expect(wrongIn(a.placed.layout).length).toBeGreaterThan(0);
    const b = read(east, { seed: 53 });
    const m = mergeReadings(a, b);
    expect(m).not.toBeNull();
    expect(wrongIn(m.layout)).toEqual([]);
  });

  it('where the photos are each sure of a different card, it is marked for checking', () => {
    const at = (id, pos, sure, score = 0.8) => ({ id, pos, sure, score });
    const res = (cs) => ({
      recognized: cs.map((c) => ({ id: c.id, sure: c.sure, score: c.score })),
      placed: { layout: Object.fromEntries(cs.map((c) => [c.id, c.pos])), unsure: cs.filter((c) => !c.sure).map((c) => c.id) },
    });
    const base = [at('mall', [0, 0], true), at('sarah', [0, 1], true), at('train', [1, 0], true)];
    const m = mergeReadings(res([...base, at('park', [1, 1], true, 0.7)]), res([...base, at('beach', [1, 1], true, 0.75)]));
    expect(m.layout.beach).toEqual([1, 1]);
    expect(m.unsure).toContain('beach');
    expect(m.unsure).not.toContain('mall');
  });

  it('a photo of another city is not joined', () => {
    const ids = Object.keys(ANSWER), other = Object.fromEntries(ids.map((id, i) => [id, ANSWER[ids[(i + 5) % ids.length]]]));
    expect(mergeReadings(read(ANSWER, { seed: 54 }), read(other, { seed: 55 }))).toBeNull();
  });
});
