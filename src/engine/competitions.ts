/** Competition metadata. Cup names are generated per save — not FA / Champions clones. */

import { hashString, mulberry32, pick } from "./rng";

export type CompetitionKind = "league" | "domestic_cup" | "continental_cup";

export type Competition = {
  id: string;
  kind: CompetitionKind;
  name: string;
  shortName: string;
  leagueId?: string;
  season: number;
};

export const LEAGUE_COMPETITION_ID = "league";

export type LeagueCupConfig = {
  domesticCupId: string;
  continentalCupId: string;
  continentalSlots: number;
};

const PLACE = [
  "Pearl", "Monsoon", "Batik", "Reef", "Harbour", "Spice", "Coral", "Lotus",
  "Tiger", "Java", "Krakatau", "Palm", "Saffron", "Jade", "Delta", "Horizon",
  "Nusa", "Kampung", "Merdeka", "Tide", "Volcano", "Silk", "Coconut", "Storm",
];

const DOMESTIC_FORM = [
  "Shield", "Bowl", "Trophy", "Vase", "Plate", "Chalice", "Urn", "Lantern",
  "Sash", "Banner", "Crown", "Horn", "Gate", "Stone", "Pearl",
];

const CONTINENTAL_FORM = [
  "Invitational", "Circuit", "Gateway", "Confederation", "Series", "Crossing",
  "Assembly", "Voyage", "Accord", "Summit",
];

export const LEAGUE_CUP_CONFIG: Record<string, LeagueCupConfig> = {
  "archipelago-premier": {
    domesticCupId: "archipelago-premier-cup",
    continentalCupId: "archipelago-premier-invitational",
    continentalSlots: 4,
  },
  "nusantara-championship": {
    domesticCupId: "nusantara-championship-cup",
    continentalCupId: "nusantara-championship-invitational",
    continentalSlots: 2,
  },
  "coral-islands": {
    domesticCupId: "coral-islands-cup",
    continentalCupId: "coral-islands-invitational",
    continentalSlots: 1,
  },
};

export function cupConfigForLeague(leagueId?: string): LeagueCupConfig {
  return LEAGUE_CUP_CONFIG[leagueId ?? "archipelago-premier"] ?? LEAGUE_CUP_CONFIG["archipelago-premier"];
}

export function isContinentalCupId(competitionId: string | undefined): boolean {
  return Boolean(competitionId?.endsWith("-invitational"));
}

function shortFromName(name: string): string {
  const parts = name.split(" ").filter(Boolean);
  if (parts.length <= 1) return name.slice(0, 12);
  const last = parts[parts.length - 1]!;
  if (last.length <= 10) return last;
  return parts[0]!.slice(0, 10);
}

export function generateCupTitle(
  saveId: string,
  leagueId: string | undefined,
  kind: "domestic_cup" | "continental_cup",
): { name: string; shortName: string } {
  const rng = mulberry32(hashString(`${saveId}:${leagueId ?? "archipelago-premier"}:${kind}:title`));
  const place = pick(rng, PLACE);
  const form = kind === "domestic_cup" ? pick(rng, DOMESTIC_FORM) : pick(rng, CONTINENTAL_FORM);
  let name = `${place} ${form}`;
  if (place === form) {
    name = `${pick(rng, PLACE)} ${form}`;
  }
  return { name, shortName: shortFromName(name) };
}

export function namedCup(
  saveId: string,
  leagueId: string | undefined,
  season: number,
  kind: "domestic_cup" | "continental_cup",
): Competition {
  const cfg = cupConfigForLeague(leagueId);
  const title = generateCupTitle(saveId, leagueId, kind);
  return {
    id: kind === "domestic_cup" ? cfg.domesticCupId : cfg.continentalCupId,
    kind,
    name: title.name,
    shortName: title.shortName,
    leagueId,
    season,
  };
}

const STOCK_NAME = /fa cup|champions cup|\bchampions\b/i;

const LEGACY_DOMESTIC_IDS = new Set(["premier-fa-cup", "championship-fa-cup", "islands-cup"]);
const LEGACY_CONTINENTAL_IDS = new Set(["archipelago-champions"]);

export function migrateCupCompetitionId(id: string | undefined, leagueId?: string): string | undefined {
  if (!id) return id;
  const cfg = cupConfigForLeague(leagueId);
  if (LEGACY_DOMESTIC_IDS.has(id)) return cfg.domesticCupId;
  if (LEGACY_CONTINENTAL_IDS.has(id)) return cfg.continentalCupId;
  return id;
}

export function refreshGeneratedCupNames(
  competitions: Competition[] | undefined,
  saveId: string,
): Competition[] {
  return (competitions ?? []).map((c) => {
    if (c.kind !== "domestic_cup" && c.kind !== "continental_cup") return c;
    if (!STOCK_NAME.test(`${c.name} ${c.shortName}`)) return c;
    const title = generateCupTitle(saveId, c.leagueId, c.kind);
    return { ...c, name: title.name, shortName: title.shortName };
  });
}

export function competitionById(state: { competitions?: Competition[] }, id: string): Competition | undefined {
  return state.competitions?.find((c) => c.id === id);
}

export function competitionLabel(
  state: { competitions?: Competition[] },
  competitionId: string | undefined,
): string {
  if (!competitionId || competitionId === LEAGUE_COMPETITION_ID) return "League";
  return competitionById(state, competitionId)?.shortName ?? competitionId;
}
