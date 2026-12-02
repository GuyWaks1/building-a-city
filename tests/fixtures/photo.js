// Made-up "photos" for detector tests: a table colour with a little noise, and cards made of
// coloured blocks (like a picture). Returns an ImageData-like { data, width, height }.
export function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

// shade: how much darker the table gets from left to right (0..1), like light from a window
export function makePhoto({ width, height, cards, table = [214, 208, 196], noise = 6, seed = 1, holeIn = [], shade = 0 }) {
  const rnd = seeded(seed);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const n = (rnd() - 0.5) * 2 * noise, f = 1 - shade * ((i % width) / width);
    data.set([table[0] * f + n, table[1] * f + n, table[2] * f + n, 255], i * 4);
  }
  cards.forEach((c, k) => {
    const r2 = seeded(seed * 97 + k + 1);
    const block = Math.max(4, Math.round(c.w / 6));
    const colours = [];
    for (let i = 0; i < 64; i++) colours.push([40 + r2() * 160, 40 + r2() * 160, 40 + r2() * 200]);
    for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      let col = colours[(((y - c.y) / block) | 0) * 8 + (((x - c.x) / block) | 0) & 63];
      // a patch the same colour as the table (white sky, a wall...) in the middle of some cards
      if (holeIn.includes(k) && Math.abs(x - (c.x + c.w / 2)) < c.w / 5 && Math.abs(y - (c.y + c.h / 2)) < c.h / 5) col = table;
      data.set([col[0], col[1], col[2], 255], (y * width + x) * 4);
    }
  });
  return { data, width, height };
}

// cards laid out on a grid: layout { id: [row, col] } -> card rectangles
export function gridCards(layout, { x0 = 40, y0 = 40, w = 80, h = 60, gap = 8, jitter = 0, seed = 3 } = {}) {
  const rnd = seeded(seed);
  return Object.entries(layout).map(([id, [r, c]]) => ({
    id,
    x: Math.round(x0 + c * (w + gap) + (rnd() - 0.5) * 2 * jitter),
    y: Math.round(y0 + r * (h + gap) + (rnd() - 0.5) * 2 * jitter),
    w, h,
  }));
}
