// Finds each card picture in the photo directly: every one of the 15 pictures (14 cards and the
// main-road card) is slid over the photo at a few sizes, and where it lines up best is where that
// card lies. This doesn't need the cards to stand out from the floor, so wood grain, stains,
// glare and cards that touch or lie far apart all work.
//
// The comparison is normalised cross-correlation on the three colour channels: each patch is
// compared after removing its own average colour and contrast, so a darker, paler or tinted photo
// matches as well as a perfect one. Plain JavaScript on ImageData-like { data, width, height }.
//
// 1. Coarse: pictures shrunk to about 12 px across, slid over the photo shrunk to match, at six
//    sizes around the expected card size, the right way up and upside down.
// 2. Fine: each picture's best few places are compared again at about 36 px across, nudged a
//    little in position and size.
// 3. Choice: highest score first, one place per picture and one picture per place.

// Sizes are measured as the square root of a card's area, so a square card (police), a long one
// (field) and the upright road card are all searched at their real size.
const COARSE = 12; // card size in the coarse search, in px
const FINE = 36; // and in the fine comparison
const SIZES = [0.75, 0.85, 0.95, 1.05, 1.17, 1.3]; // card sizes tried, times the expected size
const TILTS = [-0.35, -0.17, 0.17, 0.35]; // small turns tried in the fine step (radians, about 10 and 20 degrees)
const PEAKS = 6; // places per picture taken to the fine comparison
export const INNER = 0.8; // only the middle of the picture is compared (prints are cut a little differently)

// A picture that fits worse than this is not taken (a patch of floor can look a little like
// anything). Below SURE, or not clearly better than the next picture, it is marked for checking.
export const MIN_SCORE = 0.4;
export const SURE = 0.6;
// The main-road picture is mostly a smooth fade from light to dark, which fits part of many cards
// a little; the real road card fits it far better, so it needs a higher score.
export const ROAD_SCORE = 0.85;
// how much better than a city card the road picture must fit the same place to take it
const ROAD_YIELD = 0.16;
const enough = (c) => c.score >= (c.id === 'road' ? ROAD_SCORE : MIN_SCORE);

// pictures: { id: ImageData-like }. Made once per session (the pictures don't change).
export function cardTemplates(pictures) {
  const coarse = [], fine = {};
  for (const [id, img] of Object.entries(pictures)) {
    const { width: W, height: H } = img;
    const aspect = W / H;
    const inner = [W * (1 - INNER) / 2, H * (1 - INNER) / 2, W * INNER, H * INNER];
    const size = (n) => [n * Math.sqrt(aspect), n / Math.sqrt(aspect)];
    const [cw, ch] = size(COARSE).map((v) => Math.max(2, Math.round(v * INNER)));
    const small = resample(img, cw, ch, ...inner);
    for (const turn of [0, 2]) {
      const t = normalise(turn ? reversed(small) : small);
      coarse.push({ id, turn, w: cw, h: ch, t, aspect });
    }
    const [fw, fh] = size(FINE).map((v) => Math.max(2, Math.round(v * INNER)));
    const raw = resample(img, fw, fh, ...inner);
    fine[id] = { w: fw, h: fh, t: normalise(raw), raw, aspect };
  }
  return { coarse, fine };
}

