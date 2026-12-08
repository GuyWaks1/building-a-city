// Finds what looks like card rather than floor in a photo taken from above, and the usual card
// size. The cards themselves are found by find.js (searching for each picture); this gives it the
// size to search at and the mask that tells floor from card. Plain JavaScript on RGBA pixels
// (ImageData-like { data, width, height }), so it runs on any phone and can be tested in Node.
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

  // Two clues that don't depend on the light: texture (a picture is full of edges, a table's
  // grain is faint) and colour strength. Both are averaged over a small window, then compared
  // with the same measure along the photo's border, which is mostly table.
  const lum = new Float32Array(N), sat = new Float32Array(N);
  for (let i = 0, p = 0; i < N; i++, p += 4) {
    const R = data[p], G = data[p + 1], B = data[p + 2];
    lum[i] = 0.3 * R + 0.59 * G + 0.11 * B;
    sat[i] = Math.max(R, G, B) - Math.min(R, G, B);
  }
  const k = Math.max(1, Math.round(Math.min(W, H) / 300)); // about 1-2 px on a phone-sized photo
  const m1 = box(lum, W, H, k), m2 = box(lum.map((v) => v * v), W, H, k);
  const sd = m1.map((v, i) => Math.sqrt(Math.max(0, m2[i] - v * v)));
  const kr = Math.max(2, Math.round(Math.min(W, H) / 120));
  const tex = box(sd, W, H, kr), col = box(sat, W, H, kr);
  const tRef = borderStats(tex, W, H), cRef = borderStats(col, W, H);
  const tThreshold = tRef.med * 2.2 + (tRef.p90 - tRef.med) * 1.5 + 4;
  const cThreshold = cRef.med * 1.6 + (cRef.p90 - cRef.med) * 2 + 18;
  const threshold = { texture: tThreshold, colour: cThreshold };
  const background = [0, 1, 2].map((c) => Math.round(borderMedian(data, W, H, c)));

  // two levels: clearly-card pixels, and weaker ones kept only where they join a clear one
  const LOW = 0.5;
  let mask = new Uint8Array(N);
  const weak = new Uint8Array(N), stack = [];
  for (let i = 0; i < N; i++) {
    if (tex[i] > tThreshold || col[i] > cThreshold) { mask[i] = 1; stack.push(i); }
    else if (tex[i] > tThreshold * LOW || col[i] > cThreshold * LOW) weak[i] = 1;
  }
  while (stack.length) {
    const i = stack.pop(), x = i % W;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
      if (j >= 0 && j < N && weak[j] && !mask[j]) { mask[j] = 1; stack.push(j); }
    }
  }

  // The averaging above smears each card a few pixels outwards, which can bridge a narrow gap
  // between two cards. Pixels that look exactly like the table nearby (same colour, smooth) are
  // table again, so those gaps open up.
  const floor = localFloor(data, W, H, dilate(mask, W, H, kr));
  const fd = new Float32Array(N);
  for (let i = 0, p = 0; i < N; i++, p += 4) {
    fd[i] = Math.hypot(data[p] - floor[i * 3], data[p + 1] - floor[i * 3 + 1], data[p + 2] - floor[i * 3 + 2]);
  }
  const fRef = borderStats(fd, W, H), sRef = borderStats(sd, W, H);
  const fThreshold = fRef.p90 * 1.5 + 6, sThreshold = sRef.p90 * 1.2 + 3;
  for (let i = 0; i < N; i++) if (mask[i] && fd[i] < fThreshold && sd[i] < sThreshold) mask[i] = 0;
  // Glare on a glossy card washes it out to plain white: no texture or colour left, but clearly
  // brighter than the floor around it. Kept apart from the mask (a big white patch would spoil the
  // card size and the cutting into cards); the card reader uses it to tell glare from floor.
  const bright = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const fl = 0.3 * floor[i * 3] + 0.59 * floor[i * 3 + 1] + 0.11 * floor[i * 3 + 2];
    if (lum[i] > fl + 28 && lum[i] > 200 && fd[i] > fThreshold) bright[i] = 1;
  }

  const r = Math.max(1, Math.round(Math.min(W, H) / 200));
  mask = erode(dilate(mask, W, H, 1), W, H, 1); // close 1px breaks in outlines
  const raw = mask.slice(); // what the photo shows, before filling (an enclosed patch of table stays empty here)
  fillHoles(mask, W, H); // a closed outline becomes a whole card
  mask = dilate(erode(mask, W, H, r), W, H, r); // open: drop specks, grain lines and stray edges

  const blobs = components(mask, W, H).filter((b) => b.area > N * 0.001);
  for (const b of blobs) b.raw = raw;
  if (!blobs.length) return { cards: [], card: null, mask, bright, background, threshold };

  const card = cardSize(blobs, expected);
  const cards = [], groups = [];
  const cardArea = card.w * card.h;
  for (const b of blobs) {
    // a small piece cut off by the photo's edge is a mark on the floor, not a card
    const atEdge = b.x <= 1 || b.y <= 1 || b.x + b.w >= W - 1 || b.y + b.h >= H - 1;
    if (atEdge && b.area < cardArea * 0.6) continue;
    // one rectangle about one card big is one card, whichever way round it lies (the road card
    // stands upright) and even if it's a little turned
    if (b.rect > 0.85 && b.area > cardArea * 0.4 && b.area < cardArea * 1.7) {
      cards.push(oriented(b));
      continue;
    }
    const nc = Math.max(1, Math.round(b.w / card.w)), nr = Math.max(1, Math.round(b.h / card.h));
    if (nc === 1 && nr === 1) {
      if (b.area > cardArea * 0.35) cards.push(rect(b.x, b.y, b.w, b.h));
      continue;
    }
    // touching cards: the plain grid split is the first guess; other ways to cut the group are
    // kept as options, and the card reader picks the one whose pieces look most like real cards
    const options = splitOptions(b, card, nc, nr);
    const group = groups.length;
    // A big patch with no colour anywhere in it is paper (the rules sheet), not cards. Every
    // printed picture has some colour, even under glare; the sheet has only black text on white.
    const paper = b.w * b.h > cardArea * 2.5 && colourShare(sat, W, b) < 0.01;
    groups.push({ x: b.x, y: b.y, w: b.w, h: b.h, area: b.area, options, paper });
    for (const c of options[0]) cards.push({ ...c, group, ...(paper && { paper }) });
  }
  cards.sort((a, b) => a.cy - b.cy || a.cx - b.cx);
  return { cards, card, groups, mask, bright, background, threshold };
}

