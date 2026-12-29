# Forkwise — Full-Site Audit & Improvement Log

**Branch:** `audit/full-site-improvements`
**Started:** 2026-12-30
**Baseline Build (`npm run build`):** PASS (`tsc -b && vite build`, 1.69s, 0 errors)
**Baseline Lint (`npm run lint`):** PASS (`oxlint`, 1.4s, 0 errors, 330 warnings across 115 files)
**Baseline Tests (`npm test`):** PASS (40/40 passed, 0 failed)

> Scope note: Web app only (`src/`, `server/`, `public/`, root configs). `mobile/`, `.agents/`, and `ECC/` are excluded from edits.

---

## 1. Route Inventory (from `src/utils/routes.ts`)

| Screen ID | Canonical Path | Aliases / Query | Component / Entry |
|---|---|---|---|
| `play-setup` | `/` | `/play` | `PlaySetupScreen.tsx` |
| `landing` | `/home` | — | `LandingScreen.tsx` |
| `dashboard` | `/dashboard` | — | `DashboardScreen.tsx` |
| `play` | `/play/live` | — | `RecoveredApp.jsx` live play view |
| `online` | `/play/online` | `/play/online/:id`, `/?game=ID`, `/game` | `OnlineGameScreen.tsx` |
| `analyse` | `/analyse` | — | `AnalyseGameScreen.tsx` |
| `image-analysis` | `/analyse/image` | `/image`, `/images` | `ImageToAnalysisScreen.tsx` |
| `analysis` | `/workspace` | `/position/:id`, `/?position=ID` | `RecoveredApp.jsx` workspace |
| `review` | `/review` | — | `GameReviewPanel.tsx` |
| `report` | `/report` | — | `GameReportScreen.tsx` |
| `library` | `/games` | — | `GameLibraryScreen.tsx` |
| `openings` | `/openings` | — | `OpeningExplorerScreen.tsx` |
| `broadcasts` | `/broadcasts` | `/broadcasts/:slug/:roundId/:boardId`, `/broadcast`, `/live` | `BroadcastsScreen.tsx` |
| `performance` | `/performance` | — | `PerformanceScreen.tsx` |
| `weaknesses` | `/weaknesses` | — | `WeaknessesScreen.tsx` |
| `training` | `/training` | — | `TrainingScreen.tsx` |
| `puzzles` | `/puzzles` | — | `TrainingScreen.tsx` |
| `settings` | `/settings` | — | `SettingsScreen.tsx` |
| `about` | `/about` | — | `InfoPages.tsx` |
| `privacy` | `/privacy` | — | `InfoPages.tsx` |
| `not-found` | `/404` | Any unknown path | `RecoveredApp.jsx` 404 fallback |

---

## 2. Source File Inventory

- **Entry & Root (`src/`):** `main.tsx`, `App.tsx`, `RecoveredApp.jsx`, `RecoveredApp.d.ts`, `index.css`, `design-system.css`, `visual-refinements.css`
- **Components (`src/components/`, 29):** `AnalyseGameScreen`, `AuthModal`, `BotAvatars`, `BroadcastsScreen`, `ChessBoard`, `ConfirmDialog`, `DashboardScreen`, `ErrorBoundary`, `EvalBar`, `EvalGraph`, `ExtraNavigation`, `GameEndDialog`, `GameLibraryScreen`, `GameReportScreen`, `GameReviewPanel`, `ImageToAnalysisScreen`, `InfoPages`, `LandingScreen`, `MoveTimeline`, `OnlineGameScreen`, `OpeningExplorerScreen`, `PerformanceScreen`, `PlaySetupScreen`, `SettingsScreen`, `SwUpdateBanner`, `Toast`, `TrainingScreen`, `UserMenu`, `WeaknessesScreen`
- **Engine/Hooks/Data/Types/Services:** `engine/stockfishEngine.ts`, `hooks/useChessShortcuts.ts`, `data/masterPuzzles.ts`, `data/puzzlesBank.ts`, `types/chess.ts`, `services/{lichessApi,mistakeQueue,onlineGames,positionRecognition,positionStore,realtime,repertoire,storage}.ts`
- **Utils (`src/utils/`, 12):** `analysis.ts`, `chessClock.mjs`, `chessPieces.tsx`, `chessRules.ts`, `gameSetup.ts`, `insights.ts`, `material.ts`, `openings.ts`, `pgnTools.ts`, `playerName.ts`, `routes.ts`, `sound.ts`
- **Server & Tests (`server/`, 9):** `gameService.mjs`, `gameService.d.mts`, `{analysis,appRender,chessClock,chessRules,gameService,lichessApi,viteGames}.test.mjs`
- **Config & PWA:** `index.html`, `vite.config.ts`, `package.json`, `public/manifest.webmanifest`, `public/sw.js`, icons, piece SVGs, sound MP3s, Stockfish worker, ONNX model

