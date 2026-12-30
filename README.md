# Chess Reviewer

A web app for the iPhone Home Screen that imports your finished chess.com games so you can review them. It has no
backend and no accounts: your games are stored only on your device.

**Status:** Stage 1 of 5 (import). Engine analysis, move labels, the review screen and training are still to come.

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

Added in Stage 3, all in one config file. This section will point to it.

## Where things are

- `src/lib/`: import logic with no UI (API client, archive search, PGN and link parsing), with tests beside it
- `src/db/`: IndexedDB storage
- `src/screens/`, `src/components/`: the interface
- `e2e/`: WebKit tests

## Licences

The build writes the licences of all bundled libraries to `third-party-licenses.md`. The chess pieces come with
react-chessboard and are Colin M.L. Burnett's set from Wikimedia Commons.

This project is not affiliated with chess.com.