// Ways to cut a group of touching cards into cards. Each option is a list of rectangles.
//  - a grid of nr x nc equal cells (around the guess from the card size)
//  - rows first, each row then cut into as many cards as its own length holds (rows that are
//    shifted against each other, as hand-placed rows are)
//  - the same with columns first
function splitOptions(b, card, nc0, nr0) {
  const cardArea = card.w * card.h, out = [], seen = new Set();
  const add = (cells) => {
    const key = cells.map((c) => `${c.x},${c.y},${c.w},${c.h}`).join(';');
    if (cells.length && !seen.has(key)) { seen.add(key); out.push(cells); }
  };
  const okSize = (w, h) => w * h > cardArea * 0.45 && w * h < cardArea * 2 && w / h < 2.2 && h / w < 2.2;
  const grid = (x0, y0, w, h, nc, nr) => {
    const cells = [], cw = w / nc, ch = h / nr;
    if (!okSize(cw, ch)) return null;
    for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) {
      const x = x0 + i * cw, y = y0 + j * ch;
      if (isCard(b, x, y, cw, ch)) cells.push(rect(x, y, cw, ch));
    }
    return cells;
  };
  const range = (v) => [v, v - 1, v + 1].filter((n) => n >= 1);
  const first = grid(b.x, b.y, b.w, b.h, nc0, nr0);
  add(first || []);
  for (const nr of range(nr0)) for (const nc of range(nc0)) { const g = grid(b.x, b.y, b.w, b.h, nc, nr); if (g) add(g); }
  for (const byRows of [true, false]) {
    for (const n of range(byRows ? nr0 : nc0)) {
      const cells = [];
      let ok = true;
      for (let k = 0; k < n && ok; k++) {
        // this strip, and how far the cards in it reach along it
        const sx = byRows ? b.x : b.x + (k * b.w) / n, sy = byRows ? b.y + (k * b.h) / n : b.y;
        const sw = byRows ? b.w : b.w / n, sh = byRows ? b.h / n : b.h;
        const [a, z] = extent(b, sx, sy, sw, sh, byRows);
        const len = z - a, m = Math.max(1, Math.round(len / (byRows ? card.w : card.h)));
        const g = byRows ? grid(a, sy, len, sh, m, 1) : grid(sx, a, sw, len, 1, m);
        if (!g) ok = false; else cells.push(...g);
      }
      if (ok) add(cells);
    }
  }
  if (!out.length) out.push([]);
  return out;
}

// whether a card's centre lies on paper (the rules sheet) found by detectCards
export function onPaper(det, c) {
  return (det.groups ?? []).some((g) => g.paper && c.cx > g.x && c.cx < g.x + g.w && c.cy > g.y && c.cy < g.y + g.h);
}

