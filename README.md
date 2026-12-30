# Chess Reviewer

A web app for the iPhone Home Screen that imports your finished chess.com games so you can review them. It has no
backend and no accounts: your games are stored only on your device.

**Status:** Stage 4 of 5 (import, engine analysis, move labels and the review screen). Training is still to come.

## Setup

Requires [Bun](https://bun.sh) 1.4 or later. Node is not needed.

```
bun install
bun run dev
```

| Command | What it does |
| --- | --- |
| `bun run typecheck` | Strict TypeScript check |
| `bun run test` | Unit tests (Vitest) |
| `bun run build` | Production build in `dist/` |
| `bun run e2e` | Builds, then tests in iPhone-sized WebKit (Playwright) |
| `bun run licenses` | Lists every dependency's licence and finds incomplete packages |
| `bun scripts/make-icons.ts` | Redraws the PNG icons from `public/favicon.svg` |

Before the first `e2e` run, install the browser: `bun --bun node_modules/playwright-core/cli.js install webkit`

To also test against the real chess.com API, set `LIVE_USERNAME` to a chess.com username before running `e2e`.

### "Cannot find module" on Windows with OneDrive

Bun shares package files between projects using hard links. If one of those projects is inside OneDrive, OneDrive can
turn the files into placeholders, and Bun then installs empty folders without an error. `bun run licenses` detects
this. To fix it, clear the cache and reinstall with real copies:

```
bun pm cache rm
bun install --force --backend=copyfile
```

Keeping the project outside OneDrive avoids the problem.

## Deployment

`.github/workflows/deploy.yml` tests, builds and publishes to GitHub Pages on every push to `main`.

1. Create a GitHub repository and push `main`.
2. In the repository, open Settings > Pages and set Source to **GitHub Actions**.
3. Run the workflow again if the first run came before step 2.

All asset paths are relative, so the same build works at a domain root and under `/<repo>/`.

On the iPhone, open the site in Safari, tap Share > Add to Home Screen, and use it from there. iOS keeps the installed
app's data separate from the Safari tab.

## Label thresholds

All in [`src/config/labels.ts`](src/config/labels.ts), with a comment on each. Labels are worked out from the saved
analysis each time a game is opened, so a change also applies to games you have already reviewed. Run `bun run test`
after changing one: the tests describe what the current values are meant to do.

Accuracy is the plain average of each move's accuracy. It is an estimate and reads higher than chess.com's figure
(about 14 points on average over 8 games compared).

The opening book is `src/data/openings.json`, built from
[lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0) by `bun scripts/build-openings.ts`.
Every position on the way to a named opening counts as book, unless the move loses more than `book.maxLoss`, so that
opening blunders still show up.

## Explanations

The sentence under a mistake is built only from things that can be checked: a mate score, a stalemate, a fork that the
engine's line really cashes in, a piece that cannot be recaptured, or material counted at a quiet position in the line.
If none applies, the app says so and offers the lines. The limits are in
[`src/config/review.ts`](src/config/review.ts) and the rules in `src/review/explain.ts`.

## Where things are

- `src/lib/`: import logic with no UI (API client, archive search, PGN and link parsing), with tests beside it
- `src/engine/`: Stockfish worker, UCI parsing, and the review runner that saves after every position
- `src/config/engine.ts`: time per position for Fast, Normal and Deep, and other engine options
- `src/labels/`: win chances, exchange evaluation, move labels and accuracy, all pure functions
- `src/review/`: engine lines, explanations and the game summary, all pure functions
- `src/db/`: IndexedDB storage
- `src/screens/`, `src/components/`: the interface
- `e2e/`: WebKit tests

## Licences

This project is licensed under the [GNU GPL v3 or later](LICENSE).

It includes Stockfish.js 19.0.2 (lite, single-threaded), unmodified, under GPLv3. Its source is at
<https://github.com/nmrugg/stockfish.js/tree/v19.0.2>. If you publish a changed version of this app, you must also
publish its source under the GPL. If you update the engine, update that link here and in `SettingsScreen.tsx`.

The build writes the licences of all bundled libraries to `third-party-licenses.txt`. The chess pieces come with
react-chessboard and are Colin M.L. Burnett's set from Wikimedia Commons.

This project is not affiliated with chess.com.
