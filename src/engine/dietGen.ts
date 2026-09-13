import { hashString, mulberry32, pick, randInt } from "./rng";
import type { DietOffer, GameState, NutritionPlan } from "./types";

export const CORE_NUTRITION_PLANS: NutritionPlan[] = ["standard", "recovery", "peak", "youth"];

export const CORE_KITCHENS: DietOffer[] = [
  { id: "standard", label: "Standard canteen", weeklyCost: 0, fitness: 3, injuryMod: 1, sharpness: 0, tag: "Core" },
  { id: "recovery", label: "Recovery kitchen", weeklyCost: 18000, fitness: 5, injuryMod: 0.82, sharpness: 0, tag: "Core" },
  { id: "peak", label: "Match-day peak", weeklyCost: 32000, fitness: 4, injuryMod: 0.92, sharpness: 1, tag: "Core" },
  { id: "youth", label: "Academy diet", weeklyCost: 12000, fitness: 3, injuryMod: 0.9, sharpness: 0, tag: "Core" },
];

/** Old saves stored these extra ids. New careers generate names instead. */
const LEGACY_KITCHENS: DietOffer[] = [
  { id: "altitude", label: "Altitude camp plates", weeklyCost: 26000, fitness: 6, injuryMod: 0.88, sharpness: 0, tag: "Camp" },
  { id: "plant", label: "Plant-forward kitchen", weeklyCost: 16000, fitness: 4, injuryMod: 0.86, sharpness: 0, tag: "Wellness" },
  { id: "heat", label: "Heat-acclimate menu", weeklyCost: 22000, fitness: 4, injuryMod: 0.84, sharpness: 0, tag: "Climate" },
  { id: "sleep", label: "Sleep-lab evening feed", weeklyCost: 28000, fitness: 5, injuryMod: 0.8, sharpness: 1, tag: "Recovery" },
  { id: "gut", label: "Gut biome protocol", weeklyCost: 21000, fitness: 4, injuryMod: 0.85, sharpness: 0, tag: "Medical" },
  { id: "taper", label: "Match-week taper", weeklyCost: 24000, fitness: 3, injuryMod: 0.9, sharpness: 2, tag: "Peak" },
  { id: "fasting", label: "Fasting-window kitchen", weeklyCost: 14000, fitness: 3, injuryMod: 0.93, sharpness: 0, tag: "Calendar" },
  { id: "youth-plus", label: "Academy plus", weeklyCost: 19000, fitness: 4, injuryMod: 0.87, sharpness: 1, tag: "Youth" },
];

export const NUTRITION_PLANS: DietOffer[] = [...CORE_KITCHENS, ...LEGACY_KITCHENS];

type KitchenBand = {
  tag: string;
  want: "recovery" | "peak" | "youth" | "balance";
  stems: string[];
  form: string[];
  weekly: number;
  fitness: number;
  injuryMod: number;
  sharpness: number;
};

