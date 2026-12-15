# בניית עיר – City-building puzzle checker

An iPhone web app (Hebrew, add to home screen) for the "תרגיל בניית עיר" game:
players arrange 14 picture cards into a city in 15 minutes so that every clue holds.
The app reads a photo of the arrangement and shows which clues pass, which fail,
and how close the city is to the nearest correct city. The clues allow 8 different cities on
purpose, so players can find their own solution. One of them is the best city: the sheet's
extra task asks for the shortest walk from the park to the beach (over sites only), and only
city 3 has a 2-step walk. The result says "best city" for it and "good city" for the other 7,
with the player's own walk as a hint.

Everything runs on the phone and is free: no paid AI, hosted on GitHub Pages.

App: https://guywaks1.github.io/building-a-city/ (deployed from `main`)

## Running it

```
npm install
npm run dev       # local development
npm run build     # production build into dist/
npm test          # rules tests + full search (about 30 s)
npm run solve     # list how many layouts pass every clue
npm run readings  # check other ways players might read the clues
npm run photos    # read the real photos in photos/ and score them (see below)
```

## Cloudflare (second free address)

The same app is also deployed by Cloudflare (Workers with static assets, free plan), straight from
this repo. `wrangler.jsonc` tells Cloudflare to serve the built `dist/` folder.

Cloudflare dashboard → **Workers & Pages** → **Create** → **Import a repository** →
`GuyWaks1/building-a-city`, then:

- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- Advanced settings → Path: `/`
- Advanced settings → build variable `BASE_PATH` = `/` (the app lives at the site root there)

The app is then at `https://building-a-city.<your-subdomain>.workers.dev`, and every push to
`main` redeploys it, the same as GitHub Pages. (GitHub's app settings must allow Cloudflare to see
this repo.)

`.node-version` pins Node 22 for the build; `public/_headers` makes sure phones always pick up a
new version of the app (the page and service worker are never cached).

## Folders

- `CLAUDE.md` – notes for Claude Code: the owner's way of working, where things stand, what was tried.
- `src/` – the React app (Hebrew, right-to-left, installable on the iPhone home screen).
- `src/game/rules.js` – the game rules and the 18 clues as code, shared by the app and the tools.
- `src/game/answer.js` – the 8 correct cities (the game sheet's own answer first), and the best one
  (`BEST_INDEX`, shortest park–beach walk).
- `public/icon.svg` – the app icon; all home-screen icon sizes are generated from it on build.
- `tools/solve.js` – a search that finds every layout satisfying all clues (currently 8).
- `tools/readings.js` – an independent second solver. It must find exactly the 8 cities in
  `answer.js`, and the sheet's answer must hold under every reasonable way a player might read
  the sentences; it prints how many cities each reading allows (exit code 1 if a check fails).
- `tools/tighten.js` – tries candidate extra clues against the layouts the clues allow.
- `tools/photos.js` – runs the photo reader on every picture in `photos/` (real photos, kept out of
  git) and writes `photos/out/` with the cards outlined. With `photos/truth.json`
  (`{ "photo.jpg": { "mall": [x, y], ... } }`, card centres with the photo's longer side at 800 px)
  it also counts how many cards were read right.
- `src/vision/cards.onnx` – the card model (a small MobileNetV3, 6 MB): it names each place the
  picture search finds. The photo screen downloads it, with its runtime (onnxruntime-web), the first
  time a photo is read and keeps it for offline use; without it, the picture search reads alone.
- `training/` – how the card model is made (Python + PyTorch, free): `boxes.mjs` cuts out where each
  card lies in the real photos, `train.py` trains the model on those and on made-up shiny, pale and
  turned cards, `score.mjs` scores the whole reader on photos each model never saw.
- `tests/` – Vitest tests, run on every pull request.