// the share of clearly coloured pixels in a blob, away from its edge (the edge is smeared with
// floor); every second pixel each way is enough
function colourShare(sat, W, b) {
  const mx = Math.round(b.w * 0.08), my = Math.round(b.h * 0.08);
  let n = 0, c = 0;
  for (let y = b.y + my; y < b.y + b.h - my; y += 2) for (let x = b.x + mx; x < b.x + b.w - mx; x += 2) {
    if (b.labels[y * W + x] !== b.label) continue;
    n++;
    if (sat[y * W + x] > 40) c++;
  }
  return n ? c / n : 1;
}

// where the blob starts and ends inside a strip, along the strip (x for a row, y for a column)
function extent(b, sx, sy, sw, sh, alongX) {
  const n = Math.round(alongX ? sw : sh), across = Math.round(alongX ? sh : sw);
  const x0 = Math.round(sx), y0 = Math.round(sy);
  let a = -1, z = -1;
  for (let t = 0; t < n; t++) {
    let hit = 0, all = 0;
    for (let u = 0; u < across; u += 2) {
      const x = alongX ? x0 + t : x0 + u, y = alongX ? y0 + u : y0 + t;
      all++;
      if (b.labels[y * b.W + x] === b.label) hit++;
    }
    if (hit > all * 0.3) { if (a < 0) a = t; z = t + 1; }
  }
  if (a < 0) return [alongX ? sx : sy, alongX ? sx + sw : sy + sh];
  return [(alongX ? x0 : y0) + a, (alongX ? x0 : y0) + z];
}

// mean over a (2k+1) square window (two running-sum passes)
function box(a, W, H, k) {
  const t = new Float32Array(W * H), o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    let s = 0;
    const row = y * W;
    for (let x = 0; x < Math.min(k, W); x++) s += a[row + x];
    for (let x = 0; x < W; x++) {
      if (x + k < W) s += a[row + x + k];
      if (x - k - 1 >= 0) s -= a[row + x - k - 1];
      t[row + x] = s / (Math.min(W - 1, x + k) - Math.max(0, x - k) + 1);
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let y = 0; y < Math.min(k, H); y++) s += t[y * W + x];
    for (let y = 0; y < H; y++) {
      if (y + k < H) s += t[(y + k) * W + x];
      if (y - k - 1 >= 0) s -= t[(y - k - 1) * W + x];
      o[y * W + x] = s / (Math.min(H - 1, y + k) - Math.max(0, y - k) + 1);
    }
  }
  return o;
}

// The table's colour around every pixel: the mean colour of table pixels (not in `skip`) in
// blocks of about 1/25 of the photo, blocks with too little table filled in from their
// neighbours, then smoothly interpolated. Returns RGB triples per pixel.
function localFloor(data, W, H, skip) {
  const B = Math.max(8, Math.round(Math.min(W, H) / 25));
  const bw = Math.ceil(W / B), bh = Math.ceil(H / B);
  const sum = new Float64Array(bw * bh * 3), cnt = new Float64Array(bw * bh);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (skip[i]) continue;
    const b = ((y / B) | 0) * bw + ((x / B) | 0), p = i * 4;
    sum[b * 3] += data[p]; sum[b * 3 + 1] += data[p + 1]; sum[b * 3 + 2] += data[p + 2]; cnt[b]++;
  }
  const col = new Float64Array(bw * bh * 3), known = new Uint8Array(bw * bh);
  for (let b = 0; b < bw * bh; b++) if (cnt[b] > B * B * 0.2) {
    known[b] = 1;
    for (let c = 0; c < 3; c++) col[b * 3 + c] = sum[b * 3 + c] / cnt[b];
  }
  // fill unknown blocks from known neighbours, ring by ring
  for (let pass = 0; pass < bw + bh; pass++) {
    const add = [];
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
      const b = by * bw + bx;
      if (known[b]) continue;
      let n = 0;
      const acc = [0, 0, 0];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const x = bx + dx, y = by + dy;
        if (x < 0 || y < 0 || x >= bw || y >= bh || !known[y * bw + x]) continue;
        for (let c = 0; c < 3; c++) acc[c] += col[(y * bw + x) * 3 + c];
        n++;
      }
      if (n) add.push([b, acc.map((v) => v / n)]);
    }
    if (!add.length) break;
    for (const [b, v] of add) { known[b] = 1; col.set(v, b * 3); }
  }
  const out = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    const fy = Math.min(bh - 1, Math.max(0, (y + 0.5) / B - 0.5)), y0 = Math.floor(fy), y1 = Math.min(bh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(bw - 1, Math.max(0, (x + 0.5) / B - 0.5)), x0 = Math.floor(fx), x1 = Math.min(bw - 1, x0 + 1), tx = fx - x0;
      for (let c = 0; c < 3; c++) {
        const a = col[(y0 * bw + x0) * 3 + c] * (1 - tx) + col[(y0 * bw + x1) * 3 + c] * tx;
        const b = col[(y1 * bw + x0) * 3 + c] * (1 - tx) + col[(y1 * bw + x1) * 3 + c] * tx;
        out[(y * W + x) * 3 + c] = a * (1 - ty) + b * ty;
      }
    }
  }
  return out;
}