const KITCHEN_BANDS: KitchenBand[] = [
  { tag: "Camp", want: "recovery", stems: ["Altitude", "Highland", "Ridge", "Summit"], form: ["camp plates", "thin-air kitchen", "ridge menu"], weekly: 26000, fitness: 6, injuryMod: 0.88, sharpness: 0 },
  { tag: "Wellness", want: "recovery", stems: ["Plant", "Lotus", "Green", "Grove"], form: ["forward kitchen", "wellness plates", "leaf protocol"], weekly: 16000, fitness: 4, injuryMod: 0.86, sharpness: 0 },
  { tag: "Climate", want: "recovery", stems: ["Heat", "Monsoon", "Tropic", "Salt"], form: ["acclimate menu", "climate kitchen", "humidity plates"], weekly: 22000, fitness: 4, injuryMod: 0.84, sharpness: 0 },
  { tag: "Recovery", want: "recovery", stems: ["Sleep", "Night", "Rest", "Quiet"], form: ["evening feed", "sleep-lab kitchen", "recovery protocol"], weekly: 28000, fitness: 5, injuryMod: 0.8, sharpness: 1 },
  { tag: "Medical", want: "recovery", stems: ["Gut", "Bone", "Ward", "Clinic"], form: ["biome protocol", "medical kitchen", "ward plates"], weekly: 21000, fitness: 4, injuryMod: 0.85, sharpness: 0 },
  { tag: "Peak", want: "peak", stems: ["Taper", "Match", "Spark", "Edge"], form: ["match-week taper", "peak plates", "sharp kitchen"], weekly: 24000, fitness: 3, injuryMod: 0.9, sharpness: 2 },
  { tag: "Youth", want: "youth", stems: ["Academy", "Cadet", "Junior", "Nursery"], form: ["plus kitchen", "academy plates", "youth protocol"], weekly: 19000, fitness: 4, injuryMod: 0.87, sharpness: 1 },
  { tag: "Calendar", want: "balance", stems: ["Fasting", "Window", "Clock", "Tide"], form: ["window kitchen", "calendar plates", "fast protocol"], weekly: 14000, fitness: 3, injuryMod: 0.93, sharpness: 0 },
];

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function roundInjury(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isCoreKitchen(id: NutritionPlan | undefined): boolean {
  return CORE_NUTRITION_PLANS.includes(id ?? "standard");
}

export function generateDietOffer(
  rng: () => number,
  saveId: string,
  tag: string,
  taken: Set<string>,
  bandIndex?: number,
): DietOffer {
  const band = KITCHEN_BANDS[(bandIndex ?? randInt(rng, 0, KITCHEN_BANDS.length - 1)) % KITCHEN_BANDS.length]!;
  let label = `${pick(rng, band.stems)} ${pick(rng, band.form)}`;
  let guard = 0;
  while (taken.has(label) && guard < 24) {
    label = `${pick(rng, band.stems)} ${pick(rng, band.form)}`;
    guard += 1;
  }
  taken.add(label);
  const fitness = Math.max(3, Math.min(7, band.fitness + randInt(rng, -1, 1)));
  const sharpness = Math.max(0, Math.min(2, band.sharpness + randInt(rng, 0, 1) - (rng() > 0.7 ? 1 : 0)));
  const injuryMod = roundInjury(Math.max(0.76, Math.min(0.96, band.injuryMod + (rng() - 0.5) * 0.06)));
  return {
    id: `${saveId}-kit-${tag}-${slug(label)}`,
    label,
    weeklyCost: Math.round(band.weekly * (0.88 + rng() * 0.24)),
    fitness,
    injuryMod,
    sharpness,
    tag: band.tag,
  };
}

export function generateDietCatalog(saveId: string): DietOffer[] {
  const rng = mulberry32(hashString(`${saveId}:kitchens`));
  const taken = new Set<string>();
  return KITCHEN_BANDS.map((_, i) => generateDietOffer(rng, saveId, String(i), taken, i));
}

export function liveDietCatalog(state: GameState): DietOffer[] {
  if (state.dietCatalog?.length) return state.dietCatalog;
  return generateDietCatalog(state.saveId);
}

export function nutritionMeta(plan: NutritionPlan | undefined, state?: Pick<GameState, "dietCatalog" | "dietMarket">): DietOffer {
  const id = plan ?? "standard";
  const core = CORE_KITCHENS.find((p) => p.id === id);
  if (core) return core;
  const fromCatalog = state?.dietCatalog?.find((p) => p.id === id);
  if (fromCatalog) return fromCatalog;
  const fromMarket = (state?.dietMarket ?? []).find((p) => p.id === id);
  if (fromMarket && "label" in fromMarket && fromMarket.label) return fromMarket as DietOffer;
  const legacy = LEGACY_KITCHENS.find((p) => p.id === id);
  if (legacy) return legacy;
  return CORE_KITCHENS[0]!;
}

export function kitchenCoversOffer(offer: DietOffer, want: NutritionPlan): boolean {
  if (offer.id === want) return true;
  if (want === "recovery") return offer.fitness >= 5 || offer.injuryMod <= 0.86;
  if (want === "peak") return offer.sharpness >= 1;
  if (want === "youth") return offer.tag === "Youth" || offer.id === "youth";
  return false;
}

export function liveDietMarket(state: GameState): DietOffer[] {
  const liveIds = new Set(
    (state.dietMarket ?? []).filter((d) => d.expiresOnDay >= state.day).map((d) => d.id),
  );
  const current = state.clubs.find((c) => c.id === state.userClubId)?.nutritionPlan ?? "standard";
  const extras = liveDietCatalog(state).filter((p) => liveIds.has(p.id) || p.id === current);
  const seen = new Set<string>(CORE_NUTRITION_PLANS);
  const rows = [...CORE_KITCHENS];
  for (const extra of extras) {
    if (seen.has(extra.id)) continue;
    seen.add(extra.id);
    rows.push(extra);
  }
  if (!seen.has(current)) {
    const meta = nutritionMeta(current, state);
    if (!seen.has(meta.id)) rows.push(meta);
  }
  return rows;
}

export function pickKitchenForNeed(state: GameState, want: NutritionPlan): DietOffer {
  const live = liveDietMarket(state).filter((p) => kitchenCoversOffer(p, want));
  const visiting = live.filter((p) => !isCoreKitchen(p.id));
  const pool = visiting.length ? visiting : live;
  if (want === "recovery") {
    return [...pool].sort((a, b) => a.injuryMod - b.injuryMod || b.fitness - a.fitness)[0] ?? nutritionMeta("recovery");
  }
  if (want === "peak") {
    return [...pool].sort((a, b) => b.sharpness - a.sharpness || a.weeklyCost - b.weeklyCost)[0] ?? nutritionMeta("peak");
  }
  if (want === "youth") {
    return [...pool].sort((a, b) => a.weeklyCost - b.weeklyCost)[0] ?? nutritionMeta("youth");
  }
  return nutritionMeta("standard");
}
