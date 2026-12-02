// Finds the cards in a photo taken from above. Plain JavaScript on RGBA pixels (ImageData-like
// { data, width, height }), so it runs on any phone and can be tested in Node.
//
// 1. The table's colour: a smooth colour plane fitted to the photo's border (copes with shading).
// 2. Foreground = pixels far from the table colour, or on a sharp edge (a card's outline), with
//    thresholds set from how much the table itself varies (wood grain, noise).
// 3. Clean up: fill closed outlines (white sky in a picture stays part of its card), then remove
//    specks and thin lines.
// 4. Connected blobs. A blob that looks like one rectangle is one card; a blob of touching cards
//    is split into a grid of card-sized cells, keeping cells that are mostly covered.
//
// Returns { cards: [{ x, y, w, h, cx, cy }], card: { w, h }, mask, background, threshold }.

export function detectCards(img, { expected = 14 } = {}) {
  const { width: W, height: H, data } = img;
  const N = W * H;

  // the table's colour as a smooth plane over the photo (handles light falling off to one side)
  const plane = tablePlane(data, W, H);
  const background = plane.at(W / 2, H / 2).map(Math.round);
  const dist = new Uint16Array(N);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const p = i * 4, bg = plane.at(x, y);
    const dr = data[p] - bg[0], dg = data[p + 1] - bg[1], db = data[p + 2] - bg[2];
    dist[i] = Math.min(441, Math.round(Math.sqrt(dr * dr + dg * dg + db * db)));
  }
  // anything clearly further from the table than the table's own grain/noise is card;
  // Otsu's split is used when it is lower (very plain tables)
  const threshold = Math.max(18, Math.min(otsu(dist), plane.noise * 1.6 + 10));
  // second clue: sharp edges (a card's outline shows even where its picture is close to the
  // table colour); the threshold comes from how much the table itself has edges (wood grain)
  const grad = gradients(data, W, H);
  const gThreshold = borderPercentile(grad, W, H, 0.97) * 1.4 + 12;

  let mask = new Uint8Array(N);
  for (let i = 0; i < N; i++) mask[i] = dist[i] > threshold || grad[i] > gThreshold ? 1 : 0;

  const r = Math.max(1, Math.round(Math.min(W, H) / 250));
  mask = erode(dilate(mask, W, H, 1), W, H, 1); // close 1px breaks in outlines
  const raw = mask.slice(); // what the photo shows, before filling (an enclosed patch of table stays empty here)
  fillHoles(mask, W, H); // a closed outline becomes a whole card
  mask = dilate(erode(mask, W, H, r), W, H, r); // open: drop specks, grain lines and stray edges

  const blobs = components(mask, W, H).filter((b) => b.area > N * 0.001);
  for (const b of blobs) b.raw = raw;
  if (!blobs.length) return { cards: [], card: null, mask, background, threshold };

  const card = cardSize(blobs, expected);
  const cards = [];
  for (const b of blobs) {
    const nc = Math.max(1, Math.round(b.w / card.w)), nr = Math.max(1, Math.round(b.h / card.h));
    if (nc === 1 && nr === 1) {
      if (b.area > card.w * card.h * 0.35) cards.push(rect(b.x, b.y, b.w, b.h));
      continue;
    }
    const cw = b.w / nc, ch = b.h / nr;
    for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) {
      const x = b.x + i * cw, y = b.y + j * ch;
      if (isCard(b, x, y, cw, ch)) cards.push(rect(x, y, cw, ch));
    }
  }
  cards.sort((a, b) => a.cy - b.cy || a.cx - b.cx);
  return { cards, card, mask, background, threshold };
}

const rect = (x, y, w, h) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), cx: x + w / 2, cy: y + h / 2 });

