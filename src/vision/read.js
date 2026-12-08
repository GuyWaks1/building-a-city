// Photo -> cards -> board, the whole way. Shared by the app, the tests and tools/photos.js.
import { detectCards } from './detect.js';
import { findCards } from './find.js';
import { placeOnGrid } from './grid.js';

// img: ImageData-like (longer side about 800 px). templates: cardTemplates(pictures).
// Returns { recognized, placed, mask, card } (mask and card: what looks like card, and the usual
// card size, from detectCards; they guide the search and the debug view).
export function readPhoto(img, templates) {
  const det = detectCards(img);
  const size = det.card ? Math.sqrt(det.card.w * det.card.h) : null;
  const recognized = findCards(img, templates, { size, mask: det.mask });
  const placed = placeOnGrid(recognized);
  return { recognized, placed, mask: det.mask, card: det.card };
}
