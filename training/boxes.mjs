// Writes training/data/boxes.json: for every card in photos/truth.json, the box to cut it out of
// the photo (shrunk to 800 px like the app does), for training the card model (training/train.py).
// Where the reader found the card, its box (size, turn) is used; otherwise a box of the usual card
// size for that photo. Usage: node training/boxes.mjs
import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { fileURLToPath } from 'node:url';
import { cardTemplates } from '../src/vision/find.js';
import { readPhoto, typicalSize } from '../src/vision/read.js';
import { TILE_IDS } from '../src/game/board.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const decode = (f) => { const r = jpeg.decode(fs.readFileSync(f), { useTArray: true }); return { data: r.data, width: r.width, height: r.height }; };
function shrink(img, maxSide = 800) {
  const s = Math.min(1, maxSide / Math.max(img.width, img.height));
  if (s === 1) return img;
  const w = Math.round(img.width * s), h = Math.round(img.height * s), data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = Math.floor(y / s); yy < Math.max(Math.floor(y / s) + 1, Math.floor((y + 1) / s)); yy++) {
      for (let xx = Math.floor(x / s); xx < Math.max(Math.floor(x / s) + 1, Math.floor((x + 1) / s)); xx++) {
        const p = (Math.min(img.height - 1, yy) * img.width + Math.min(img.width - 1, xx)) * 4;
        r += img.data[p]; g += img.data[p + 1]; b += img.data[p + 2]; n++;
      }
    }
    data.set([r / n, g / n, b / n, 255], (y * w + x) * 4);
  }
  return { data, width: w, height: h };
}

const pics = Object.fromEntries([...TILE_IDS, 'road'].map((id) => [id, decode(path.join(root, 'public/cards', id + '.jpg'))]));
const templates = cardTemplates(pics);
const truth = JSON.parse(fs.readFileSync(path.join(root, 'photos/truth.json'), 'utf8'));
const out = {};
fs.mkdirSync(path.join(root, 'training/data/photos'), { recursive: true });
for (const name of Object.keys(truth).filter((k) => k !== '_')) {
  const img = shrink(decode(path.join(root, 'photos', name)));
  // the photo as the app sees it, for the Python side
  fs.writeFileSync(path.join(root, 'training/data/photos', name), jpeg.encode({ data: Buffer.from(img.data), width: img.width, height: img.height }, 95).data);
  const res = readPhoto(img, templates);
  const rec = res.recognized, typ = typicalSize(rec) ?? res.size ?? 80;
  const cards = [];
  for (const [id, [x, y]] of Object.entries(truth[name])) {
    const near = rec.filter((c) => Math.hypot(c.cx - x, c.cy - y) < 28).sort((a, b) => Math.hypot(a.cx - x, a.cy - y) - Math.hypot(b.cx - x, b.cy - y))[0];
    const a = pics[id].width / pics[id].height;
    const box = near ? { cx: near.cx, cy: near.cy, w: near.w, h: near.h, tilt: near.tilt ?? 0, found: near.id === id }
      : { cx: x, cy: y, w: typ * Math.sqrt(a), h: typ / Math.sqrt(a), tilt: 0, found: false };
    // the app's own reading at this card, to compare with
    cards.push({ id, ...box, app: near?.id ?? null, appSure: !!(near?.sure && !near?.guess) });
  }
  out[name] = { width: img.width, height: img.height, typical: typ, cards };
  console.log(name, cards.length, 'cards');
}
fs.writeFileSync(path.join(root, 'training/data/boxes.json'), JSON.stringify(out, null, 1));
