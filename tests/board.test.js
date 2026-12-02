import { describe, it, expect } from 'vitest';
import { placeCard, clearCell, tileAt, viewBounds, cleanLayout, TILE_INFO, TILE_IDS } from '../src/game/board.js';
import { TILES } from '../src/game/rules.js';

describe('placing cards', () => {
  it('puts a card from the hand on an empty square', () => {
    expect(placeCard({}, 'mall', [0, 0])).toEqual({ mall: [0, 0] });
  });

  it('moves a card that is already on the board (each card once)', () => {
    expect(placeCard({ mall: [0, 0] }, 'mall', [2, 3])).toEqual({ mall: [2, 3] });
  });

  it('swaps two cards that are both on the board', () => {
    expect(placeCard({ mall: [0, 0], bus: [1, 0] }, 'mall', [1, 0])).toEqual({ mall: [1, 0], bus: [0, 0] });
  });

  it('sends the old card back to the hand when a new card covers it', () => {
    expect(placeCard({ bus: [1, 0] }, 'mall', [1, 0])).toEqual({ mall: [1, 0] });
  });

  it('does not change the input layout', () => {
    const L = { mall: [0, 0] };
    placeCard(L, 'bus', [0, 0]);
    expect(L).toEqual({ mall: [0, 0] });
  });

  it('clears a square', () => {
    expect(clearCell({ mall: [0, 0], bus: [1, 0] }, [0, 0])).toEqual({ bus: [1, 0] });
    expect(tileAt({ bus: [1, 0] }, [0, 0])).toBe(null);
  });
});

describe('the visible board', () => {
  it('starts as 5 x 5', () => {
    expect(viewBounds({})).toEqual({ minR: 0, maxR: 4, minC: 0, maxC: 4 });
  });

  it('always leaves a free row and column on every side', () => {
    const L = { mall: [0, 0], sarah: [0, 1], kindergarten: [0, 2], field: [0, 3], school: [0, 4], bus: [4, 2] };
    expect(viewBounds(L)).toEqual({ minR: -1, maxR: 5, minC: -1, maxC: 5 });
  });

  it('grows west and north when cards go past the edge', () => {
    expect(viewBounds({ mall: [-3, -2], bus: [0, 0] })).toEqual({ minR: -4, maxR: 1, minC: -3, maxC: 1 });
  });
});

describe('cards', () => {
  it('every card has a short name and a colour', () => {
    expect([...TILE_IDS].sort()).toEqual(Object.keys(TILES).sort());
    for (const id of TILE_IDS) expect(TILE_INFO[id]).toMatchObject({ short: expect.any(String), kind: expect.any(String) });
  });

  it('cleans a saved layout: unknown cards, bad positions and doubles are dropped', () => {
    const out = cleanLayout({ mall: [0, 0], bus: [0, 0], ghost: [1, 1], park: 'x', beach: [1.5, 2], police: [2, 0] });
    expect(out.police).toEqual([2, 0]);
    expect(Object.keys(out)).toHaveLength(2); // mall or bus keeps [0, 0], not both
    expect(out.ghost ?? out.park ?? out.beach).toBeUndefined();
    expect(cleanLayout(null)).toEqual({});
  });
});
