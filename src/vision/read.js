// Photo -> cards -> board, the whole way. Shared by the app, the tests and tools/photos.js.
import { detectCards, onPaper } from './detect.js';
import { findCards, onCard } from './find.js';
import { placeOnGrid } from './grid.js';
import { guessRest } from './guess.js';

// img: ImageData-like (longer side about 800 px). templates: cardTemplates(pictures).
// Returns { recognized, placed, mask, card, size, det } (mask and card: what looks like card, and the
// usual card size, from detectCards; they guide the search and the debug view; det: all of detectCards).
export function readPhoto(img, templates) {
  const det = detectCards(img);
  // card or glare: a washed-out card is not floor
  const seen = det.bright ? det.mask.map((v, i) => v | det.bright[i]) : det.mask;
  let size = det.card ? Math.sqrt(det.card.w * det.card.h) : null;
  let recognized = findCards(img, templates, { size, mask: seen });
  // The size from detectCards can be far off (a sheet of paper or a big patch of glare looks like
  // one huge card). The cards that matched clearly show the real size: if it differs, search again
  // at that size, and keep whichever reading matched better.
  for (let i = 0; i < 2; i++) {
    const real = typicalSize(recognized);
    if (!real || (size && Math.abs(Math.log(real / size)) < 0.12)) break;
    const again = findCards(img, templates, { size: real, mask: seen, sizes: [0.9, 1, 1.1] });
    if (quality(again) <= quality(recognized)) break;
    recognized = again;
    size = real;
  }
  // a card matched much smaller than its print (a patch inside a bigger card, e.g. part of city hall
  // taken for the bus stop) is not sure. Only too small counts: a print may well be bigger.
  const typical = typicalSize(recognized);
  if (typical) for (const c of recognized) {
    if (c.sure && c.id && c.id !== 'road' && Math.sqrt(c.w * c.h) / typical / (SMALL_PRINT[c.id] ?? 1) < 0.82) c.sure = false;
  }
  // an unsure card lying mostly on floor is more likely a patch of floor that looks a little like
  // it (the pale synagogue looks like light wood), and one on the rules sheet a look-alike in the
  // text: it goes back to the missing cards, so the guess can try it in the city
  const kept = recognized.filter((c) => c.sure || ((c.on === undefined || c.on >= 0.5) && !onPaper(det, c)));
  if (kept.length < recognized.length) recognized = Object.assign(kept, { cands: recognized.cands });
  // cards still missing: a clever guess for each card-shaped spot that is left over
  const guessed = guessRest(img, templates, recognized, det, seen, size ?? typicalSize(recognized));
  if (guessed.length) recognized = Object.assign([...recognized, ...guessed], { cands: recognized.cands });
  // how much of each card is washed out by glare (the photo screen suggests another angle when
  // the cards it couldn't read are shiny)
  if (det.bright) for (const c of recognized) c.shine = onCard(det.bright, img.width, c);
  const placed = placeOnGrid(recognized);
  return { recognized, placed, mask: det.mask, card: det.card, size, det };
}

// Cards printed smaller than the usual card (square root of the area), measured on the real photos.
const SMALL_PRINT = { school: 0.85, synagogue: 0.82 };

// the usual size (square root of the area) of the cards that matched clearly, if there are a few
export function typicalSize(cards) {
  const s = cards.filter((c) => c.id !== 'road' && c.score >= 0.7).map((c) => Math.sqrt(c.w * c.h)).sort((a, b) => a - b);
  return s.length >= 3 ? s[s.length >> 1] : null;
}

// how good a reading is: sure cards count most, then how well they match
const quality = (cards) => cards.reduce((q, c) => q + (c.sure ? 1 : 0.3) * c.score, 0);
