# Notes for Claude (read first)

This file is for Claude Code on any computer. It holds what isn't obvious from the code: what the
project is for, how the owner wants to work, where things stand, and what was already tried.
`README.md` covers commands and folders.

## The project

A free iPhone web app (React PWA, Hebrew, right to left) for the owner's puzzle game
"תרגיל בניית עיר". Players lay 14 picture cards (plus a main-road card) into a city so that 18
written clues hold. Then they photograph it, or build it on the board in the app, and the app
says which clues hold.

- Live: https://guywaks1.github.io/building-a-city/ (GitHub Pages) and
  https://building-a-city.guywaks2.workers.dev (Cloudflare Workers; the owner's phone uses this
  one as a home-screen app). Both redeploy on every push to `main`.
- **The game:** 18 clues and the general note are in `src/game/rules.js`, worded exactly as on the
  paper sheet. They allow 8 correct cities on purpose (`src/game/answer.js`; `npm run readings`
  checks this).
- **Extra task (December 2026):** the shortest walk from the park to the beach, counted over sites
  only. Only city 3 (`BEST_INDEX`, 2 steps) has it, so it is the "best city". The other 7 are
  "good cities", and the result shows their walk as a hint.
- **Reflection questions** about the hard clues ("why did you put X there?") are asked on paper
  after the game. The owner does **not** want them in the app.
- The game is planned as 10–15 minutes.

## How the owner works (follow these)

- **Everything free:** no paid APIs, no paid hosting. Free open-source downloads are fine.
- **Language:** all UI text is in Hebrew. The clues keep their original Hebrew wording. Talk to
  the owner in simple, plain English.
- **Branches and merging:** one branch and one pull request per step (`phase-N/short-name`).
  Never commit straight to `main`. **Merge only when the owner says so**, after CI passes.
- **Plans:** when the owner asks for a plan first, use plan mode and wait for approval.
- **Commits:** author `GuyWaks1 <279474956+GuyWaks1@users.noreply.github.com>`. Never put the
  owner's real email in commits, PRs or anything sent outside.
- **Private photos:** the owner's photos never go to GitHub. `photos/`, `training/data/` and
  `training/out/` are gitignored, and the repo is public.
- **Check before saying done:** run `npm test` and `npm run build`, and look at UI changes in the
  browser preview (`.claude/launch.json` runs `vite preview` on port 4173).
- **Phone shows an old version:** if the owner's phone shows a different result from your test,
  first suspect a stale copy of the app. The PWA updates when the app is closed fully and
  reopened.

## How the photo reader works

`src/components/PhotoScreen.jsx` reads in two ways:

1. **Card model (main path).** `src/vision/cardModel.js` loads `src/vision/cards.onnx` with
   onnxruntime-web (wasm). The model and wasm are cached at run time, not precached.
   `src/vision/model.js` (`readPhotoWithModel`) gathers candidate places from the picture search
   and lets the model name each one. Each card goes to one place only.
2. **Picture search (fallback, and the source of the candidate places).** `src/vision/detect.js`
   finds card shapes, `src/vision/find.js` does template search, `src/vision/read.js` reads the
   photo (it tries a ladder of card sizes when few cards match), and `src/vision/guess.js`
   guesses cards nobody could read, marking them for checking.

`src/vision/grid.js` turns card centres into board squares, keeping cards in a straight row in
order. `src/vision/merge.js` joins a second photo taken from the side, to beat glare.

### Last measured scores

These come from 34 real photos, with each photo read by a model that never saw it:

| Reader | Computer | Phone-like (browser) |
|---|---|---|
| Model | 499/510 cards | 501/510 cards |
| Old picture search | 460/510 cards | — |

No site card was shown as sure ("green") and wrong. The final model, trained on all 34 photos,
reads in about 2 s per photo on a PC.

### Tried and dropped

Don't repeat these without a new idea:

- glare-masked matching;
- 30° turns in guesses;
- re-guessing far unsure cards;
- a "total-fit" guess;
- a ready-made DINOv2 model without training;
- sizing gap spots from the typical card size.

## Retraining the card model (only with the private photos)

Needs:
- the owner's photos in `photos/` and `photos/truth.json` (card centres at 800 px), which are not
  in git;
- Python 3 with PyTorch (`pip install -r training/requirements.txt`; CUDA build if there's an
  NVIDIA card).

On the original PC, the venv lives outside OneDrive at `C:/Users/Tamar/.city-ai/venv`.

1. `node training/boxes.mjs` writes `training/data/boxes.json`.
2. Train each fold for an honest score:
   `CARD_ARCH=mobilenet_v3_small CARD_SIZE=160 python training/train.py --test <fold photos> --out fold1_small`.
   The four folds are listed in `training/score.mjs`.
3. Score them with `node training/score.mjs --suffix _small --size 160 --views 1`, and add
   `--browser` for phone-like shrinking.
4. If it's better, train on all photos and copy the `.onnx` file to `src/vision/cards.onnx`.

**Phone-like copies of the photos.** `training/data/browser/*.rgba` hold the photos as the browser
shrinks them: raw RGBA from the app's own `loadImageData`, saved through a small local receiver.
Training uses them when they exist.

**New photos.** The owner sends new photos in chat. Save them as `photos/real-N.jpg`, add their
truth to `photos/truth.json` (draft it with the reader, then check it by eye), and add them to a
fold.

## Ideas not done yet

- Retrain when more photos come in.
- The mall/train case in real-32: two cards stacked close together.
- The Cloudflare preview-build logs can only be read in the Cloudflare dashboard.
