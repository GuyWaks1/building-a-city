// Runs the photo reader on every picture in photos/ (real photos, kept out of git) and prints what
// it found; writes photos/out/<name>.jpg with the cards outlined (green = sure, orange = unsure,
// red = no picture). Usage: npm run photos [-- name-filter]
import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { cardTemplates } from '../src/vision/find.js';
import { readPhoto } from '../src/vision/read.js';
import { TILE_IDS } from '../src/game/board.js';

import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'photos'), out = path.join(dir, 'out');
fs.mkdirSync(out, { recursive: true });

const decode = (file) => { const r = jpeg.decode(fs.readFileSync(file), { useTArray: true }); return { data: r.data, width: r.width, height: r.height }; };
// same as the app: longer side at most 800, each pixel the average of the pixels it covers
function shrink(img, maxSide = 800) {
  const s = Math.min(1, maxSide / Math.max(img.width, img.height));
  if (s === 1) return img;
  const w = Math.round(img.width * s), h = Math.round(img.height * s), data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sum = [0, 0, 0];
    let n = 0;
    for (let yy = Math.floor(y / s); yy < Math.max(Math.floor(y / s) + 1, Math.floor((y + 1) / s)); yy++) {
      for (let xx = Math.floor(x / s); xx < Math.max(Math.floor(x / s) + 1, Math.floor((x + 1) / s)); xx++) {
        const p = (Math.min(img.height - 1, yy) * img.width + Math.min(img.width - 1, xx)) * 4;
        sum[0] += img.data[p]; sum[1] += img.data[p + 1]; sum[2] += img.data[p + 2]; n++;
      }
    }
    data.set([sum[0] / n, sum[1] / n, sum[2] / n, 255], (y * w + x) * 4);
  }
  return { data, width: w, height: h };
}

const templates = cardTemplates(Object.fromEntries([...TILE_IDS, 'road'].map((id) => [id, decode(path.join(root, 'public/cards', id + '.jpg'))])));
const filter = process.argv[2] || '';
// photos/truth.json (optional): { "photo.jpg": { id: [cx, cy] } } -> how many cards were read right
const truth = fs.existsSync(path.join(dir, 'truth.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8')) : {};
let right = 0, all = 0;
for (const name of fs.readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f) && f.includes(filter))) {
  const img = shrink(decode(path.join(dir, name)));
  const t0 = Date.now();
  const det = readPhoto(img, templates);
  const rec = det.recognized, placed = det.placed;
  console.log(`\n== ${name} ${img.width}x${img.height}: ${rec.length} cards, ${Date.now() - t0} ms, card ${det.card ? Math.round(det.card.w) + 'x' + Math.round(det.card.h) : '?'}`);
  for (const c of rec) console.log(`  (${c.x},${c.y} ${c.w}x${c.h}) ${c.id} ${c.guess ? 'GUESS' : c.sure ? 'sure' : 'UNSURE'} ${c.confidence.toFixed(2)} on ${c.on?.toFixed(2)} shine ${c.shine?.toFixed(2)}  best: ${c.best.map((b) => b.id + ' ' + b.score.toFixed(2)).join(', ')}`);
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
