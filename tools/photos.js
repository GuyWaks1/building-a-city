// Runs the photo reader on every picture in photos/ (real photos, kept out of git) and prints what
// it found; writes photos/out/<name>.jpg with the cards outlined (green = sure, orange = unsure,
// red = no picture). Usage: npm run photos [-- name-filter]
import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { detectCards } from '../src/vision/detect.js';
import { recognizeCards, reference } from '../src/vision/recognize.js';
import { placeOnGrid } from '../src/vision/grid.js';
import { TILE_IDS } from '../src/game/board.js';

import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'photos'), out = path.join(dir, 'out');
fs.mkdirSync(out, { recursive: true });

const decode = (file) => { const r = jpeg.decode(fs.readFileSync(file), { useTArray: true }); return { data: r.data, width: r.width, height: r.height }; };
// same as the app: longer side at most 800 (nearest-neighbour is close enough here)
function shrink(img, maxSide = 800) {
  const s = Math.min(1, maxSide / Math.max(img.width, img.height));
  if (s === 1) return img;
  const w = Math.round(img.width * s), h = Math.round(img.height * s), data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (Math.min(img.height - 1, Math.floor(y / s)) * img.width + Math.min(img.width - 1, Math.floor(x / s))) * 4;
    data.set(img.data.subarray(p, p + 4), (y * w + x) * 4);
  }
  return { data, width: w, height: h };
}

const refs = Object.fromEntries([...TILE_IDS, 'road'].map((id) => [id, reference(decode(path.join(root, 'public/cards', id + '.jpg')))]));
const filter = process.argv[2] || '';
// photos/truth.json (optional): { "photo.jpg": { id: [cx, cy] } } -> how many cards were read right
const truth = fs.existsSync(path.join(dir, 'truth.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8')) : {};
let right = 0, all = 0;
for (const name of fs.readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f) && f.includes(filter))) {
  const img = shrink(decode(path.join(dir, name)));
  const det = detectCards(img);
  const rec = recognizeCards(img, det.cards, refs, det.groups);
  const placed = placeOnGrid(rec, det.card);
  console.log(`\n== ${name} ${img.width}x${img.height}: ${det.cards.length} cards, card ${Math.round(det.card?.w)}x${Math.round(det.card?.h)}, threshold ${JSON.stringify(det.threshold, (k, v) => typeof v === "number" ? Math.round(v) : v)}`);
  for (const c of rec) console.log(`  (${c.x},${c.y} ${c.w}x${c.h}) ${c.id ?? '-'} ${c.sure ? 'sure' : 'UNSURE'} ${c.confidence.toFixed(2)}  best: ${c.best.map((b) => b.id + ' ' + b.d.toFixed(3)).join(', ')}`);
  if (truth[name]) {
    const t = truth[name], miss = [];
    let ok = 0;
    for (const [id, [x, y]] of Object.entries(t)) {
      const near = rec.filter((c) => Math.hypot(c.cx - x, c.cy - y) < 28).sort((a, b) => Math.hypot(a.cx - x, a.cy - y) - Math.hypot(b.cx - x, b.cy - y))[0];
      if (near?.id === id) ok++; else miss.push(`${id}->${near ? near.id ?? 'none' : 'not found'}`);
    }
    const extra = rec.filter((c) => c.id && !Object.entries(t).some(([id, [x, y]]) => id === c.id && Math.hypot(c.cx - x, c.cy - y) < 28)).length;
    right += ok; all += Object.keys(t).length;
    console.log(`  RIGHT ${ok}/${Object.keys(t).length}  wrong: ${miss.join(' ')}  (cards named wrongly: ${extra})`);
  }
  console.log('  layout', JSON.stringify(placed.layout), 'unsure', placed.unsure.join(','));
  // picture with outlines
  const o = { width: img.width, height: img.height, data: Buffer.from(img.data) };
  for (const c of rec) {
    const col = !c.id ? [255, 45, 85] : c.sure ? [31, 200, 85] : [255, 140, 0];
    for (let t = 0; t < 3; t++) for (let x = c.x; x < c.x + c.w; x++) for (const y of [c.y + t, c.y + c.h - 1 - t]) put(o, x, y, col);
    for (let t = 0; t < 3; t++) for (let y = c.y; y < c.y + c.h; y++) for (const x of [c.x + t, c.x + c.w - 1 - t]) put(o, x, y, col);
  }
  fs.writeFileSync(path.join(out, name), jpeg.encode(o, 85).data);
  const m = { width: img.width, height: img.height, data: Buffer.alloc(img.width * img.height * 4) };
  for (let i = 0; i < det.mask.length; i++) m.data.fill(det.mask[i] ? 255 : 30, i * 4, i * 4 + 3), (m.data[i * 4 + 3] = 255);
  fs.writeFileSync(path.join(out, name.replace(/\.jpe?g$/i, '-mask.jpg')), jpeg.encode(m, 80).data);
}
if (all) console.log(`
TOTAL ${right}/${all}`);
function put(o, x, y, c) { if (x >= 0 && y >= 0 && x < o.width && y < o.height) { const p = (y * o.width + x) * 4; o.data[p] = c[0]; o.data[p + 1] = c[1]; o.data[p + 2] = c[2]; } }
