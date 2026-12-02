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
```

## Cloudflare Pages (second free address)

The same app can also be served by Cloudflare Pages (free plan), straight from this repo:

1. Cloudflare dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** →
   choose `GuyWaks1/building-a-city`.
2. Build settings:
   - Production branch: `main`
   - Framework preset: `None`
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variable: `BASE_PATH` = `/` (Cloudflare serves the app at the site root)
3. **Save and Deploy.** The app is then at `https://<project-name>.pages.dev`, and every push to
   `main` redeploys it, the same as GitHub Pages.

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
- `tests/` – Vitest tests, run on every pull request.
