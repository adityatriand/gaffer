import { hashString, mulberry32, pick, randInt } from "./rng";
import type { GameState, MarketingCampaign, SponsorObjective, SponsorObjectiveKind, SponsorOffer, SponsorSlot } from "./types";

const BRAND_STEMS = [
  "Nusa", "Pearl", "Monsoon", "Batik", "Reef", "Silk", "Volcano", "Harbour",
  "Spice", "Coral", "Island", "Lotus", "Tiger", "Gold", "Java", "Krakatau",
  "Coconut", "Night", "Palm", "Saffron", "Jade", "Storm", "Delta", "Horizon",
];

// Template figures predate the rebalance; squads now cost ~60% as much, so sponsors pay in proportion.
export const SPONSOR_PAY_SCALE = 0.6;

const SECTOR_TEMPLATES: { sector: string; slot: SponsorSlot; suffix: string[]; weekly: number; days: number; minRep: number }[] = [
  { sector: "Travel", slot: "banner", suffix: ["Air", "Airways", "Lines", "Ferry"], weekly: 25000, days: 84, minRep: 40 },
  { sector: "Travel", slot: "shirt", suffix: ["Air", "Airways", "Express"], weekly: 72000, days: 112, minRep: 62 },
  { sector: "Finance", slot: "shirt", suffix: ["Bank", "Capital", "Trust"], weekly: 55000, days: 112, minRep: 55 },
  { sector: "Telecom", slot: "sleeve", suffix: ["Telco", "Mobile", "Net"], weekly: 90000, days: 140, minRep: 70 },
  { sector: "Telecom", slot: "sleeve", suffix: ["Mobile", "Link", "Wave"], weekly: 67000, days: 119, minRep: 60 },
  { sector: "Wagering", slot: "naming", suffix: ["Bet", "Odds", "Play"], weekly: 140000, days: 168, minRep: 82 },
  { sector: "Auto", slot: "training", suffix: ["Motors", "Tyres", "Garage"], weekly: 42000, days: 98, minRep: 48 },
  { sector: "Industry", slot: "led", suffix: ["Steel", "Works", "Forge"], weekly: 61000, days: 126, minRep: 58 },
  { sector: "Food", slot: "programme", suffix: ["Coffee", "Kitchen", "Table"], weekly: 28000, days: 70, minRep: 36 },
  { sector: "Energy", slot: "naming", suffix: ["Energy", "Power", "Grid"], weekly: 110000, days: 154, minRep: 74 },
  { sector: "Fintech", slot: "digital", suffix: ["Pay", "Wallet", "Cash"], weekly: 33000, days: 84, minRep: 44 },
  { sector: "Insurance", slot: "dugout", suffix: ["Insure", "Cover", "Shield"], weekly: 48000, days: 105, minRep: 50 },
  { sector: "Freight", slot: "banner", suffix: ["Logistics", "Cargo", "Port"], weekly: 39000, days: 91, minRep: 46 },
  { sector: "Retail", slot: "programme", suffix: ["Mart", "Market", "Store"], weekly: 22000, days: 63, minRep: 32 },
  { sector: "Leisure", slot: "led", suffix: ["Casino", "Club", "Nights"], weekly: 125000, days: 140, minRep: 78 },
  { sector: "Beverage", slot: "banner", suffix: ["Water", "Brew", "Fizz"], weekly: 30000, days: 77, minRep: 38 },
  { sector: "Agri", slot: "training", suffix: ["Mills", "Farms", "Grain"], weekly: 26000, days: 70, minRep: 34 },
  { sector: "Health", slot: "digital", suffix: ["Pharma", "Labs", "Care"], weekly: 80000, days: 133, minRep: 66 },
  { sector: "Media", slot: "programme", suffix: ["TV", "Radio", "Press"], weekly: 36000, days: 84, minRep: 42 },
];

const PROMO_CHANNELS = ["Radio", "Billboards", "TV", "Social", "Matchday", "Street", "Podcast", "Train ads"];
const PROMO_FLAVOR = ["Island", "Peak", "Harbour", "Night", "Derby", "Youth", "City", "Tide", "Monsoon"];
const PROMO_FORM = ["burst", "tour", "blitz", "week", "takeover", "push"];
const PROMO_BANDS = [
  { cost: 40000, days: 14, boostPct: 8, rep: 1 },
  { cost: 75000, days: 16, boostPct: 11, rep: 1 },
  { cost: 120000, days: 21, boostPct: 15, rep: 2 },
  { cost: 180000, days: 24, boostPct: 19, rep: 3 },
  { cost: 280000, days: 28, boostPct: 25, rep: 4 },
  { cost: 95000, days: 18, boostPct: 12, rep: 2 },
];

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function generateSponsorOffer(
  rng: () => number,
  saveId: string,
  tag: string,
  taken: Set<string>,
  templateIndex?: number,
): SponsorOffer {
  const tmpl = SECTOR_TEMPLATES[(templateIndex ?? randInt(rng, 0, SECTOR_TEMPLATES.length - 1)) % SECTOR_TEMPLATES.length]!;
  let name = `${pick(rng, BRAND_STEMS)} ${pick(rng, tmpl.suffix)}`;
  let guard = 0;
  while (taken.has(name) && guard < 24) {
    name = `${pick(rng, BRAND_STEMS)} ${pick(rng, tmpl.suffix)}`;
    guard += 1;
  }
  taken.add(name);
  return {
    key: `${saveId}-br-${tag}-${slug(name)}`,
    name,
    weeklyIncome: Math.round(tmpl.weekly * SPONSOR_PAY_SCALE * (0.88 + rng() * 0.24)),
    days: tmpl.days,
    minRep: tmpl.minRep,
    sector: tmpl.sector,
    slot: tmpl.slot,
  };
}