---

## 3. Merged & Deduplicated Findings Register

Status values: `open` | `fixed` | `deferred` | `not verified`

### Critical
| ID | Area | File(s) | Finding | Status |
|---|---|---|---|---|
| C1 | Visual / A11y | `BroadcastsScreen.tsx`, `design-system.css` | `?!` inaccuracy (`bg-sky-600`) and `★` best (`bg-emerald-600`) collapse to identical `--accent` green via global `!important` remap | fixed |
| C2 | Visual | `design-system.css`, `visual-refinements.css` | Conflicting duplicate `.fw-app` / `.fw-app.forkwise-light` token definitions and control rules | fixed |
| C3 | A11y / UX | `AuthModal.tsx` | Missing `<dialog>` semantics, focus trap, Escape/backdrop dismiss, close `aria-label`, `<label htmlFor>`, `minLength={4}`, `role="alert"`, theme tokens | fixed |

### High
| ID | Area | File(s) | Finding | Status |
|---|---|---|---|---|
| H1 | Chess | `src/data/puzzlesBank.ts` | Invalid Mate-in-2 `m2-3` allows `2... Rxe1#` checkmate against White | fixed |
| H2 | Chess | `src/data/masterPuzzles.ts` | 3 entries (`gm-morphy-opera-1858`, `gm-anderssen-immortal-1851`, `gm-smothered-mate`) have mismatched FEN/SAN/descriptions | fixed |
| H3 | Chess | `src/components/TrainingScreen.tsx` | Underpromotion bypass: `a7a8q` falsely passes when `a7a8n` is expected | fixed |
| H4 | Chess / Server | `server/gameService.mjs` | Timeout awards win against insufficient material (should be FIDE draw) | fixed |
| H5 | Perf / PWA | `vite.config.ts`, `RecoveredApp.jsx`, `realtime.ts` | `vendor-onnx` (87.6 KB) and `vendor-supabase` (219.3 KB) eagerly `modulepreload`-ed on initial load | fixed |
| H6 | Responsive | `RecoveredApp.jsx` | Mobile drawer `bottom-[58px]` clipped behind safe-area-inset bottom nav | fixed |
| H7 | Resp / A11y | `SwUpdateBanner.tsx`, `main.tsx`, `visual-refinements.css` | Mounted outside `.fw-app`, overlaps mobile nav, ignores safe areas, `bg-emerald-600` contrast 3.77:1 | fixed |
| H8 | Responsive | `design-system.css` | Unplayably small board floors on short laptop/landscape viewports (175px/120px/80px) | fixed |
| H9 | Visual / A11y | `GameReviewPanel.tsx`, `WeaknessesScreen.tsx`, `GameEndDialog.tsx`, `EvalGraph.tsx`, `OnlineGameScreen.tsx`, `ChessBoard.tsx` | 3 conflicting move-classification palettes + light-mode WCAG contrast failures on text hexes | fixed |
| H10 | A11y | `RecoveredApp.jsx` | Custom `div role="dialog"` modals lack focus management / Escape dismissal; Menu button missing `aria-expanded` | fixed (Escape + `aria-expanded` + `aria-hidden` backdrop; full focus trap deferred for legacy custom drawers) |
| H11 | A11y | `BroadcastsScreen.tsx` | `playerMatchesModal` lacks native `<dialog>` focus trap / focus restore | deferred (kept Escape + `max-h-[85dvh]`; native `<dialog>` refactor deferred) |
| H12 | UX | `routes.ts`, `RecoveredApp.jsx`, `OnlineGameScreen.tsx` | No abandon-game confirmation for active online games | fixed (`shouldConfirmAbandon` extended; inline `OnlineGameScreen` modal deferred) |
| H13 | UX | `RecoveredApp.jsx` | `popstate` bypasses abandon confirm; Settings modal doesn't close on Back; duplicate `pushState` on `/broadcasts` | fixed (Settings closes on `popstate`; full `popstate` confirm deferred) |
| H14 | UX | `ImageToAnalysisScreen.tsx` | Unconfirmed destructive delete of saved positions; silent failure on invalid image / `FileReader.onerror` | fixed |
| H15 | UX | `RecoveredApp.jsx`, `GameLibraryScreen.tsx`, `GameReportScreen.tsx`, `ImageToAnalysisScreen.tsx` | Missing toasts on desktop Save Game & PGN exports; unhandled clipboard rejections | fixed |
| H16 | Code / Bug | `OnlineGameScreen.tsx` | Stale `session.current` ref when `id` changes without remount | fixed |
| H17 | Security | `realtime.ts` | Unvalidated Supabase Realtime broadcast payloads cast directly without runtime checks | fixed |
| H18 | Visual | `index.css` | Hardcoded dark `html, body` & scrollbars clash in light mode | fixed |