// Fits colour = a + b*x + c*y per channel to the pixels along the photo's border (the table),
// twice: the second fit drops border pixels far from the first (a card touching the edge).
// noise = 97th percentile of the remaining border pixels' distance from the plane.
function tablePlane(data, W, H) {
  const band = Math.max(2, Math.round(Math.min(W, H) * 0.03));
  const step = Math.max(1, Math.round((W + H) / 900));
  let pts = [];
  for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
    if (x < band || y < band || x >= W - band || y >= H - band) {
      const p = (y * W + x) * 4;
      pts.push([x / W - 0.5, y / H - 0.5, data[p], data[p + 1], data[p + 2]]);
    }
  }
  const fit = (P) => [2, 3, 4].map((k) => lsq(P, k));
  const resid = (coef, q) => Math.hypot(...coef.map((c, j) => q[2 + j] - (c[0] + c[1] * q[0] + c[2] * q[1])));
  let coef = fit(pts);
  const r1 = pts.map((q) => resid(coef, q)).sort((a, b) => a - b);
  const cut = Math.max(20, r1[Math.floor(r1.length * 0.75)] * 2.5);
  pts = pts.filter((q) => resid(coef, q) <= cut);
  coef = fit(pts);
  const r2 = pts.map((q) => resid(coef, q)).sort((a, b) => a - b);
  const noise = r2[Math.floor(r2.length * 0.97)] || 0;
  return { noise, at: (x, y) => coef.map((c) => c[0] + c[1] * (x / W - 0.5) + c[2] * (y / H - 0.5)) };
}

// brightness edge strength |dx| + |dy| (central differences)
function gradients(data, W, H) {
  const gray = new Float32Array(W * H);
  for (let i = 0, p = 0; i < W * H; i++, p += 4) gray[i] = 0.3 * data[p] + 0.59 * data[p + 1] + 0.11 * data[p + 2];
  const g = new Uint16Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    g[i] = Math.round(Math.abs(gray[i + 1] - gray[i - 1]) + Math.abs(gray[i + W] - gray[i - W]));
  }
  return g;
}

function borderPercentile(values, W, H, q) {
  const band = Math.max(2, Math.round(Math.min(W, H) * 0.03));
  const v = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (x < band || y < band || x >= W - band || y >= H - band) v.push(values[y * W + x]);
  }
  v.sort((a, b) => a - b);
  return v[Math.floor(v.length * q)] || 0;
}

// least squares v = a + b*x + c*y (3x3 normal equations)
function lsq(P, k) {
  let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sv = 0, sxv = 0, syv = 0;
  for (const q of P) {
    const x = q[0], y = q[1], v = q[k];
    n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sv += v; sxv += x * v; syv += y * v;
  }
  const M = [[n, sx, sy], [sx, sxx, sxy], [sy, sxy, syy]], b = [sv, sxv, syv];
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(M);
  if (Math.abs(D) < 1e-9) return [sv / (n || 1), 0, 0];
  return [0, 1, 2].map((j) => det(M.map((row, i) => row.map((v, c) => (c === j ? b[i] : v)))) / D);
}

// Otsu's threshold over values 0..441 (largest RGB distance)
function otsu(values) {
  const hist = new Float64Array(442);
  for (let i = 0; i < values.length; i++) hist[values[i]]++;
  const total = values.length;
  let sum = 0;
  for (let t = 0; t < hist.length; t++) sum += t * hist[t];
  let sumB = 0, wB = 0, best = 0, bestT = 0;
  for (let t = 0; t < hist.length; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; bestT = t; }
  }
  return bestT;
}

// square min/max filters, done as two 1-D passes
function morph(src, W, H, r, isMax) {
  const tmp = new Uint8Array(src.length), out = new Uint8Array(src.length);
  const pass = (from, to, len, count, idx) => {
    for (let k = 0; k < count; k++) {
      for (let i = 0; i < len; i++) {
        let v = isMax ? 0 : 1;
        for (let d = -r; d <= r; d++) {
          const j = i + d;
          const s = j < 0 || j >= len ? (isMax ? 0 : 1) : from[idx(k, j)];
          if (isMax ? s : !s) { v = isMax ? 1 : 0; break; }
        }
        to[idx(k, i)] = v;
      }
    }
  };
  pass(src, tmp, W, H, (y, x) => y * W + x);
  pass(tmp, out, H, W, (x, y) => y * W + x);
  return out;
}
const erode = (m, W, H, r) => morph(m, W, H, r, false);
const dilate = (m, W, H, r) => morph(m, W, H, r, true);

// background pixels not reachable from the photo's edge are holes inside a card
function fillHoles(mask, W, H) {
  const seen = new Uint8Array(mask.length), stack = [];
  const push = (i) => { if (!mask[i] && !seen[i]) { seen[i] = 1; stack.push(i); } };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
  while (stack.length) {
    const i = stack.pop(), x = i % W;
    if (x > 0) push(i - 1);
    if (x < W - 1) push(i + 1);
    if (i >= W) push(i - W);
    if (i < (H - 1) * W) push(i + W);
  }
  for (let i = 0; i < mask.length; i++) if (!mask[i] && !seen[i]) mask[i] = 1;
}

