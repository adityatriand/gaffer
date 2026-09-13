# Gaffer — Agent guide

Offline football club manager. Tauri 2 + Vue 3 + Pinia. Simulation engine is **TypeScript** (`src/engine/`). This is a standalone desktop app — do not add server-side or external service dependencies.

## Verify after changes

```bash
nvm use 22   # Node >= 22
npm test
npm run type-check
```

For Rust/SQLite/IPC changes:

```bash
cd src-tauri && cargo test
# or
npm run dev:app
```

## Rules

- Game logic lives in `src/engine/` (pure TS, unit-tested). UI must not invent match/league rules inline.
- Live matches: `src/engine/liveMatch.ts` (`startLiveMatch` → `tickLiveMinute` → dead-ball / HT / extra time → `finishLiveMatch`). No pause. Subs apply at dead ball or HT. Instant batch sim stays in `simulateMatchday`.
- Tactics board: `Club.formation` + `Club.tactics` (mentality, press, width, tempo, captain/PK/FK/corner, optional `slotXY`). Shapes in `src/engine/tactics.ts`. Match attack/defence uses `formationModifier`.
- Talk to disk only via `src/lib/ipc/` → Tauri `invoke`.
- Desktop only: no localStorage/web fallback. UI forms use `src/components/ComboBox.vue`, not native `<select>`.
- Mongo-style: SQLite columns are `snake_case`; TS UI types are `camelCase`.
- Feature UI under `src/features/{home,office,squad,tactics,match,history,league,cups,transfers,stadium,finances,sponsorship,marketing,nutrition,staff}/`. Club hub cards live on Office (Home). Assistant brief opens from the topbar `i` button (`AssistantBriefModal`). Department heads are hired only on Staff (10 candidates per desk, market refreshes every Advance day; no ability stars). Left rail is grouped: Office · Pitch · Comp · Market · Club.
- Club departments (stadium / cash / sponsor / promo / diet) live in `src/engine/clubOps.ts`. Transfers (windows, buy / loan / trade, negotiate, incoming AI bids) live in `src/engine/transfers.ts`. Proposals (approve / reject / counter) + daily world sim: `src/engine/worldSim.ts`. Post-match evaluation archive: `GameState.matchReports` (all user matches, History rail) via `src/engine/matchReport.ts`. League-wide generated results: `GameState.roundResults`.
- League size defaults to 20 Premier (`LEAGUE_SIZE`). New game picks a league (`LEAGUES`: Premier 20 / Championship 16 / Islands 8). Odd numbers get a bye each matchday. Season roll: `startNextSeason` replaces the bottom N (`relegationSpotsFor`) from the catalog reserve; the user club is never dropped.
- **Cups** (`competitions.ts`, `cups.ts`): each league runs a domestic knockout + continental invitational. Names are generated per save (Pearl Shield, Tide Circuit, etc.) — not FA Cup / Champions League. Foreign catalog clubs join continental ties as guests (`guestClubIds`, excluded from the league table). Brackets advance when a round completes. Cup ties use `scheduledDay` on `Fixture`; league uses `competitionId: "league"`.
- Ground works (`stadiumPolicy.ts`): ticket ±15, stand expansion, and TG upgrades only in summer (day ≤21), winter break (168–196), or after the season. Stadium capacity has a reputation ceiling; TG max level is 8. Live subs cannot re-enter once taken off (`subbedOffIds`).
- Transfer market free agents spawn when the calendar advances (`spawnMarketPlayers`). Shirt brands and extra kitchens spawn the same way (`spawnDeskMarkets` on `sponsorMarket` / `dietMarket`). Sponsor and promo deals are **inbound** (`spawnIncomingCommercials`) and **outbound** (`proposeSponsorship` / `proposeMarketing`). The gaffer can accept, reject, or re-negotiate inbound files (`renegotiateProposal`). Inbound files lapse if ignored. Each successful **Advance day** opens a briefing modal (`buildDayBriefing`: happened / to-do / news).
- UI language: English or Bahasa Indonesia (`src/i18n/messages.ts`). Persist `locale` in catalog SQLite `settings` (not localStorage). Restart the Tauri app after adding Rust settings commands.

## Rust entry

- Commands: `src-tauri/src/commands/`
- SQLite: `src-tauri/src/db/` (`catalog.sqlite` + `saves/{uuid}.sqlite`)
