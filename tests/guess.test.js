// Hard cards: washed out by glare, turned a little, partly covered, very pale; and things on the
// floor that are not cards. Made-up photos from the real card pictures (tests/fixtures/photo.js).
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

// reads a made-up photo; wrong = cards not read as themselves, guessed = ids that were guesses
function read(layout, opts) {
  const photo = cityPhoto(layout, { cards, ...opts });
  const res = readPhoto(photo.image, templates);
  const wrong = [];
  for (const t of photo.truth) {
    const near = res.recognized.find((c) => Math.abs(c.cx - t.cx) < 25 && Math.abs(c.cy - t.cy) < 25);
    if (near?.id !== t.id) wrong.push(`${t.id} -> ${near?.id ?? 'nothing'}`);
  }
  const ids = res.recognized.map((c) => c.id);
  return { res, wrong, ids, guessed: res.recognized.filter((c) => c.guess) };
}

describe('hard cards', () => {
  it('reads a card washed out by glare', () => {
    const r = read(ANSWER, { glare: { beach: [0.5, 0.5, 0.55, 0.95] }, seed: 21 });
    expect(r.wrong).toEqual([]);
  });

  it('reads a card turned about 15 degrees', () => {
    const r = read(ANSWER, { tilt: { grocery: 0.26 }, gap: 30, seed: 22 });
    expect(r.wrong).toEqual([]);
  });

  it('a card half under another one: guessed right, and marked as a guess', () => {
    const r = read(ANSWER, { cover: { police: 0.45 }, seed: 23 });
    expect(r.wrong).toEqual([]);
    for (const g of r.guessed) expect(g.sure).toBe(false);
  });

  it('reads a very pale print', () => {
    expect(read(ANSWER, { fade: { synagogue: 0.15 }, seed: 24 }).wrong).toEqual([]);
  });

  it('two hard cards at once go to the right places, and no card is used twice', () => {
    const r = read(ANSWER, { fade: { park: 0.12 }, cover: { police: 0.45 }, seed: 25 });
    expect(r.wrong).toEqual([]);
    expect(new Set(r.ids).size).toBe(r.ids.length);
  });

  it('a sheet of paper, a see-through bag and empty floor never get a card', () => {
    // an unfinished city: 6 cards are missing, so the guess has cards to hand out
    const L = { field: [0, 0], school: [0, 1], cityHall: [1, 1], beach: [1, 5], bus: [3, 6], mall: [4, 0], train: [5, 0], police: [5, 3] };
    const r = read(L, {
      seed: 26,
      sheets: [
        { x: 700, y: 560, w: 300, h: 400, colour: [248, 248, 244] }, // the rules sheet
        { x: 330, y: 330, w: 150, h: 110, colour: [240, 240, 240], alpha: 0.15 }, // a plastic bag
      ],
    });
    expect(r.wrong).toEqual([]);
    expect(r.res.recognized.length).toBe(8);
    expect(r.guessed).toEqual([]);
  });

  it('a missing card is never guessed on the rules sheet next to the city', () => {
    // the beach card is missing; the rules sheet (black lines of text on white) lies right next
    // to the city, where the beach would go
    const L = { ...ANSWER };
    delete L.beach;
    const sheet = { x: 1075, y: 60, w: 230, h: 420, colour: [246, 246, 242], text: true };
    const r = read(L, { x0: 260, seed: 31, sheets: [sheet] });
    expect(r.wrong).toEqual([]);
    expect(r.res.recognized.filter((c) => c.cx > sheet.x && c.cy > sheet.y && c.cy < sheet.y + sheet.h)).toEqual([]);
  });
});
