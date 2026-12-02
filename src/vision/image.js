// Browser helpers: photo -> smaller ImageData for the detector, and drawing the debug view.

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
      ctx.drawImage(img, 0, 0, w, h);
      resolve({ image: ctx.getImageData(0, 0, w, h), canvas });
    };
    img.onerror = () => reject(new Error('image failed to load'));
    img.src = url;
  });
}

// Draws the photo (or the foreground mask) with a numbered outline around each card found.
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
  ctx.font = `600 ${Math.max(12, Math.round(Math.min(W, H) / 28))}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  result.cards.forEach((c, i) => {
    ctx.strokeStyle = '#ff2d55';
    ctx.strokeRect(c.x + lw / 2, c.y + lw / 2, c.w - lw, c.h - lw);
    const r = Math.max(10, Math.min(c.w, c.h) / 5);
    ctx.fillStyle = '#ff2d55';
    ctx.beginPath(); ctx.arc(c.cx, c.cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(String(i + 1), c.cx, c.cy + 1);
  });
}
