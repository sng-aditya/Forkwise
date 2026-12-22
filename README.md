# Forkwise

For shared games, setup and deployment, see [Online play](ONLINE_PLAY.md).

# Grandmaster Chess — Stockfish 19 Analysis Platform

A responsive, local-first chess analysis and playing platform powered by **Stockfish 19 NNUE (WASM)** and `chess.js`. Local play runs in the browser. Shared games use the included game service and Netlify deployment configuration.

## Features

- **Play Modes**:
  - **vs Computer (Stockfish 19)**: Adjustable strength (400–2850 Elo), choose White/Black/Random, Undo/Redo, Hints, and optional time controls (`Unlimited`, `1+0`, `3+2`, `10+0`, `30+0`).
  - **Pass & Play**: Local 2-player mode with optional auto-flip board, draw offers, takebacks, and clocks.
- **Full Analysis & Game Review**:
  - Runs **Stockfish 19 Full NNUE WASM** (`stockfish-19-single.wasm`) in a Web Worker, with automatic fallback to **Stockfish 19 Lite** (`stockfish-19-lite-single.wasm`) on constrained devices.
  - Stabilized evaluation bar (ignores shallow `< 8` ply spikes) and interactive Evaluation Graph.
  - **Configurable Classification Rules Engine**: Rates every move into **Brilliant (`!!`)**, **Great (`!`)**, **Best (`★`)**, **Excellent (`✓`)**, **Good (`○`)**, **Book (`📖`)**, **Inaccuracy (`?!`)**, **Mistake (`?`)**, **Miss (`✕`)**, and **Blunder (`??`)** with markers displayed directly on pieces.
  - Live MultiPV candidate lines with depth/nodes telemetry, Start/Stop controls, and an LRU position cache.
  - **Variation Explorer**: Test alternative lines without overwriting your imported mainline, then return to the mainline with one click.
- **Game Report & Library**:
  - White & Black accuracy %, ACPL, estimated Elo performance, **Opening / Middlegame / Endgame** phase breakdown, and key critical moments.
  - Import single or multi-game PGN files, search/filter saved games, reopen/re-analyze, and export annotated PGNs.
  - Local accounts (register/sign-in) and Guest Analysis Mode persisted in `localStorage`.
- **UI, Animations & Audio**:
  - Smooth 60fps gliding piece animations (`translate3d`).
  - 4 board themes (`Classic Wood`, `Tournament Green`, `Midnight Slate`, `Deep Ocean`) and 4 piece styles (`Neo Modern`, `Classic Wood`, `Crystal Glass`, `Nordic Minimal`).
  - Crisp, bassy synthesized wood-clash Web Audio sound effects.
  - Right-click drag to draw tactical arrows, Zen Focus Mode, and ECO opening recognition.

## Keyboard Shortcuts

- `←` / `→` — Step backward / forward through moves
- `F` — Flip the board

## Scripts

```bash
npm install
npm run dev      # Start local dev server
npm run build    # TypeScript check + production Vite build
npm run preview  # Preview production build
```

## Notes

- All engine binaries live in `public/stockfish/`:
  - `stockfish-19-single.js` / `.wasm` (~99 MB, full NNUE — default)
  - `stockfish-19-lite-single.js` / `.wasm` (~1.85 MB, automatic fallback)
- User accounts, preferences, and saved games are stored locally in browser `localStorage` via `src/services/storage.ts`.
