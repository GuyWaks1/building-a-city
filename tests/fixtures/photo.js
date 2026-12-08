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

// ---- photos made from the real card pictures (public/cards) ----
import fs from 'node:fs';
import jpeg from 'jpeg-js';

export function loadCard(id) {
  const raw = jpeg.decode(fs.readFileSync(new URL(`../../public/cards/${id}.jpg`, import.meta.url)), { useTArray: true });
  return { data: raw.data, width: raw.width, height: raw.height };
}

// Lays the real pictures out as `layout` on a table: each card is a white card with the picture
// cover-cropped inside (like a printed card). light: brightness factor; tint: [r,g,b] multipliers.
export function cityPhoto(layout, {
  w: W0 = 150, h: H0 = 110, gap = 10, border = 6, x0 = 50, y0 = 50, table = [190, 150, 105],
  light = 1, tint = [1, 1, 1], noise = 6, seed = 2, jitter = 0, cards = {}, turn = {}, marks = [], sizes = {}, fade = {},
} = {}) {
  const ps = Object.values(layout);
  const cols = Math.max(...ps.map((p) => p[1])) + 1, rows = Math.max(...ps.map((p) => p[0])) + 1;
  const width = x0 * 2 + cols * (W0 + gap), height = y0 * 2 + rows * (H0 + gap);
  const rnd = seeded(seed);
  const data = new Uint8ClampedArray(width * height * 4);
  const put = (x, y, r, g, b) => {
    const n = (rnd() - 0.5) * 2 * noise, p = (y * width + x) * 4;
    data[p] = r * light * tint[0] + n; data[p + 1] = g * light * tint[1] + n; data[p + 2] = b * light * tint[2] + n; data[p + 3] = 255;
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) put(x, y, ...table);
  // marks on the table that aren't cards: { x, y, r, colour } blotchy discs
  for (const m of marks) for (let y = m.y - m.r; y <= m.y + m.r; y++) for (let x = m.x - m.r; x <= m.x + m.r; x++) {
    const d = Math.hypot(x - m.x, y - m.y) / m.r;
    if (x >= 0 && y >= 0 && x < width && y < height && d < 0.75 + 0.25 * Math.sin(x * 0.7) * Math.cos(y * 0.5)) put(x, y, ...m.colour);
  }
  const truth = [];
  for (const [id, [r, c]] of Object.entries(layout)) {
    const pic = cards[id] || (cards[id] = loadCard(id));
    // a printed card keeps its picture's shape: the largest card of that shape that fits the
    // W0 x H0 square, in the middle of it. sizes[id] = [w, h] for a card of another size.
    const fit = Math.min((W0 - 2 * border) / pic.width, (H0 - 2 * border) / pic.height);
    const [w, h] = sizes[id] || [Math.round(pic.width * fit) + 2 * border, Math.round(pic.height * fit) + 2 * border];
    const cx = Math.round(x0 + c * (W0 + gap) + (W0 - w) / 2 + (rnd() - 0.5) * 2 * jitter);
    const cy = Math.round(y0 + r * (H0 + gap) + (H0 - h) / 2 + (rnd() - 0.5) * 2 * jitter);
    // a card turned by quarter turns (turn[id]): odd turns stand it the other way round
    const t = turn[id] || 0, cw = t % 2 ? h : w, ch = t % 2 ? w : h;
    const bw = w - 2 * border, bh = h - 2 * border;
    // cover-crop the picture into bw x bh
    const s = Math.max(bw / pic.width, bh / pic.height), ox = (pic.width - bw / s) / 2, oy = (pic.height - bh / s) / 2;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const X = cx + x, Y = cy + y;
      // the point of the unturned card that lands here
      const [ux, uy] = t === 1 ? [y, cw - 1 - x] : t === 2 ? [cw - 1 - x, ch - 1 - y] : t === 3 ? [ch - 1 - y, x] : [x, y];
      if (X < 0 || Y < 0 || X >= width || Y >= height) continue;
      if (ux < border || uy < border || ux >= w - border || uy >= h - border) { put(X, Y, 250, 250, 246); continue; }
      const sx = Math.min(pic.width - 1, Math.floor(ox + (ux - border) / s)), sy = Math.min(pic.height - 1, Math.floor(oy + (uy - border) / s));
      const q = (sy * pic.width + sx) * 4;
      // fade[id]: a pale print (low on ink), 1 = full colour
      const f = fade[id] ?? 1;
      put(X, Y, 255 - (255 - pic.data[q]) * f, 255 - (255 - pic.data[q + 1]) * f, 255 - (255 - pic.data[q + 2]) * f);
    }
    truth.push({ id, cx: cx + cw / 2, cy: cy + ch / 2 });
  }
  return { image: { data, width, height }, truth };
}
