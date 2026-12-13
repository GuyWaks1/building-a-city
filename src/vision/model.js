// Naming the cards with the trained card model (training/train.py): the picture search (read.js)
// finds every place a card may lie, the model says which card each place shows (or none), and each
// card goes to the place that shows it best. The model was taught on real photos and on made-up
// shiny, pale and turned cards, so it can name cards the picture search can't.
//
// The model takes a SIZE x SIZE cut-out of a place (turned with the card, squeezed to a square) and
// gives a score for each of the 15 cards and for "no card". Running it needs an onnxruntime
// session (onnxruntime-web in the app, the same in the tests); see loadModel in image.js.

import { readPhoto } from './read.js';
import { placeOnGrid } from './grid.js';
import { overlap, shared } from './find.js';

export const IDS = ['mall', 'sarah', 'kindergarten', 'field', 'school', 'train', 'pistuk', 'cityHall', 'synagogue',
  'park', 'beach', 'police', 'grocery', 'bus', 'road'];
const NONE = IDS.length;
export const SIZE = 192;
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
const MIN_P = 0.5; // a place shows a card when the model gives it at least this
const SURE_P = 0.9; // and is sure from here

// The place (centre, size, turn) cut out of img, squeezed to SIZE x SIZE, written as the model's
// input (3 x SIZE x SIZE, normalised) into out at offset. Same as cut() + to_tensor() in train.py.
export function cutInto(img, cx, cy, w, h, angle, out, offset, S = SIZE) {
  const SIZE = S; // eslint-disable-line no-shadow
  const { data, width: W, height: H } = img, N = SIZE * SIZE;
  const co = Math.cos(angle), si = Math.sin(angle);
  const a = (co * w) / SIZE, b = (-si * h) / SIZE, d = (si * w) / SIZE, e = (co * h) / SIZE;
  const c = cx - (a * SIZE) / 2 - (b * SIZE) / 2, f = cy - (d * SIZE) / 2 - (e * SIZE) / 2;
  const k0 = 1 / (255 * STD[0]), k1 = 1 / (255 * STD[1]), k2 = 1 / (255 * STD[2]);
  const m0 = MEAN[0] / STD[0], m1 = MEAN[1] / STD[1], m2 = MEAN[2] / STD[2];
  const o1 = offset + N, o2 = offset + 2 * N;
  for (let v = 0; v < SIZE; v++) {
    for (let u = 0; u < SIZE; u++) {
      // PIL's affine transform samples at the pixel centre; outside the photo is grey (128)
      const x = a * (u + 0.5) + b * (v + 0.5) + c - 0.5, y = d * (u + 0.5) + e * (v + 0.5) + f - 0.5;
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = v * SIZE + u;
      let r = 0, g = 0, bl = 0;
      for (let q = 0; q < 4; q++) {
        const xx = x0 + (q & 1), yy = y0 + (q >> 1);
        const wgt = ((q & 1) ? fx : 1 - fx) * ((q >> 1) ? fy : 1 - fy);
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) { r += 128 * wgt; g += 128 * wgt; bl += 128 * wgt; continue; }
        const p = (yy * W + xx) * 4;
        r += wgt * data[p]; g += wgt * data[p + 1]; bl += wgt * data[p + 2];
      }
      out[offset + i] = r * k0 - m0;
      out[o1 + i] = g * k1 - m1;
      out[o2 + i] = bl * k2 - m2;
    }
  }
}

// probabilities [n][16] for the places, each seen the right way up and upside down (averaged)
// size: the model's input size; views: 2 to also look at each place upside down (slower)
export async function nameSpots(session, ort, img, spots, { size = SIZE, views: nv = 2, batch = 16 } = {}) {
  const N = size * size * 3, probs = [];
  const views = spots.flatMap((s) => (nv === 2 ? [[s, 0], [s, Math.PI]] : [[s, 0]]));
  for (let i = 0; i < views.length; i += batch) {
    const part = views.slice(i, i + batch), input = new Float32Array(part.length * N);
    part.forEach(([s, t], j) => cutInto(img, s.cx, s.cy, s.w, s.h, (s.tilt ?? 0) + t, input, j * N, size));
    const res = await session.run({ image: new ort.Tensor('float32', input, [part.length, 3, size, size]) });
    const out = res.scores.data, K = NONE + 1;
    for (let j = 0; j < part.length; j++) {
      const row = Array.from(out.slice(j * K, (j + 1) * K)), m = Math.max(...row);
      const ex = row.map((v) => Math.exp(v - m)), sum = ex.reduce((x, y) => x + y, 0);
      probs.push(ex.map((v) => v / sum));
    }
  }
  return nv === 2 ? spots.map((_, i) => probs[2 * i].map((p, k) => (p + probs[2 * i + 1][k]) / 2)) : probs;
}

