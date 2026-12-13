// End-to-end score of the model reader (src/vision/model.js) on the real photos: each photo is read
// with a model that never saw it in training (training/out/<fold>.onnx, the photos each fold kept
// aside are in FOLDS), from the places the picture search finds by itself. Prints, per photo and in
// total, cards right and cards shown sure but wrong, for the model reader and the current reader.
// Usage: node training/score.mjs [--model name] [--size 192] [--views 2] [--suffix _small] [--browser]
//   --browser: read the photos shrunk by the browser, as on the phone (training/data/browser)
//   --model: that one model for every photo (not an honest score for the photos it trained on);
//   --suffix: use the fold models <fold><suffix>.onnx
import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import * as ort from 'onnxruntime-web';
import { fileURLToPath } from 'node:url';
import { cardTemplates } from '../src/vision/find.js';
import { readPhoto } from '../src/vision/read.js';
import { readPhotoWithModel } from '../src/vision/model.js';
import { TILE_IDS } from '../src/game/board.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FOLDS = {
  fold1: [4, 11, 14, 17, 21, 22, 24, 28, 32],
  fold2: [1, 5, 9, 12, 18, 23, 25, 29, 33],
  fold3: [2, 6, 10, 13, 19, 20, 26, 30, 34],
  fold4: [3, 7, 8, 15, 16, 27, 31],
};
for (const f in FOLDS) FOLDS[f] = FOLDS[f].map((n) => `real-${n}.jpg`);
const decode = (f) => { const r = jpeg.decode(fs.readFileSync(f), { useTArray: true }); return { data: r.data, width: r.width, height: r.height }; };
const templates = cardTemplates(Object.fromEntries([...TILE_IDS, 'road'].map((id) => [id, decode(path.join(root, 'public/cards', id + '.jpg'))])));
// a photo as the browser shrank it: raw RGBA, real-N.<w>x<h>.rgba
function browserPhoto(name) {
  const dir = path.join(root, 'training/data/browser');
  const f = fs.readdirSync(dir).find((x) => x.startsWith(name.slice(0, -4) + '.') && x.endsWith('.rgba'));
  const [width, height] = f.split('.')[1].split('x').map(Number);
  return { data: new Uint8ClampedArray(fs.readFileSync(path.join(dir, f))), width, height };
}
const truth = JSON.parse(fs.readFileSync(path.join(root, 'photos/truth.json'), 'utf8'));
ort.env.wasm.numThreads = 1;
const sessions = {};
const session = async (name) => (sessions[name] ??= await ort.InferenceSession.create(fs.readFileSync(path.join(root, 'training/out', name + '.onnx'))));

function score(rec, t) {
  const ok = (c) => t[c.id] && Math.hypot(c.cx - t[c.id][0], c.cy - t[c.id][1]) < 28;
  let right = 0;
  const miss = [];
  for (const [id, [x, y]] of Object.entries(t)) {
    const near = rec.filter((c) => Math.hypot(c.cx - x, c.cy - y) < 28).sort((a, b) => Math.hypot(a.cx - x, a.cy - y) - Math.hypot(b.cx - x, b.cy - y))[0];
    if (near?.id === id) right++; else miss.push(`${id}->${near?.id ?? '-'}`);
  }
  return { right, green: rec.filter((c) => c.sure && c.id && !ok(c)).map((c) => c.id), miss };
}

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const one = arg('model'), suffix = arg('suffix', ''), opts = { size: +arg('size', 192), views: +arg('views', 2) };
const tot = { n: 0, app: 0, model: 0, appGreen: 0, modelGreen: 0 };
let ms = 0, photos = 0;
for (const name of Object.keys(truth).filter((k) => k !== '_').sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)))) {
  // photos no fold kept aside were never used in training: any fold's model is fair for them
  let fold = one ?? Object.keys(FOLDS).find((f) => FOLDS[f].includes(name)) ?? 'fold1';
  if (!one) fold += suffix;
  const img = process.argv.includes('--browser') ? browserPhoto(name) : decode(path.join(root, 'training/data/photos', name)); // 800 px, as the app sees it
  const t = truth[name], n = Object.keys(t).length;
  const a = score(readPhoto(img, templates).recognized, t);
  const t0 = Date.now();
  const res = await readPhotoWithModel(img, templates, await session(fold), ort, opts);
  ms += Date.now() - t0;
  photos++;
  const m = score(res.recognized, t);
  tot.n += n; tot.app += a.right; tot.model += m.right; tot.appGreen += a.green.length; tot.modelGreen += m.green.length;
  console.log(`${name.padEnd(12)} app ${a.right}/${n}${a.green.length ? ' green-wrong ' + a.green : ''}  |  model ${m.right}/${n}${m.green.length ? ' green-wrong ' + m.green : ''}  (${res.spots} places)  ${m.miss.join(' ')}`);
}
console.log(`TOTAL app ${tot.app}/${tot.n} (green-wrong ${tot.appGreen})  model ${tot.model}/${tot.n} (green-wrong ${tot.modelGreen})  model reader ${Math.round(ms / photos)} ms per photo`);