// size: the expected card size in the photo, the square root of its area (from detectCards), if known.
// sizes: card sizes tried, times size (fewer when the size is already known well).
// mask (optional, from detectCards): pixels that look like card rather than floor; a place mostly
// on floor scores a little lower.
// Returns [{ id, x, y, w, h, cx, cy, turn, score, confidence, sure, best: [{ id, score }] }].
export function findCards(img, templates, { size, mask, sizes = SIZES } = {}) {
  const { width: W, height: H } = img;
  const L = size || Math.min(W, H) / 6;

  // 1. coarse search
  const hits = [];
  for (const s of sizes) {
    const f = COARSE / (L * s); // photo px -> small px
    const w = Math.max(1, Math.round(W * f)), h = Math.max(1, Math.round(H * f));
    const I = resample(img, w, h);
    const S = integral(I, w, h, false), Q = integral(I, w, h, true);
    // where the mask shows card (or glare), at this scale: windows with almost none are floor and
    // are skipped (most of a photo is floor, so this saves most of the work)
    const M = mask ? maskIntegral(mask, W, H, w, h) : null;
    for (const tp of templates.coarse) {
      const n = tp.w * tp.h, row = tp.w * 3;
      const map = new Float32Array(w * h).fill(-1);
      const least = 0.15 * n;
      for (let y = 0; y + tp.h <= h; y++) for (let x = 0; x + tp.w <= w; x++) {
        if (M && rect(M, w, x, y, tp.w, tp.h) < least) continue;
        let num = 0;
        for (let j = 0; j < tp.h; j++) {
          const ip = ((y + j) * w + x) * 3, tpi = j * row;
          for (let i = 0; i < row; i++) num += tp.t[tpi + i] * I[ip + i];
        }
        let v = 0;
        for (let c = 0; c < 3; c++) {
          const sm = rect(S[c], w, x, y, tp.w, tp.h), sq = rect(Q[c], w, x, y, tp.w, tp.h);
          v += sq - (sm * sm) / n;
        }
        map[y * w + x] = num / Math.sqrt(Math.max(v, 1e-6));
      }
      // local peaks only
      for (let y = 0; y + tp.h <= h; y++) for (let x = 0; x + tp.w <= w; x++) {
        const v = map[y * w + x];
        if (v < 0.3) continue;
        let peak = true;
        for (let dy = -1; dy <= 1 && peak; dy++) for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy, xx = x + dx;
          if ((dx || dy) && yy >= 0 && xx >= 0 && yy < h && xx < w && map[yy * w + xx] > v) { peak = false; break; }
        }
        if (!peak) continue;
        const cw = tp.w / INNER / f, ch = tp.h / INNER / f;
        hits.push({ id: tp.id, turn: tp.turn, score: v, cx: (x + tp.w / 2) / f, cy: (y + tp.h / 2) / f, w: cw, h: ch });
      }
    }
  }

  // 2. fine comparison of each picture's best places
  const byId = {};
  for (const h of hits.sort((a, b) => b.score - a.score)) {
    const list = (byId[h.id] ??= []);
    if (list.length >= PEAKS || list.some((c) => Math.abs(c.cx - h.cx) < c.w / 2 && Math.abs(c.cy - h.cy) < c.h / 2)) continue;
    list.push(h);
  }
  const cands = [];
  for (const [id, list] of Object.entries(byId)) for (const h of list) {
    const ft = templates.fine[id];
    let best = null;
    for (const sc of [0.92, 1, 1.08]) for (const dy of [-2, -1, 0, 1, 2]) for (const dx of [-2, -1, 0, 1, 2]) {
      const w = h.w * sc, hh = h.h * sc, cx = h.cx + dx * w * 0.03, cy = h.cy + dy * hh * 0.03;
      const v = compare(img, ft, cx, cy, w, hh, h.turn);
      if (!best || v > best.score) best = { ...h, cx, cy, w, h: hh, score: v };
    }
    // a card lying a little turned: try small turns around the best upright fit. A turn must fit
    // clearly better, so noise doesn't tilt straight cards.
    best.tilt = 0;
    let turned = null;
    for (const tilt of TILTS) for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) {
      const cx = best.cx + dx * best.w * 0.04, cy = best.cy + dy * best.h * 0.04;
      const v = compare(img, ft, cx, cy, best.w, best.h, h.turn, tilt);
      if (!turned || v > turned.score) turned = { ...best, cx, cy, tilt, score: v };
    }
    if (turned.score > best.score + 0.03) best = turned;
    // a place that is mostly floor (by the mask) scores a little lower
    if (mask) { best.on = onCard(mask, W, best); best.score -= 0.2 * Math.max(0, 0.6 - best.on); }
    cands.push(best);
  }

  // 3. choose: best first, one place per picture, one picture per place
  cands.sort((a, b) => b.score - a.score);
  const chosen = [];
  for (const c of cands) {
    if (c.score < MIN_SCORE) break;
    if (!enough(c)) continue;
    // mostly floor and not a very clear match: something between the cards, not a card (unless no
    // other picture comes close there: then it is a card the mask missed, e.g. washed out by glare)
    if (c.on !== undefined && c.on < 0.35 && c.score < 0.85 && !(c.score >= SURE && c.score - rival(cands, c) >= 0.075)) continue;
    // real cards don't lie on top of each other
    if (chosen.some((o) => o.id === c.id || overlap(o, c) || shared(o, c) > 0.2)) continue;
    // the main-road picture (a road fading into the distance) also fits a strip of other cards, like
    // the field: where a city card not placed yet fits the same place almost as well, and fits
    // nowhere else better, it is that card
    if (c.id === 'road' && cands.some((o) => o.id !== 'road' && o.score >= Math.max(SURE, c.score - ROAD_YIELD)
      && !chosen.some((d) => d.id === o.id) && !cands.some((d) => d.id === o.id && d.score > o.score)
      && (overlap(o, c) || shared(o, c) > 0.2))) continue;
    chosen.push(c);
  }
  // how sure: by how much the picture beats the other pictures that fit the same place (one that
  // fits better where it was found elsewhere doesn't count); a very close match is sure anyway
  const placed = Object.fromEntries(chosen.map((o) => [o.id, o.score]));
  const out = chosen.map((c) => {
    const others = [];
    for (const o of cands) {
      if (o.id === c.id || !enough(o) || !samePlace(o, c) || others.some((b) => b.id === o.id) || o.score < (placed[o.id] ?? 0)) continue;
      others.push({ id: o.id, score: o.score });
    }
    const next = others[0]?.score ?? 0;
    const confidence = Math.max(0, Math.min(1, (c.score - next) * 4));
    const x = Math.round(c.cx - c.w / 2), y = Math.round(c.cy - c.h / 2);
    return {
      id: c.id, turn: c.turn, tilt: c.tilt ?? 0, x, y, w: Math.round(c.w), h: Math.round(c.h), cx: c.cx, cy: c.cy,
      score: c.score, on: c.on, confidence,
      // sure: a good, clear match; one lying mostly off the card mask must be a very good one
      sure: c.score >= SURE && (confidence >= 0.3 || c.score >= 0.9) && (c.on === undefined || c.on >= 0.5 || c.score >= 0.85),
      best: [{ id: c.id, score: c.score }, ...others.slice(0, 2)],
    };
  });
  // every place that was compared closely, chosen or not (the guess for missing cards starts here)
  out.cands = cands;
  return out;
}