function components(mask, W, H) {
  const labels = new Int32Array(mask.length), blobs = [], stack = [];
  let next = 0;
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || labels[s]) continue;
    const label = ++next;
    let minX = W, minY = H, maxX = 0, maxY = 0, area = 0;
    labels[s] = label; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % W, y = (i - x) / W;
      area++;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
        if (j >= 0 && mask[j] && !labels[j]) { labels[j] = label; stack.push(j); }
      }
    }
    blobs.push({ label, labels, W, area, x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 });
  }
  return blobs;
}

// cells of a blob's bounding box (split c x r) that the blob mostly covers
// amb: how far the cells are from clearly full or clearly empty (0 = all clear-cut)
function cellsCovered(b, c, r) {
  const cw = b.w / c, ch = b.h / r;
  let n = 0, amb = 0;
  for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) {
    const x = b.x + i * cw, y = b.y + j * ch;
    const cov = coverage(b.labels, b.label, b.W, x, y, cw, ch);
    if (isCard(b, x, y, cw, ch, cov)) n++;
    // judged on the unfilled photo: filling can make a whole group of cards one solid block
    const seen = b.raw ? coverage(b.raw, 1, b.W, x, y, cw, ch) : cov;
    amb += Math.min(seen, 1 - seen) * 2;
  }
  return { n, amb, cells: c * r };
}

// a cell holds a card if the blob mostly covers it AND the photo really shows something there
// (not a patch of table that cards happen to surround on all sides)
function isCard(b, x, y, w, h, cov = coverage(b.labels, b.label, b.W, x, y, w, h)) {
  return cov > 0.5 && (!b.raw || coverage(b.raw, 1, b.W, x, y, w, h) > 0.3);
}

function coverage(labels, label, W, x, y, w, h) {
  const x0 = Math.round(x), y0 = Math.round(y), x1 = Math.round(x + w), y1 = Math.round(y + h);
  const step = Math.max(1, Math.floor(Math.min(w, h) / 24)); // a sample is enough
  let hit = 0, all = 0;
  for (let yy = y0; yy < y1; yy += step) for (let xx = x0; xx < x1; xx += step) { all++; if (labels[yy * W + xx] === label) hit++; }
  return all ? hit / all : 0;
}

// Card size: from blobs that look like a single rectangle, if any; otherwise the grid split of
// the blobs that gives about `expected` cards with a sensible card shape.
function cardSize(blobs, expected) {
  const singles = blobs.filter((b) => b.area / (b.w * b.h) > 0.85);
  if (singles.length) {
    const areas = singles.map((b) => b.area).sort((a, b) => a - b);
    const medA = areas[areas.length >> 1];
    const like = singles.filter((b) => b.area > medA * 0.6 && b.area < medA * 1.5);
    const med = (k) => like.map((b) => b[k]).sort((a, b) => a - b)[like.length >> 1];
    // only trust the singles if there are a few of them (one big rectangle may be many cards)
    if (like.length >= 3) return { w: med('w'), h: med('h') };
  }
  const big = blobs.reduce((a, b) => (b.area > a.area ? b : a));
  let best = null;
  for (let nc = 1; nc <= 10; nc++) for (let nr = 1; nr <= 10; nr++) {
    const w = big.w / nc, h = big.h / nr;
    let count = 0, amb = 0, cells = 0;
    for (const b of blobs) {
      const c = Math.max(1, Math.round(b.w / w)), r = Math.max(1, Math.round(b.h / h));
      const s = cellsCovered(b, c, r);
      count += s.n; amb += s.amb; cells += s.cells;
    }
    // a split along the real card edges leaves every cell either full or empty; a wrong split
    // cuts through cards and leaves half-covered cells
    const shape = Math.abs(Math.log(w / h));
    const score = Math.abs(count - expected) + 6 * (amb / Math.max(1, cells)) + 3 * Math.max(0, shape - Math.log(1.8));
    if (!best || score < best.score - 1e-9) best = { score, w, h };
  }
  return { w: best.w, h: best.h };
}
