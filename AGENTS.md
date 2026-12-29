# Gaffer — guide for coding agents

This file is for AI coding agents and humans contributing. Read [README.md](README.md) (what the app does) and [CONTRIBUTING.md](CONTRIBUTING.md) (setup, build) first.

## What this project is

An offline football club manager for the desktop. Tauri 2 (Rust, SQLite) with a Vue 3 + Pinia UI; the simulation engine is TypeScript in `src/engine/`.

- Standalone desktop app: no server-side code or external services. The only network call is Check for updates (`src-tauri/src/update.rs`), and only when the user presses it.
- Desktop only: no localStorage or web fallback. Data goes to SQLite through Tauri.
- Clubs are fictional. Do not scrape Transfermarkt and do not call this "Football Manager".

## Structure

```
src/
  engine/          Game logic, pure TypeScript (match sim, league, cups, transfers, club ops)
  engine/__tests__ Vitest unit tests for the engine
  features/        One folder per screen (office, squad, tactics, match, transfers, ...)
  components/      Shared UI (Modal, ComboBox, ConfirmDialog, briefing and inbox modals, SplashScreen)
  components/three/ Vue wrappers for 3D scenes (LobbyScene, StadiumScene, FigureScene, MatchScene)
  three/           Three.js building blocks: stage (renderer + loop), pitch, stadium, person, useNight
  navigation.ts    Sidebar areas and their pages (top-bar tabs)
  store/           Pinia stores (saveStore.ts, uiStore.ts)
  lib/ipc/         The only place that calls Tauri invoke (saves.ts, settings.ts)
  i18n/            UI strings (messages.ts) and advice copy
  data/seed/       Club catalog seed (clubs.json)
  router/          Vue Router routes
  styles/          Global CSS (base.css)
scripts/           bump-version.mjs, release.mjs (maintainer release)
docs/brand/        Logo source (icon.svg)
src-tauri/
  src/commands/    Tauri commands (saves.rs, settings.rs)
  src/update.rs    Check for updates from the Drive folder
  src/db/          SQLite: catalog.sqlite + saves/{uuid}.sqlite
  tauri.conf.json  App config (name, identifier, version)
```

## Commands

```bash
nvm use 22          # Node 22 or newer
npm install
npm run dev:app     # run the desktop app (Tauri + Vite)
```

Before a pull request, these must pass:

```bash
npm test            # Vitest engine tests
npm run type-check  # vue-tsc
```

For Rust, SQLite or IPC changes also run `cd src-tauri && cargo test`, and check the change in `npm run dev:app`. Restart the Tauri app after adding Rust settings commands.

## Conventions and patterns

- Styling: one global stylesheet (`src/styles/base.css`) driven by colour tokens on `:root` (light) and `:root[data-theme="dark"]`. Never hard-code colours in rules; use the tokens or `color-mix()` with them so both themes work.
- 3D: build scenes from `src/three/` (low-poly, drawn in code, no model files). Every scene goes through `createStage`, which pauses when hidden, honours Reduce Motion and frees its GL context on dispose. The engine has no player positions; 3D match moments are staged from formation slots.

- Game rules live in `src/engine/` (pure TS, unit-tested). The UI must not invent match or league rules inline. New engine logic gets a test in `src/engine/__tests__/`.
- Randomness in the engine is seeded and deterministic (`src/engine/rng.ts`, Mulberry32). Do not use `Math.random` in engine code.
- Disk access only through `src/lib/ipc/` → Tauri `invoke`. Stores (`src/store/saveStore.ts`) call the IPC modules; components call stores.
- Naming: SQLite columns are `snake_case`; TypeScript types are `camelCase`. Vue pages are `PascalCase` files (`TransferPage.vue`).
- Feature UI goes under `src/features/{home,office,squad,tactics,match,history,league,cups,transfers,stadium,finances,sponsorship,marketing,nutrition,staff}/`. Club hub cards live on Office (Home). The assistant brief opens from the topbar `i` button (`AssistantBriefModal`). The left rail is grouped: Office · Pitch · Comp · Market · Club.
- Forms use `src/components/ComboBox.vue`, not a native `<select>`.
- UI text goes through `ui.t("key")` with strings in `src/i18n/messages.ts`, in English and Bahasa Indonesia. The `locale` is saved in catalog SQLite `settings`, not localStorage.