// every place a card may lie: what the picture search found and compared, card-shaped patches, and
// the squares beside the cards found (a card the search missed leaves a gap there)
export function candidateSpots(res) {
  const rec = res.recognized, size = res.size ?? 80;
  const raw = [
    ...rec.map((c) => ({ cx: c.cx, cy: c.cy, w: c.w, h: c.h, tilt: c.tilt ?? 0, from: 'found' })),
    ...(rec.cands ?? []).map((c) => ({ cx: c.cx, cy: c.cy, w: c.w, h: c.h, tilt: c.tilt ?? 0, from: 'cand' })),
    ...(res.det?.cards ?? []).filter((b) => b.w * b.h < size * size * 3).map((b) => ({ cx: b.cx ?? b.x + b.w / 2, cy: b.cy ?? b.y + b.h / 2, w: b.w, h: b.h, tilt: 0, from: 'blob' })),
    ...rec.filter((c) => c.id && c.id !== 'road').flatMap((c) => [1.05, 1.3].flatMap((k) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ cx: c.cx + dx * c.w * k, cy: c.cy + dy * c.h * k, w: c.w, h: c.h, tilt: c.tilt ?? 0, from: 'gap' })))),
  ].filter((s) => s.w > size * 0.4 && s.h > size * 0.4 && s.cx > 0 && s.cy > 0 && s.cx < res.det.width && s.cy < res.det.height);
  // one place for spots that are almost the same (the first, most trusted, kept)
  const spots = [];
  for (const s of raw) if (!spots.some((o) => Math.hypot(o.cx - s.cx, o.cy - s.cy) < size * 0.3)) spots.push(s);
  return spots;
}

// Like readPhoto, with the model naming the cards. Returns the same shape as readPhoto
// ({ recognized, placed, ... }); each card also has p, the model's probability.
export async function readPhotoWithModel(img, templates, session, ort, opts = {}) {
  const res = readPhoto(img, templates);
  res.det.width = img.width;
  res.det.height = img.height;
  const spots = candidateSpots(res);
  const P = await nameSpots(session, ort, img, spots, opts);
  // best first: one place per card, one card per place, places don't overlap
  const pairs = [];
  P.forEach((p, i) => p.forEach((v, k) => k < NONE && v >= MIN_P && pairs.push({ i, k, v })));
  pairs.sort((a, b) => b.v - a.v);
  const used = new Set(), taken = [], recognized = [];
  for (const pair of pairs) {
    const { k, v } = pair;
    let { i } = pair;
    // a place beside a card (a gap) only roughly lines up with a card lying there: where a place the
    // picture search lined up overlaps it and shows the same card almost as well, that one is used
    if (spots[i].from === 'gap') {
      const better = spots.map((o, j) => j).filter((j) => spots[j].from !== 'gap' && P[j][k] >= v * 0.8 && shared(spots[j], spots[i]) > 0.3)
        .sort((x, y) => P[y][k] - P[x][k])[0];
      if (better !== undefined) i = better;
    }
    const s = spots[i];
    if (used.has(k) || taken.includes(i) || taken.some((j) => overlap(spots[j], s) || shared(spots[j], s) > 0.2)) continue;
    used.add(k);
    taken.push(i);
    // a place that is a bit off still shows most of the card: the card's centre is taken as the
    // average of the overlapping places that show it, weighted by how well they show it
    let sw = 0, sx = 0, sy = 0;
    spots.forEach((o, j) => {
      if (j !== i && !(P[j][k] >= v * 0.6 && shared(o, s) > 0.3)) return;
      sw += P[j][k]; sx += P[j][k] * o.cx; sy += P[j][k] * o.cy;
    });
    s.cx = sx / sw; s.cy = sy / sw;
    recognized.push({
      id: IDS[k], cx: s.cx, cy: s.cy, w: Math.round(s.w), h: Math.round(s.h), x: Math.round(s.cx - s.w / 2), y: Math.round(s.cy - s.h / 2),
      tilt: s.tilt, score: v, p: v, from: s.from, sure: v >= SURE_P, confidence: v, best: [{ id: IDS[k], score: v }],
      shine: res.recognized.find((c) => Math.hypot(c.cx - s.cx, c.cy - s.cy) < 10)?.shine,
    });
  }
  return { ...res, recognized, placed: placeOnGrid(recognized), spots: spots.length };
}
