// Works out which card is which: each card found in the photo gets a small "fingerprint" of its
// picture (colours and where they are), compared with the fingerprints of the 14 card pictures.
// A one-to-one matching then gives every picture to at most one card, so two cards can't both be
// "the mall". Plain JavaScript on ImageData-like { data, width, height }; no model to download.

const COLS = 4, ROWS = 3; // layout grid of mean colours
const HUES = 12, GRAYS = 4;

// Fingerprint of a rectangle of an image. `inset` trims the card's edge (border, shadow).
// A turned card (rect.tilt, with its own width and height cw, ch) is read along its sides.
// turn = quarter turns: the card lies turned by that much (e.g. 2 = upside down), so it is read
// turned back. aspect = the card's width / height as it would stand unturned.
export function fingerprint(img, rect = { x: 0, y: 0, w: img.width, h: img.height }, inset = 0.1, gain = [1, 1, 1], turn = 0) {
  const { data, width: W } = img;
  const tilt = rect.tilt || 0, cos = Math.cos(tilt), sin = Math.sin(tilt);
  const bw = rect.tilt ? rect.cw : rect.w, bh = rect.tilt ? rect.ch : rect.h;
  const ccx = rect.cx ?? rect.x + rect.w / 2, ccy = rect.cy ?? rect.y + rect.h / 2;
  const w = bw * (1 - 2 * inset), h = bh * (1 - 2 * inset);
  // (u, v) in 0..1 across the unturned card -> a point in the photo
  const at = (u, v) => {
    [u, v] = turn === 1 ? [1 - v, u] : turn === 2 ? [1 - u, 1 - v] : turn === 3 ? [v, 1 - u] : [u, v];
    const dx = (u - 0.5) * w, dy = (v - 0.5) * h;
    return [ccx + dx * cos - dy * sin, ccy + dx * sin + dy * cos];
  };
  const cells = new Float64Array(COLS * ROWS * 3), counts = new Float64Array(COLS * ROWS);
  const hist = new Float64Array(HUES + GRAYS);
  const n = 64; // sample an n x n grid of points: same detail whatever the photo's resolution
  const px = new Float32Array(n * n * 3), lums = new Float32Array(n * n);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
    const [fx, fy] = at((i + 0.5) / n, (j + 0.5) / n);
    const x = Math.min(img.width - 1, Math.max(0, Math.round(fx)));
    const y = Math.min(img.height - 1, Math.max(0, Math.round(fy)));
    const p = (y * W + x) * 4;
    px[k * 3] = Math.min(255, data[p] * gain[0]); px[k * 3 + 1] = Math.min(255, data[p + 1] * gain[1]); px[k * 3 + 2] = Math.min(255, data[p + 2] * gain[2]);
    lums[k] = 0.3 * px[k * 3] + 0.59 * px[k * 3 + 1] + 0.11 * px[k * 3 + 2];
  }
  // stretch the contrast (same for all three colours, so hues stay): a printed card is paler than
  // the picture it was printed from, and a photo adds haze
  const sorted = Float32Array.from(lums).sort();
  const lo = sorted[Math.floor(n * n * 0.02)], hi = sorted[Math.floor(n * n * 0.98)];
  const k1 = 230 / Math.max(40, hi - lo), k0 = 15 - lo * k1;
  let lum = 0, samples = 0;
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
    const r = clamp(px[k * 3] * k1 + k0), g = clamp(px[k * 3 + 1] * k1 + k0), b = clamp(px[k * 3 + 2] * k1 + k0);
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
  return { layout, hist, aspect: turn % 2 ? bh / bw : bw / bh };
}

const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

// A card picture's fingerprints: the whole picture, and a few smaller crops of it (a printed card
// shows a slightly different part of the picture than the file it came from).
export function reference(img) {
  const { width: w, height: h } = img;
  const crop = (fx, fy, s) => ({ x: w * fx, y: h * fy, w: w * s, h: h * s });
  return [crop(0, 0, 1), crop(0.1, 0.1, 0.8), crop(0, 0.1, 0.8), crop(0.2, 0.1, 0.8), crop(0.1, 0, 0.8), crop(0.1, 0.2, 0.8)]
    .map((r) => fingerprint(img, r, 0));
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

// A card may lie any way round. Each card is read in all four quarter turns and compared with
// each picture in the turn that fits best, with a small cost when the shape doesn't fit
// (a picture that's wider than tall seen standing upright).
function turnedDifference(fps, refs) {
  let best = Infinity;
  for (const ref of Array.isArray(refs) ? refs : [refs]) for (const f of fps) {
    const shape = ref.aspect ? Math.abs(Math.log(f.aspect / ref.aspect)) : 0;
    best = Math.min(best, difference(f, ref) + 0.12 * Math.max(0, shape - 0.15));
  }
  return best;
}

// A card that matches no picture better than this is something else (a stain, a sheet of paper).
export const NO_MATCH = 0.33;

// refs: { id: fingerprint or reference(picture) }. cards: rectangles from detectCards.
// Returns one entry per card: { ...rect, id, turn, confidence (0..1), sure, best: [{ id, d }] }.
// id is null when the card got no picture: there are more cards than pictures, or it matches
// none of them well.
//
// groups (from detectCards): groups of touching cards, each with several ways to cut it. The cut
// whose pieces look most like real card pictures is used.
export function recognizeCards(img, cards, refs, groups = []) {
  const ids = Object.keys(refs);
  const gain = whiteBalance(img, cards);
  const row = (c) => {
    const fps = [0, 1, 2, 3].map((t) => fingerprint(img, c, 0.1, gain, t));
    return ids.map((id) => turnedDifference(fps, refs[id]));
  };
  if (groups.length) {
    const chosen = groups.map((g) => {
      let best = null;
      for (const cells of g.options) {
        if (!cells.length) continue;
        const rows = cells.map(row);
        const fit = rows.reduce((s, r) => s + Math.min(...r), 0) / cells.length;
        // a cut that leaves part of the group out (or covers it with too few cards) is worse
        const covered = Math.min(1, cells.reduce((s, c) => s + c.w * c.h, 0) / g.area);
        const score = fit + 0.25 * (1 - covered);
        if (!best || score < best.score) best = { score, cells, rows };
      }
      return best;
    });
    const keep = cards.filter((c) => c.group === undefined);
    cards = [...keep];
    for (const [k, b] of chosen.entries()) if (b) cards.push(...b.cells.map((c) => ({ ...c, group: k })));
  }
  const cost = cards.map(row);
  // one "no picture" option per card, so a poor match can be left out instead of forced
  const pick = assign(cost.map((row) => [...row, ...cards.map(() => NO_MATCH)])).map((j) => (j < ids.length ? j : -1));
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
