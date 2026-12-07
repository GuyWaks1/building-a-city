# בניית עיר – City-building puzzle checker

An iPhone web app (Hebrew, add to home screen) for the "תרגיל בניית עיר" game:
players arrange 14 picture cards into a city in 15 minutes so that every clue holds.
The app reads a photo of the arrangement and shows which clues pass, which fail,
and how close the city is to the correct answer.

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

- `src/` – the React app (Hebrew, right-to-left, installable on the iPhone home screen).
- `src/game/rules.js` – the game rules and the 15 clues as code, shared by the app and the tools.
- `src/game/answer.js` – the one correct city.
- `public/icon.svg` – the app icon; all home-screen icon sizes are generated from it on build.
- `tools/solve.js` – a search that finds every layout satisfying all clues (currently exactly one).
- `tools/readings.js` – an independent second solver. It checks that every reasonable way a
  player might read the sentences still gives exactly that one answer (exit code 1 if not).
- `tools/tighten.js` – tries candidate extra clues against the layouts the clues allow.
- `tools/photos.js` – runs the photo reader on every picture in `photos/` (real photos, kept out of
  git) and writes `photos/out/` with the cards outlined. With `photos/truth.json`
  (`{ "photo.jpg": { "mall": [x, y], ... } }`, card centres with the photo's longer side at 800 px)
  it also counts how many cards were read right.
- `tests/` – Vitest tests, run on every pull request.