// median and 90th percentile of a measure along the photo's border (mostly table)
function borderStats(values, W, H) {
  const band = Math.max(2, Math.round(Math.min(W, H) * 0.04));
  const v = [];
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    if (x < band || y < band || x >= W - band || y >= H - band) v.push(values[y * W + x]);
  }
  v.sort((a, b) => a - b);
  return { med: v[v.length >> 1] || 0, p90: v[Math.floor(v.length * 0.9)] || 0 };
}

function borderMedian(data, W, H, c) {
  const v = [];
  for (let x = 0; x < W; x += 2) v.push(data[x * 4 + c], data[((H - 1) * W + x) * 4 + c]);
  for (let y = 0; y < H; y += 2) v.push(data[y * W * 4 + c], data[(y * W + W - 1) * 4 + c]);
  v.sort((a, b) => a - b);
  return v[v.length >> 1] || 0;
}

const rect = (x, y, w, h) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), cx: x + w / 2, cy: y + h / 2 });

// a single card's blob: its bounding box, plus its tilt and its own width and height when it's
// turned by more than a couple of degrees (the picture is then read along the card, not the box)
function oriented(b) {
  const out = rect(b.x, b.y, b.w, b.h);
  out.cx = b.mx; out.cy = b.my;
  if (Math.abs(b.tilt) > (3 * Math.PI) / 180) Object.assign(out, { tilt: b.tilt, cw: b.ow, ch: b.oh });
  return out;
}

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
    let minX = W, minY = H, maxX = 0, maxY = 0, area = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    labels[s] = label; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % W, y = (i - x) / W;
      area++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
        if (j >= 0 && mask[j] && !labels[j]) { labels[j] = label; stack.push(j); }
      }
    }
    blobs.push({ label, labels, W, area, x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, ...shape(area, sx, sy, sxx, syy, sxy) });
  }
  return blobs;
}

// A blob's centre, main direction and size along it (from its second moments, as for a solid
// rectangle: side = sqrt(12 * variance)). tilt is the turn from upright, -45..45 degrees;
// ow, oh are its width and height measured along the card; rect = how much of that rectangle
// the blob fills (1 for a clean card, much less for a stain or a group of cards).
function shape(n, sx, sy, sxx, syy, sxy) {
  const mx = sx / n, my = sy / n;
  const cxx = sxx / n - mx * mx, cyy = syy / n - my * my, cxy = sxy / n - mx * my;
  const half = (cxx + cyy) / 2, d = Math.sqrt(((cxx - cyy) / 2) ** 2 + cxy ** 2);
  const major = Math.sqrt(12 * (half + d)) || 1, minor = Math.sqrt(12 * Math.max(0, half - d)) || 1;
  let theta = 0.5 * Math.atan2(2 * cxy, cxx - cyy); // direction of the long side
  let ow = major, oh = minor;
  if (Math.abs(theta) > Math.PI / 4) { theta -= Math.sign(theta) * Math.PI / 2; ow = minor; oh = major; }
  // a nearly square card has no clear long side: don't guess a turn
  if (major / minor < 1.12) theta = 0;
  return { mx: mx + 0.5, my: my + 0.5, tilt: theta, ow, oh, rect: n / (ow * oh) };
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
  const singles = blobs.filter((b) => b.rect > 0.85);
  if (singles.length) {
    const areas = singles.map((b) => b.area).sort((a, b) => a - b);
    const medA = areas[areas.length >> 1];
    const like = singles.filter((b) => b.area > medA * 0.6 && b.area < medA * 1.5);
    const med = (k) => like.map((b) => b[k]).sort((a, b) => a - b)[like.length >> 1];
    // most cards lie the same way; measured along the card so a turned card isn't too big
    // only trust the singles if there are a few of them (one big rectangle may be many cards)
    if (like.length >= 3) return { w: med('ow'), h: med('oh') };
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