// the best score of another picture at almost the same place
const rival = (cands, c) => cands.reduce((m, o) => (o.id !== c.id && samePlace(o, c) && o.score > m ? o.score : m), 0);

// two places overlap if their centres are closer than about half a card
export const overlap = (a, b) => Math.abs(a.cx - b.cx) < ((a.w + b.w) / 2) * 0.6 && Math.abs(a.cy - b.cy) < ((a.h + b.h) / 2) * 0.6;

// share of the smaller of two places that lies inside the other
export function shared(a, b) {
  const w = Math.min(a.cx + a.w / 2, b.cx + b.w / 2) - Math.max(a.cx - a.w / 2, b.cx - b.w / 2);
  const h = Math.min(a.cy + a.h / 2, b.cy + b.h / 2) - Math.max(a.cy - a.h / 2, b.cy - b.h / 2);
  return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0;
}

// almost the same place (another picture lined up on this card)
const samePlace = (a, b) => Math.abs(a.cx - b.cx) < ((a.w + b.w) / 2) * 0.3 && Math.abs(a.cy - b.cy) < ((a.h + b.h) / 2) * 0.3;

// share of the middle of a place that the mask counts as card
export function onCard(mask, W, c) {
  let on = 0, n = 0;
  const H = mask.length / W;
  for (let y = Math.round(c.cy - c.h * 0.35); y < c.cy + c.h * 0.35; y += 2) for (let x = Math.round(c.cx - c.w * 0.35); x < c.cx + c.w * 0.35; x += 2) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    n++;
    if (mask[y * W + x]) on++;
  }
  return n ? on / n : 0;
}

// correlation (-1..1) between a fine template and the photo under a card at (cx, cy) of size w x h
export function compare(img, ft, cx, cy, w, h, turn, tilt = 0) {
  const P = normalise(tilt
    ? turnedSample(img, ft.w, ft.h, cx, cy, w * INNER, h * INNER, tilt)
    : resample(img, ft.w, ft.h, cx - (w * INNER) / 2, cy - (h * INNER) / 2, w * INNER, h * INNER));
  const n = ft.w * ft.h;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const j = turn ? n - 1 - i : i;
    s += P[i * 3] * ft.t[j * 3] + P[i * 3 + 1] * ft.t[j * 3 + 1] + P[i * 3 + 2] * ft.t[j * 3 + 2];
  }
  return s;
}

