// Browser helpers: photo -> smaller ImageData for the reader, the card pictures as search templates,
// and drawing what was found.
import { CARD_IMAGES, ROAD_IMAGE } from '../game/cards.js';
import { TILE_INFO } from '../game/board.js';
import { cardTemplates } from './find.js';


// Loads an image URL and scales it so the longer side is at most maxSide (detection doesn't need
// the full 12 MP and runs much faster on a smaller image).
export function loadImageData(url, maxSide = 800) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingQuality = 'high'; // average the pixels, so fine detail doesn't turn into noise
      ctx.drawImage(img, 0, 0, w, h);
      resolve({ image: ctx.getImageData(0, 0, w, h), canvas });
    };
    img.onerror = () => reject(new Error('image failed to load'));
    img.src = url;
  });
}

// Search templates of the 14 card pictures and the main-road card, made once and kept for the
// session. (Players often put the road card down too; knowing it stops it being taken for another card.)
let templatesPromise = null;
export function loadTemplates() {
  templatesPromise ??= Promise.all(
    Object.entries({ ...CARD_IMAGES, road: ROAD_IMAGE }).map(([id, url]) => loadImageData(url, 400).then(({ image }) => [id, image])),
  ).then((list) => cardTemplates(Object.fromEntries(list))).catch((e) => { templatesPromise = null; throw e; });
  return templatesPromise;
}

// Draws the photo (or the mask: what looks like card rather than floor) with an outline around
// each card found and its name (green = sure, orange = please check; a guess for a card that
// couldn't be read clearly gets a dashed outline and a question mark). The road
// card is labelled "כביש" (it is recognised but not placed on the board).
export function drawDetection(canvas, image, result, { showMask = false } = {}) {
  const { width: W, height: H } = image;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (showMask) {
    const out = ctx.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const v = result.mask[i] ? 255 : 30;
      out.data[i * 4] = v; out.data[i * 4 + 1] = v; out.data[i * 4 + 2] = v; out.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(out, 0, 0);
  } else {
    ctx.putImageData(image, 0, 0);
  }
  const lw = Math.max(2, Math.round(Math.min(W, H) / 200));
  ctx.lineWidth = lw;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  result.recognized.forEach((c, i) => {
    const colour = !c.id ? '#ff2d55' : c.sure ? '#1f9d55' : '#f08a00';
    ctx.strokeStyle = colour;
    ctx.setLineDash(c.guess ? [lw * 3, lw * 2] : []);
    ctx.strokeRect(c.x + lw / 2, c.y + lw / 2, c.w - lw, c.h - lw);
    ctx.setLineDash([]);
    const name = c.id ? (TILE_INFO[c.id]?.short ?? 'כביש') : String(i + 1);
    const label = c.guess ? name + '?' : name;
    const size = Math.max(11, Math.min(c.h / 4.5, c.w / (label.length * 0.62)));
    ctx.font = `600 ${Math.round(size)}px system-ui, sans-serif`;
    ctx.direction = 'rtl';
    const tw = ctx.measureText(label).width + size * 0.8;
    ctx.fillStyle = colour;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(c.cx - tw / 2, c.cy - size * 0.75, tw, size * 1.5, size * 0.5);
    else ctx.rect(c.cx - tw / 2, c.cy - size * 0.75, tw, size * 1.5); // iOS 15 and older
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(label, c.cx, c.cy + 1);
  });
}