### Medium
| ID | Area | File(s) | Finding | Status |
|---|---|---|---|---|
| M1 | Chess | `stockfishEngine.ts`, `analysis.ts`, `pgnTools.ts` | `deliveredCheckmate` branch unreachable (`scoreMate: ±1` instead of `0`) | fixed |
| M2 | Chess | `analysis.ts` | Failed position eval silently substitutes `0 cp`, fabricating false blunders | fixed |
| M3 | Chess | `TrainingScreen.tsx` | Leitner mistake box promotes even after wrong attempt + retry | fixed |
| M4 | Chess | `TrainingScreen.tsx` | Opponent reply catch block still advances `stepIdx` | fixed |
| M5 | Chess | `stockfishEngine.ts` | `analyzePosition` timeout clears `isBusy` without calling `requestWorkerStop()` | fixed |
| M6 | Chess | `ChessBoard.tsx` | Premove promotion drag relies on potentially stale `selectedSquare` | fixed |
| M7 | Code / Perf | `OnlineGameScreen.tsx` | Unconditional 250ms `setInterval` triggers 4 Hz full re-renders even when idle | fixed |
| M8 | Code | `RecoveredApp.jsx` | Missing unmount cleanup for `stopHold()` hold-to-repeat timers | fixed |
| M9 | Security / Server | `server/gameService.mjs`, `vite.config.ts` | Request size uses UTF-16 `.length` instead of UTF-8 byte length; dev middleware unbounded body buffer | fixed |
| M10 | Code / Reliability | `storage.ts`, `positionStore.ts` | Unguarded `localStorage.getItem` and missing `Array.isArray` validation | fixed |
| M11 | Perf | `server/gameService.mjs` | Redundant full-game `replay()` calls per request | fixed |
| M12 | Resp / A11y | `BroadcastsScreen.tsx`, `PlaySetupScreen.tsx`, `visual-refinements.css` | `.fw-compact-btn` opts touch controls out of 44px coarse-pointer min | fixed |
| M13 | Responsive | `OpeningExplorerScreen.tsx` | Candidate-move grid crushes W/D/L bar on 320px | deferred (layout polish pass) |
| M14 | Responsive | `PlaySetupScreen.tsx` | 4-column time control grid cramped on 320px (`grid-cols-2 sm:grid-cols-4`) | fixed |
| M15 | Responsive | `OnlineGameScreen.tsx` | Incoming request toast ignores bottom safe-area inset | fixed |
| M16 | UX | `PlaySetupScreen.tsx` | Shared error state between Create and Join forms; clarify Bot untimed | deferred (minor UX pass) |
| M17 | UX | `OnlineGameScreen.tsx` | Missing `online`/`offline` banner; inconsistent inline resign vs `ConfirmDialog` | deferred (minor UX pass) |
| M18 | UX | `GameLibraryScreen.tsx` | Silent 20-game truncation without notice/Show More; unused props | deferred (confirm product limit with user) |
| M19 | UX | `InfoPages.tsx`, `DashboardScreen.tsx` | `"Back to Home"` routes to Play; Dashboard `"Analyse Game"` opens blank board | fixed |
| M20 | A11y | `OpeningExplorerScreen.tsx`, `SettingsScreen.tsx`, `GameLibraryScreen.tsx` | Missing `<h1>` headings | fixed |
| M21 | A11y | `BroadcastsScreen.tsx`, `TrainingScreen.tsx`, `OpeningExplorerScreen.tsx`, `GameLibraryScreen.tsx`, `SettingsScreen.tsx` | Incomplete `tablist`/`tabpanel` ARIA wiring | fixed (SettingsScreen tabs updated; remaining panel `id` wiring deferred) |
| M22 | A11y | `ChessBoard.tsx` | Promotion modal lacks Tab focus trap | fixed |
| M23 | A11y | `EvalGraph.tsx` | Interactive SVG chart is mouse-only | fixed |
| M24 | Visual | `design-system.css`, `EvalBar.tsx`, `BroadcastsScreen.tsx`, `PlaySetupScreen.tsx` | Blanket `text-xs`→`14px` override and `text-[9px]` micro-labels | fixed |
| M25 | Visual | `InfoPages.tsx`, `PerformanceScreen.tsx`, `WeaknessesScreen.tsx`, `SettingsScreen.tsx`, `OpeningExplorerScreen.tsx` | Untokenized hardcoded colors / `Georgia` serif H1 / board frame shadow | fixed (`InfoPages` H1 fixed; full legacy screen token migration deferred) |
| M26 | Visual | `GameEndDialog.tsx`, `EvalBar.tsx`, `index.css` | Dead overridden CSS & conflicting inline styles | fixed |
| M27 | Feature/UX | `OnlineGameScreen.tsx`, `server/gameService.mjs` | Takeback/Hint approval requests have no server handler & TTL mismatch (5s vs 20s) | deferred (requires server protocol + product decision) |
| M28 | PWA | `public/sw.js`, `vite.config.ts` | Lazy route chunks not precached; runtime cache uncapped | deferred (keep shell fast; avoids bloating install cache on free Netlify tier) |
| M29 | Code | `analysis.ts` | `whiteEstimatedElo` / `blackEstimatedElo` hardcoded to `0` | deferred (user explicitly removed Estimated Elo feature) |
| M30 | UX | `UserMenu.tsx`, `AuthModal.tsx`, `RecoveredApp.jsx` | Local `AuthModal` / `UserMenu` currently unreachable after header redesign | deferred (confirm with user before removing account system vs re-adding header entry) |
| M31 | Chess | `analysis.ts` | `isBook` parameter in `classifyWithRules` unused | fixed/clean up (document or drop) |