Engine facts to keep intact:

- Live matches: `src/engine/liveMatch.ts` (`startLiveMatch` → `tickLiveMinute` → dead-ball / HT / extra time → `finishLiveMatch`). No pause. Subs apply at a dead ball or half time and cannot re-enter once taken off (`subbedOffIds`). Instant batch sim stays in `simulateMatchday`.
- Tactics: `Club.formation` + `Club.tactics` (mentality, press, width, tempo, captain/PK/FK/corner, optional `slotXY`). Shapes in `src/engine/tactics.ts`; match attack/defence uses `formationModifier`.
- Club departments (stadium, cash, sponsor, promo, diet): `src/engine/clubOps.ts`. Transfers (windows, buy / loan / trade, negotiate, incoming AI bids): `src/engine/transfers.ts`. Proposals (approve / reject / counter) and the daily world sim: `src/engine/worldSim.ts`.
- Match reports: `GameState.matchReports` (all user matches, History rail) via `src/engine/matchReport.ts`. League-wide generated results: `GameState.roundResults`.
- League size defaults to 20 (`LEAGUE_SIZE`). New game picks a league (`LEAGUES`: Premier 20 / Championship 16 / Islands 8). Odd numbers get a bye each matchday. Season roll: `startNextSeason` replaces the bottom N (`relegationSpotsFor`) from the catalog reserve; the user club is never dropped.
- Cups (`competitions.ts`, `cups.ts`): each league runs a domestic knockout and a continental invitational. Names are generated per save, never real competition names. Foreign catalog clubs join continental ties as guests (`guestClubIds`, excluded from the league table). Cup ties use `scheduledDay` on `Fixture`; the league uses `competitionId: "league"`.
- Ground works (`stadiumPolicy.ts`): ticket ±15, stand expansion and training ground upgrades only in summer (day ≤21), the winter break (168–196) or after the season. Capacity has a reputation ceiling; training ground max level is 8.
- Department heads are hired only on Staff (10 candidates per desk, market refreshes every Advance day, no ability stars).
- Markets spawn when the calendar advances: free agents (`spawnMarketPlayers`), shirt brands and kitchens (`spawnDeskMarkets`). Sponsor and promo deals are inbound (`spawnIncomingCommercials`) and outbound (`proposeSponsorship` / `proposeMarketing`); inbound files can be renegotiated (`renegotiateProposal`) and lapse if ignored. Each Advance day opens a briefing (`buildDayBriefing`).

## Do and don't

- Keep it offline and desktop-only. No new network calls, servers or analytics.
- Logo changes go in `docs/brand/icon.svg`; export the icons with `npx tauri icon`, never edit the PNGs.
- No new dependencies without a reason in the pull request.
- Never commit build output (`dist/`, `src-tauri/target/`), `node_modules/`, `.env` files, keys or local save data.
- Don't bump versions or edit the version in `package.json` / `tauri.conf.json`.
- Keep changes small and focused; don't reformat unrelated code.
- Comment only the why the code cannot show.

## Branches and commits

- Branch from `master`: `feat/<short-name>`, `fix/<short-name>`, `docs/<short-name>`, `refactor/<short-name>`, `chore/<short-name>`. Lowercase, hyphens.
- Commit messages: `type: summary` with types `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `chore`. Lowercase type, plain-English summary, 72 characters or fewer, no trailing period. One logical change per commit; an optional body explains why.
- Never bump the version in a pull request.

## Pull requests

Target `master`. Keep them small and focused. Describe what changed, why, and how you checked it. Add screenshots for UI changes. `npm test` and `npm run type-check` must pass.

## Releases

Maintainer only: `npm run release` publishes to the "Gaffer updates" Drive folder. Never change the update file id in `src-tauri/src/update.rs`. See [CONTRIBUTING.md](CONTRIBUTING.md).
