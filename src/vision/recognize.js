// Works out which card is which: each card found in the photo gets a small "fingerprint" of its
// picture (colours and where they are), compared with the fingerprints of the 14 card pictures.
// A one-to-one matching then gives every picture to at most one card, so two cards can't both be
// "the mall". Plain JavaScript on ImageData-like { data, width, height }; no model to download.

const COLS = 4, ROWS = 3; // layout grid of mean colours
const HUES = 12, GRAYS = 4;

// Fingerprint of a rectangle of an image. `inset` trims the card's edge (border, shadow).
export function fingerprint(img, rect = { x: 0, y: 0, w: img.width, h: img.height }, inset = 0.1, gain = [1, 1, 1]) {
  const { data, width: W } = img;
  const x0 = rect.x + rect.w * inset, y0 = rect.y + rect.h * inset;
  const w = rect.w * (1 - 2 * inset), h = rect.h * (1 - 2 * inset);
  const cells = new Float64Array(COLS * ROWS * 3), counts = new Float64Array(COLS * ROWS);
  const hist = new Float64Array(HUES + GRAYS);
  const n = 64; // sample an n x n grid of points: same detail whatever the photo's resolution
  let lum = 0, samples = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = Math.min(img.width - 1, Math.max(0, Math.round(x0 + ((i + 0.5) / n) * w)));
    const y = Math.min(img.height - 1, Math.max(0, Math.round(y0 + ((j + 0.5) / n) * h)));
    const p = (y * W + x) * 4;
    const r = Math.min(255, data[p] * gain[0]), g = Math.min(255, data[p + 1] * gain[1]), b = Math.min(255, data[p + 2] * gain[2]);
    const c = Math.min(ROWS - 1, (j * ROWS / n) | 0) * COLS + Math.min(COLS - 1, (i * COLS / n) | 0);
    cells[c * 3] += r; cells[c * 3 + 1] += g; cells[c * 3 + 2] += b; counts[c]++;
    lum += 0.3 * r + 0.59 * g + 0.11 * b; samples++;
    const [hue, sat, val] = hsv(r, g, b);
    if (sat > 0.22 && val > 0.15) {
      // soft hue binning: split the weight between the two nearest bins
      const fb = hue * HUES - 0.5, b0 = Math.floor(fb), t = fb - b0;
      hist[(b0 + HUES) % HUES] += (1 - t) * sat;
      hist[(b0 + 1) % HUES] += t * sat;
    } else {
      hist[HUES + Math.min(GRAYS - 1, (val * GRAYS) | 0)] += 1;
    }
  }
  // brightness-normalised layout, so a darker photo still matches
  const scale = 128 / Math.max(1, lum / samples);
  const layout = new Float64Array(COLS * ROWS * 3);
  for (let c = 0; c < COLS * ROWS; c++) for (let k = 0; k < 3; k++) layout[c * 3 + k] = (cells[c * 3 + k] / counts[c]) * scale;
  const total = hist.reduce((a, b) => a + b, 0) || 1;
  for (let k = 0; k < hist.length; k++) hist[k] /= total;
  return { layout, hist };
}

function hsv(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, max ? d / max : 0, max / 255];
}

// 0 = identical; about 1 = unrelated pictures
export function difference(a, b) {
  let lay = 0;
  for (let k = 0; k < a.layout.length; k++) lay += Math.abs(a.layout[k] - b.layout[k]);
  lay /= a.layout.length * 128;
  let his = 0;
  for (let k = 0; k < a.hist.length; k++) his += Math.abs(a.hist[k] - b.hist[k]);
  his /= 2;
  return 0.55 * lay + 0.45 * his;
}

// refs: { id: fingerprint }. cards: rectangles from detectCards.
// Returns one entry per card: { ...rect, id, confidence (0..1), sure, best: [{ id, d }] }.
// id is null when there are more cards than pictures and this card got none.
export function recognizeCards(img, cards, refs) {
  const ids = Object.keys(refs);
  const gain = whiteBalance(img, cards);
  const fps = cards.map((c) => fingerprint(img, c, 0.1, gain));
  const cost = fps.map((f) => ids.map((id) => difference(f, refs[id])));
  const pick = assign(cost);
  return cards.map((c, i) => {
    const best = ids.map((id, j) => ({ id, d: cost[i][j] })).sort((a, b) => a.d - b.d);
    const j = pick[i];
    if (j < 0) return { ...c, id: null, confidence: 0, sure: false, best: best.slice(0, 3) };
    const mine = cost[i][j];
    const other = best.find((b) => b.id !== ids[j]).d;
    // how clearly this picture beats the next best one for this card
    const confidence = Math.max(0, Math.min(1, (other - mine) / Math.max(other, 1e-6) * 2.5));
    return { ...c, id: ids[j], confidence, sure: confidence >= 0.35 && best[0].id === ids[j], best: best.slice(0, 3) };
  });
}

// Colour correction for the whole photo: the brightest parts of the cards (white borders, white
// walls, sky) should be white. Gains per channel scale each channel's 98th percentile to 245.
export function whiteBalance(img, cards) {
  if (!cards.length) return [1, 1, 1];
  const ch = [[], [], []];
  const { data, width: W } = img;
  for (const c of cards) {
    const step = Math.max(1, Math.round(Math.min(c.w, c.h) / 30));
    for (let y = c.y; y < c.y + c.h; y += step) for (let x = c.x; x < c.x + c.w; x += step) {
      const p = (y * W + x) * 4;
      ch[0].push(data[p]); ch[1].push(data[p + 1]); ch[2].push(data[p + 2]);
    }
  }
  return ch.map((v) => {
    v.sort((a, b) => a - b);
    const hi = v[Math.floor(v.length * 0.98)] || 245;
    return Math.max(0.6, Math.min(1.8, 245 / Math.max(1, hi)));
  });
}

// Minimum-cost one-to-one assignment (Hungarian algorithm) for an n x m cost matrix.
// Returns, for each row, its column, or -1 if the row got none (when n > m).
export function assign(cost) {
  const n = cost.length, m = n ? cost[0].length : 0, size = Math.max(n, m);
  if (!n) return [];
  const BIG = 1e6;
  const a = (i, j) => (i < n && j < m ? cost[i][j] : BIG);
  const u = new Float64Array(size + 1), v = new Float64Array(size + 1);
  const p = new Int32Array(size + 1), way = new Int32Array(size + 1);
  for (let i = 1; i <= size; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(size + 1).fill(Infinity), used = new Uint8Array(size + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= size; j++) {
        if (used[j]) continue;
        const cur = a(i0 - 1, j - 1) - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= size; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const out = new Array(n).fill(-1);
  for (let j = 1; j <= size; j++) if (p[j] && p[j] <= n && j <= m && a(p[j] - 1, j - 1) < BIG) out[p[j] - 1] = j - 1;
  return out;
}
