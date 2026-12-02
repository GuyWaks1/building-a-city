// Board editing: pure functions over a layout { tileId: [row, col] } (row 0 = north, col 0 = west).
// Coordinates may be any integers; the rules only look at positions relative to each other.

import { TILES } from './rules.js';

// short label for a square, and a kind (colour) per card
export const TILE_INFO = {
  mall: { short: 'קניון', kind: 'shop' },
  grocery: { short: 'מכולת', kind: 'shop' },
  sarah: { short: 'שרה', kind: 'home' },
  pistuk: { short: 'פיסטוק', kind: 'home' },
  kindergarten: { short: 'גן ילדים', kind: 'learn' },
  school: { short: 'בית ספר', kind: 'learn' },
  field: { short: 'מגרש', kind: 'green' },
  park: { short: 'פארק', kind: 'green' },
  train: { short: 'רכבת', kind: 'move' },
  bus: { short: 'אוטובוס', kind: 'move' },
  cityHall: { short: 'עירייה', kind: 'public' },
  synagogue: { short: 'בית כנסת', kind: 'public' },
  police: { short: 'משטרה', kind: 'public' },
  beach: { short: 'חוף הים', kind: 'sea' },
};
export const TILE_IDS = Object.keys(TILES);

const same = (a, b) => a[0] === b[0] && a[1] === b[1];

export function tileAt(layout, cell) {
  return Object.keys(layout).find((id) => same(layout[id], cell)) ?? null;
}

// Put card `id` on `cell`. If the cell holds another card: when `id` came from another square
// the two swap, otherwise the other card goes back to the hand. Each card is on the board once.
export function placeCard(layout, id, cell) {
  const next = { ...layout };
  const other = tileAt(layout, cell);
  if (other === id) return layout;
  if (other) {
    if (layout[id]) next[other] = layout[id];
    else delete next[other];
  }
  next[id] = [cell[0], cell[1]];
  return next;
}

export function clearCell(layout, cell) {
  const id = tileAt(layout, cell);
  if (!id) return layout;
  const next = { ...layout };
  delete next[id];
  return next;
}

// grow [lo, hi] to at least `size` squares, east/south first
function pad(lo, hi, size) {
  let east = true;
  while (hi - lo + 1 < size) { if (east) hi++; else lo--; east = !east; }
  return [lo, hi];
}

// The squares to show: the cards plus one free row/column on every side, at least MIN x MIN.
export const MIN_VIEW = 5;
export function viewBounds(layout) {
  const ps = Object.values(layout);
  if (!ps.length) return { minR: 0, maxR: MIN_VIEW - 1, minC: 0, maxC: MIN_VIEW - 1 };
  const rs = ps.map((p) => p[0]), cs = ps.map((p) => p[1]);
  const [minR, maxR] = pad(Math.min(...rs) - 1, Math.max(...rs) + 1, MIN_VIEW);
  const [minC, maxC] = pad(Math.min(...cs) - 1, Math.max(...cs) + 1, MIN_VIEW);
  return { minR, maxR, minC, maxC };
}

// Keeps only known cards on distinct squares (for layouts read back from storage).
export function cleanLayout(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const id of TILE_IDS) {
    const p = raw[id];
    if (Array.isArray(p) && p.length === 2 && p.every(Number.isInteger) && !tileAt(out, p)) out[id] = [p[0], p[1]];
  }
  return out;
}
