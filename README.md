# Gaffer

Offline desktop football **club manager** (not a player career, not “Football Manager”). You are the gaffer: squad, tactics, matchdays, league table. Runs fully offline.

## Stack

- **Tauri 2** + **Vue 3** + **Pinia** + **Vue Router** (same desktop pattern as `apps/event-checkin-offline`)
- **TypeScript simulation engine** (`src/engine/`)
- **SQLite** saves (Tauri desktop only — no web/localStorage mode)

## Run

```bash
cd explores/gaffer
nvm use 22
npm install
npm run dev:app
```

Browser `npm run dev` is only the Vite helper used by Tauri. Opening it in Chrome shows a “Desktop only” gate.

Vite uses port **1422** so it does not clash with event-checkin-offline (1420).

```bash
npm test
npm run type-check
```

## How to play

1. **New game** — pick a league (Premier / Championship / Islands) and a club from the careers modal.
2. **Office** — advance the calendar. Matchdays fall on days 7, 14, 21, …
3. **Tactics** — formation (4-3-3 / 4-4-2 / 3-5-2) + starting XI.
4. **Match** — live minute-by-minute sim (score, possession, shots, cards). Pause to **substitute** (5 max) or **change formation**. Injury/red pauses automatically. Other clubs’ games sim after full time. “Skip match” still sims all 90' in one go.
5. After full time you get a **match evaluation** card (stats, MOTM, ratings, analysis) plus full commentary and recent history — not just the log.
6. **League** — table updates after every matchday.
7. **Transfers** — buy / loan / trade during the summer and winter windows. Free agents spawn as you advance the calendar.
8. **Ground / Cash / Sponsor / Promo / Diet** — dedicated menus for stadium, books, sponsorship, marketing campaigns, and nutrition. Club hub links them all.
9. Home matches pay gate money (marketing can lift fill). Wages, sponsors, and kitchen cost settle weekly.

## Saves

Desktop: `{appData}/gaffer/catalog.sqlite` + `saves/{id}.sqlite`  
macOS typically: `~/Library/Application Support/com.gaffer.app/`

Schema includes `clubs`, `players`, `fixtures`, `news`, `match_events`, plus `sponsorships` / `marketing` tables. New TS fields (`lastMatchReport`, ledger, nutrition, marketing boost) persist via `state_json` without a Rust migration.

## Roadmap

**Shipped** — new game, office, squad, tactics, live + skip match, **post-match evaluation**, table, save/load, transfers (windows, buy/loan/trade, spawned free agents), stadium / finances / sponsorship / marketing / nutrition desks.

**Next**

- Weekly training focus (not just facilities + diet)
- Transfer windows with buy / loan / trade, negotiation, and incoming AI bids
- Multi-league / cups
- Youth intake
- Richer match model

## License / names

[MIT](LICENSE) © 2026 Aditya Tri Ananda. Contributions are accepted under the same license.

Fictional clubs by default. Do not scrape Transfermarkt. Do not call this “Football Manager”.
