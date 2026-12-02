import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { CARD_IMAGES, ROAD_IMAGE } from '../src/game/cards.js';
import { TILE_IDS } from '../src/game/board.js';

const file = (url) => new URL('../public/' + url.replace(/^.*?cards\//, 'cards/'), import.meta.url);

describe('card pictures', () => {
  it('every card has its picture in public/cards', () => {
    expect(Object.keys(CARD_IMAGES).sort()).toEqual([...TILE_IDS].sort());
    for (const url of [...Object.values(CARD_IMAGES), ROAD_IMAGE]) expect(fs.existsSync(file(url)), url).toBe(true);
  });

  it('the pictures are all different files', () => {
    const sizes = Object.values(CARD_IMAGES).map((u) => fs.readFileSync(file(u)).toString('base64'));
    expect(new Set(sizes).size).toBe(TILE_IDS.length);
  });
});