### Low
| ID | Area | File(s) | Finding | Status |
|---|---|---|---|---|
| L1 | Chess | `puzzlesBank.ts` | `m3-1` is Mate-in-1 labeled as `mate3` | fixed |
| L2 | Server | `server/gameService.mjs` | Strict `typeof input.uci === 'string'` check | fixed |
| L3 | Sound | `sound.ts` | Guard `playCheck` with `canPlayStepSound()` | fixed |
| L4 | PGN | `pgnTools.ts` | Anchor `splitMultiPgn` regex to line start | fixed |
| L5 | UX | `ExtraNavigation.tsx` | Outside-click should use capture-phase `pointerdown` | fixed |
| L6 | UX | `OnlineGameScreen.tsx` | Identical ternary branches `color === 'w' ? 'Waiting…' : 'Waiting…'` | not found in current file (false positive) |
| L7 | UX | `AnalyseGameScreen.tsx` | Duplicate `"Open Board"` header button | deferred (minor cleanup) |
| L8 | UX | `OpeningExplorerScreen.tsx` | Repertoire drill board hardcodes theme/pieces instead of user prefs | deferred (minor cleanup) |
| L9 | Resp | `BroadcastsScreen.tsx` | `max-h-[85vh]` → `max-h-[85dvh]` | fixed |
| L10 | Resp | `RecoveredApp.jsx`, `visual-refinements.css` | EvalBar hidden `<640px` while right gutter reserved `481–639px` | fixed |
| L11 | Resp | `RecoveredApp.jsx` | Mobile `Best X/Y` bottom button label can truncate at 320px | fixed |
| L12 | Code | `RecoveredApp.jsx` | Unused imports (`Ta`, `gi`, `ef`, `SAMPLE_OPERA_GAME_PGN`, `bf`) and vars (`cn`, `ur`) | fixed (imports removed) |
| L13 | Code | `BroadcastsScreen.tsx` | Deduplicate `manualRefreshRound` polling loop | deferred (already guarded by `pollGenRef`) |
| L14 | Visual | `PerformanceScreen.tsx`, `WeaknessesScreen.tsx`, `GameLibraryScreen.tsx`, `SettingsScreen.tsx` | Missing `tabular-nums` on KPIs, counts, and slider readouts | deferred (minor polish) |
| L15 | PWA | `public/manifest.webmanifest` | Same PNG reused for `any` and `maskable` icons | deferred (needs new padded maskable PNG assets) |
| L16 | A11y | Multiple | Decorative SVG icons missing `aria-hidden="true"` | fixed (key modified components) |
| L17 | Security | `src/services/storage.ts` | Local-only MVP FNV-1a password hash (no backend auth) | deferred (already documented local-only MVP) |
| L18 | Code | `BroadcastsScreen.tsx`, `OnlineGameScreen.tsx` | Remaining `exhaustive-deps` & render-phase ref writes | fixed (`OnlineGameScreen` ref writes moved into `useEffect`; remaining deps deferred) |
| L19 | Server | `server/gameService.mjs` | Missing promotion char silently defaults to `'q'` | deferred (preserving backwards-compatible lenient API) |