// area-average resample of a region of an RGBA image into w x h x 3 floats
export function resample(img, w, h, x0 = 0, y0 = 0, sw = img.width, sh = img.height) {
  const out = new Float32Array(w * h * 3), { data, width: W, height: H } = img;
  const fx = sw / w, fy = sh / h;
  for (let y = 0; y < h; y++) {
    const ya = Math.floor(y0 + y * fy), yb = Math.max(ya + 1, Math.floor(y0 + (y + 1) * fy));
    for (let x = 0; x < w; x++) {
      const xa = Math.floor(x0 + x * fx), xb = Math.max(xa + 1, Math.floor(x0 + (x + 1) * fx));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = ya; yy < yb; yy++) {
        const row = Math.min(H - 1, Math.max(0, yy)) * W;
        for (let xx = xa; xx < xb; xx++) {
          const p = (row + Math.min(W - 1, Math.max(0, xx))) * 4;
          r += data[p]; g += data[p + 1]; b += data[p + 2]; n++;
        }
      }
      const k = (y * w + x) * 3;
      out[k] = r / n; out[k + 1] = g / n; out[k + 2] = b / n;
    }
  }
  return out;
}

// a w x h x 3 sample of a turned region (centre cx, cy; size sw x sh; turned by angle), each
// value the average of 2 x 2 points
export function turnedSample(img, w, h, cx, cy, sw, sh, angle) {
  const out = new Float32Array(w * h * 3), { data, width: W, height: H } = img;
  const co = Math.cos(angle), si = Math.sin(angle);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const u = ((x + (i + 0.5) / 2) / w - 0.5) * sw, v = ((y + (j + 0.5) / 2) / h - 0.5) * sh;
      const px = Math.min(W - 1, Math.max(0, Math.round(cx + u * co - v * si)));
      const py = Math.min(H - 1, Math.max(0, Math.round(cy + u * si + v * co)));
      const p = (py * W + px) * 4;
      r += data[p]; g += data[p + 1]; b += data[p + 2];
    }
    const k = (y * w + x) * 3;
    out[k] = r / 4; out[k + 1] = g / 4; out[k + 2] = b / 4;
  }
  return out;
}

// each channel minus its mean, then the whole scaled to length 1
export function normalise(t) {
  t = Float32Array.from(t);
  const n = t.length / 3;
  for (let c = 0; c < 3; c++) {
    let m = 0;
    for (let i = c; i < t.length; i += 3) m += t[i];
    m /= n;
    for (let i = c; i < t.length; i += 3) t[i] -= m;
  }
  let len = 0;
  for (const v of t) len += v * v;
  len = Math.sqrt(len) || 1;
  for (let i = 0; i < t.length; i++) t[i] /= len;
  return t;
}

// the picture upside down
function reversed(t) {
  const n = t.length / 3, o = new Float32Array(t.length);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[(n - 1 - i) * 3 + c] = t[i * 3 + c];
  return o;
}

// summed-area tables per channel (of the values, or of their squares)
function integral(I, w, h, squared) {
  return [0, 1, 2].map((c) => {
    const A = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let run = 0;
      for (let x = 0; x < w; x++) {
        const v = I[(y * w + x) * 3 + c];
        run += squared ? v * v : v;
        A[(y + 1) * (w + 1) + x + 1] = A[y * (w + 1) + x + 1] + run;
      }
    }
    return A;
  });
}

// summed-area table of the mask sampled at w x h (one point per small pixel)
function maskIntegral(mask, W, H, w, h) {
  const A = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let run = 0;
    const yy = Math.min(H - 1, Math.floor(((y + 0.5) * H) / h)) * W;
    for (let x = 0; x < w; x++) {
      run += mask[yy + Math.min(W - 1, Math.floor(((x + 0.5) * W) / w))] ? 1 : 0;
      A[(y + 1) * (w + 1) + x + 1] = A[y * (w + 1) + x + 1] + run;
    }
  }
  return A;
}

// sum over a w x h rectangle at (x, y) from a summed-area table of a W-wide image
function rect(A, W, x, y, w, h) {
  const s = W + 1;
  return A[(y + h) * s + x + w] - A[y * s + x + w] - A[(y + h) * s + x] + A[y * s + x];
}