export function generateSponsorCatalog(saveId: string): SponsorOffer[] {
  const rng = mulberry32(hashString(`${saveId}:brands`));
  const taken = new Set<string>();
  return SECTOR_TEMPLATES.map((_, i) => generateSponsorOffer(rng, saveId, String(i), taken, i));
}

export function generatePromoCampaign(
  rng: () => number,
  saveId: string,
  tag: string,
  taken: Set<string>,
  bandIndex?: number,
): MarketingCampaign {
  const band = PROMO_BANDS[(bandIndex ?? randInt(rng, 0, PROMO_BANDS.length - 1)) % PROMO_BANDS.length]!;
  let name = `${pick(rng, PROMO_FLAVOR)} ${pick(rng, PROMO_CHANNELS)} ${pick(rng, PROMO_FORM)}`;
  let guard = 0;
  while (taken.has(name) && guard < 24) {
    name = `${pick(rng, PROMO_FLAVOR)} ${pick(rng, PROMO_CHANNELS)} ${pick(rng, PROMO_FORM)}`;
    guard += 1;
  }
  taken.add(name);
  return {
    id: `${saveId}-ad-${tag}-${slug(name)}`,
    name,
    cost: Math.round(band.cost * (0.9 + rng() * 0.2)),
    days: band.days,
    boostPct: clampBoost(band.boostPct + randInt(rng, -1, 2)),
    rep: band.rep,
  };
}

function clampBoost(n: number): number {
  return Math.max(5, Math.min(32, n));
}

export function generatePromoCatalog(saveId: string): MarketingCampaign[] {
  const rng = mulberry32(hashString(`${saveId}:promo`));
  const taken = new Set<string>();
  return PROMO_BANDS.map((_, i) => generatePromoCampaign(rng, saveId, String(i), taken, i));
}

export function liveSponsorCatalog(state: GameState): SponsorOffer[] {
  if (state.sponsorCatalog?.length) return state.sponsorCatalog;
  return generateSponsorCatalog(state.saveId);
}

export function livePromoCatalog(state: GameState): MarketingCampaign[] {
  if (state.promoCatalog?.length) return state.promoCatalog;
  return generatePromoCatalog(state.saveId);
}

export function findGeneratedSponsor(state: GameState, key: string): SponsorOffer | undefined {
  return (state.sponsorMarket ?? []).find((s) => s.key === key) ?? liveSponsorCatalog(state).find((s) => s.key === key);
}

export function findCampaign(state: GameState, id: string): MarketingCampaign | undefined {
  return livePromoCatalog(state).find((c) => c.id === id);
}

export function cheapestPromo(state: GameState): MarketingCampaign {
  return [...livePromoCatalog(state)].sort((a, b) => a.cost - b.cost)[0]!;
}

const OBJECTIVE_POOL: SponsorObjectiveKind[] = ["wins", "home_wins", "goals", "clean_sheets", "unbeaten"];

function objectiveSpec(kind: SponsorObjectiveKind, rng: () => number, weekly: number): SponsorObjective {
  const roll = (lo: number, hi: number) => randInt(rng, lo, hi);
  if (kind === "league_place") {
    const target = roll(4, 10);
    return {
      kind,
      target,
      progress: 0,
      reward: Math.round(weekly * (6 + target / 4)),
      paid: false,
    };
  }
  const target =
    kind === "wins" ? roll(3, 6)
    : kind === "home_wins" ? roll(2, 4)
    : kind === "goals" ? roll(8, 16)
    : kind === "clean_sheets" ? roll(2, 5)
    : roll(4, 8);
  const weeks = kind === "goals" ? 3 + target / 6 : 4 + target / 2;
  return {
    kind,
    target,
    progress: 0,
    reward: Math.max(12000, Math.round(weekly * weeks)),
    paid: false,
  };
}

/** 1–2 performance clauses attached when a deal is signed. */
export function generateSponsorObjectives(rng: () => number, weeklyIncome: number): SponsorObjective[] {
  const weekly = Math.max(8000, weeklyIncome);
  const count = rng() > 0.42 ? 2 : 1;
  const pool = [...OBJECTIVE_POOL];
  if (weekly >= 50000 && rng() > 0.55) pool.push("league_place");
  const picked: SponsorObjective[] = [];
  const used = new Set<SponsorObjectiveKind>();
  for (let i = 0; i < count && pool.length; i += 1) {
    const idx = randInt(rng, 0, pool.length - 1);
    const kind = pool.splice(idx, 1)[0]!;
    if (used.has(kind)) continue;
    used.add(kind);
    picked.push(objectiveSpec(kind, rng, weekly));
  }
  return picked.length ? picked : [objectiveSpec("wins", rng, weekly)];
}
