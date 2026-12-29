# Contributing to Gaffer

Thanks for helping. This guide covers how to run the app, how the code is laid out, and how to send changes.

Using an AI coding agent? Point it at [AGENTS.md](AGENTS.md).

## Reporting bugs and ideas

Open a [GitHub issue](https://github.com/adityatriand/gaffer/issues). For a bug, include what you did, what you expected, what happened, and your OS and app version.

## Requirements

- Node.js 22 or newer (`nvm use 22`)
- Rust and the [Tauri 2 prerequisites](https://tauri.app/start/prerequisites/) for your OS

## Run

```bash
nvm use 22
npm install
npm run dev:app
```

`npm run dev` only starts the Vite server that Tauri uses. Opening it in a browser shows a "Desktop only" gate. Vite runs on port 1422.

## Checks

```bash
npm test
npm run type-check
```

For Rust, SQLite or IPC changes, also run:

```bash
cd src-tauri && cargo test
```

## Build

```bash
npm run build:app         # tauri build
npm run build:app:fresh   # clean dist, Vite cache and Rust target, then build
```

The app icons in `src-tauri/icons/` are exported from `docs/brand/icon.svg` with `npx tauri icon`; change the SVG, never the PNGs.

## Release

> [!NOTE]
> Maintainer only. Publishing needs write access to this repository and the Google Drive folder that serves updates. Contributors don't need this section.

Installed copies update themselves: **Check for updates** reads `version.txt` from the public "Gaffer updates" Drive folder, downloads `Gaffer-macos-aarch64.dmg`, replaces `/Applications/Gaffer.app` and reopens it (`src-tauri/src/update.rs`). `version.txt` is the version on the first line, then `macos-aarch64=<Drive file id of the DMG>`.

```bash
npm run release                # bump the patch, commit, push, build the DMG, upload with rclone, write version.txt
npm run release -- minor       # bump the minor (or major) instead
npm run release -- --manual    # same through the build, then put the DMG and a ready version.txt in ~/Downloads
npm run release -- --finish    # after a manual upload: write version.txt with rclone, then delete release/
```

The bump (`scripts/bump-version.mjs`) updates `package.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock` and the README badge, and commits `Bump to x.y.z.`. The rclone remote is named `gaffer`, rooted at the Drive folder. Replace files on Drive in place (Manage versions → Upload new version): a second copy gets a new id and breaks updates.

## Stack

- Tauri 2, Vue 3, Pinia, Vue Router
- Simulation engine in TypeScript (`src/engine/`)
- SQLite saves through Tauri (desktop only, no web or localStorage mode)

## Project structure

| Path | What it holds |
| :---- | :---- |
| `src/engine/` | Game logic in pure TypeScript, unit tested |
| `src/features/` | One folder per screen: home, office, squad, tactics, match, history, league, cups, transfers, stadium, finances, sponsorship, marketing, nutrition, staff |
| `src/components/` | Shared UI (modals, `ComboBox`, briefing, match evaluation card) |
| `src/lib/ipc/` | The only path to disk, through Tauri `invoke` |
| `src/i18n/` | English and Bahasa Indonesia strings |
| `src-tauri/src/commands/` | Rust commands |
| `src-tauri/src/db/` | SQLite: `catalog.sqlite` plus `saves/{id}.sqlite` |

Key engine modules:

- `liveMatch.ts`: live match (`startLiveMatch`, `tickLiveMinute`, `finishLiveMatch`). Subs apply at a dead ball or half time. Instant simulation stays in `simulateMatchday`.
- `tactics.ts`: formations and shapes; `formationModifier` feeds attack and defence.
- `clubOps.ts`: stadium, cash, sponsor, promo and diet departments.
- `transfers.ts`: windows, buy, loan, trade, negotiation, incoming AI bids.
- `worldSim.ts`: proposals and the daily world simulation.
- `competitions.ts`, `cups.ts`: domestic cup and continental invitational.
- `stadiumPolicy.ts`: when ground works are allowed.
- `matchReport.ts`: post-match evaluation archive.

Saves store new TypeScript fields in `state_json`, so they persist without a Rust migration.

## Conventions

- Game rules live in `src/engine/`. The UI must not invent match or league rules inline.
- Talk to disk only through `src/lib/ipc/`.
- Desktop only: no localStorage or web fallback. The language setting is stored in the catalog SQLite `settings` table.
- Forms use `src/components/ComboBox.vue`, not a native `<select>`.
- SQLite columns are `snake_case`; TypeScript types are `camelCase`.
- No server-side code or external services.
- Clubs and competition names stay fictional. Do not scrape Transfermarkt or use the "Football Manager" name.

## Roadmap

- Weekly training focus (beyond facilities and diet)
- Youth intake
- Richer match model

## Pull requests

- Keep each pull request small and focused on one change.
- Describe what changed and why, and how you checked it.
- Run `npm test` and `npm run type-check` before opening it.

## License

Contributions are accepted under the [MIT License](LICENSE).
