import clubsSeed from "../data/seed/clubs.json";
import { BALANCE_VERSION, DIFFICULTY, type Difficulty } from "./difficulty";
import { normalizeLeagueClub, clubToSeed } from "./clubGrowth";
import { seedDeskMarkets } from "./clubOps";
import { buildSeasonCompetitions } from "./cups";
import { primeCommercialInbox } from "./worldSim";
import { seedStaff, seedStaffMarket } from "./staff";
import { roundRobinFixtures } from "./fixtures";
import { generateAttributes } from "./ratings";
import { hashString, mulberry32, pick, randInt } from "./rng";
import { applyFormation } from "./tactics";
import { assignContract } from "./contracts";
import { assignClubShirts } from "./shirtNumbers";
import type { Club, Formation, GameState, Player, Position } from "./types";

export const LEAGUE_SIZE = 20;
export const RELEGATION_SPOTS = 3;

export type LeagueInfo = {
  id: string;
  name: string;
  shortName: string;
  size: number;
  relegationSpots: number;
  blurb: string;
};

export const LEAGUES: LeagueInfo[] = [
  {
    id: "archipelago-premier",
    name: "Archipelago Premier",
    shortName: "Premier",
    size: 20,
    relegationSpots: 3,
    blurb: "Top flight. 20 clubs, 38 matchdays. Bottom three are replaced.",
  },
  {
    id: "nusantara-championship",
    name: "Nusantara Championship",
    shortName: "Championship",
    size: 16,
    relegationSpots: 2,
    blurb: "Second tier. 16 clubs, even calendar. Bottom two are replaced.",
  },
  {
    id: "coral-islands",
    name: "Coral Islands League",
    shortName: "Islands",
    size: 8,
    relegationSpots: 1,
    blurb: "Short island circuit. 8 clubs, 14 matchdays. Bottom club is replaced.",
  },
];

export function leagueById(id: string | undefined): LeagueInfo {
  return LEAGUES.find((l) => l.id === id) ?? LEAGUES[0];
}

export function relegationSpotsFor(clubCount: number, leagueId?: string): number {
  const named = leagueById(leagueId);
  if (leagueId && named.size === clubCount) return named.relegationSpots;
  if (clubCount <= 10) return 1;
  if (clubCount <= 18) return 2;
  return 3;
}

const FIRST_NAMES = [
  "Andi", "Bima", "Cahya", "Dimas", "Eko", "Fajar", "Gilang", "Hadi",
  "Irwan", "Joko", "Krisna", "Lukas", "Made", "Nanda", "Omar", "Putra",
  "Rafi", "Satria", "Tegar", "Umar", "Vino", "Wahyu", "Yoga", "Zaki",
  "Arief", "Bagus", "Dion", "Farhan", "Galih", "Haris",
];

const LAST_NAMES = [
  "Santoso", "Wijaya", "Pratama", "Nugroho", "Saputra", "Hidayat", "Gunawan",
  "Kusuma", "Rahman", "Putra", "Halim", "Tan", "Lim", "Wong", "Iskandar",
  "Siregar", "Nasution", "Utami", "Mahendra", "Kurniawan", "Aditya", "Fauzi",
];

const NATIONALITIES = ["IDN", "SGP", "MYS", "THA", "VNM", "PHL", "AUS", "JPN", "KOR"];

const POSITION_PLAN: Position[] = [
  "GK", "GK",
  "DF", "DF", "DF", "DF", "DF", "DF",
  "MF", "MF", "MF", "MF", "MF", "MF",
  "FW", "FW", "FW", "FW", "FW", "FW",
];

export type ClubSeed = {
  id: string;
  name: string;
  shortName: string;
  color: string;
  reputation: number;
  stadiumCapacity: number;
  ticketPrice: number;
  balance: number;
};

export const CATALOG_CLUBS = clubsSeed as ClubSeed[];
/** Job offers on the new-game screen (full catalog). */
export const SEED_CLUBS = CATALOG_CLUBS;

export function catalogClub(id: string): ClubSeed | undefined {
  return CATALOG_CLUBS.find((c) => c.id === id);
}

export function pickLeagueClubIds(userClubId: string, saveId: string, size = LEAGUE_SIZE): string[] {
  if (!catalogClub(userClubId)) throw new Error(`Unknown club: ${userClubId}`);
  const rest = CATALOG_CLUBS.map((c) => c.id).filter((id) => id !== userClubId);
  const rng = mulberry32(hashString(`${saveId}:league`));
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = rest[i];
    rest[i] = rest[j];
    rest[j] = tmp;
  }
  const picked = [userClubId, ...rest.slice(0, Math.max(0, size - 1))];
  if (picked.length < size) {
    throw new Error(`Club catalog is too small for a ${size}-team league`);
  }
  return picked;
}

export function clubFromSeed(seed: ClubSeed, formation: Formation = "4-3-3"): Club {
  return {
    id: seed.id,
    name: seed.name,
    shortName: seed.shortName,
    color: seed.color,
    balance: seed.balance,
    reputation: seed.reputation,
    stadiumCapacity: seed.stadiumCapacity,
    ticketPrice: seed.ticketPrice,
    formation,
    trainingGroundLevel: 1,
    nutritionPlan: "standard",
    marketingBoostDays: 0,
    marketingBoostPct: 0,
  };
}

export function makePlayer(rng: () => number, club: ClubSeed, index: number, season = 1, bias = 0): Player {
  const position = POSITION_PLAN[index] ?? "MF";
  const age = randInt(rng, 18, 34);
  const attrs = generateAttributes(rng, position, age, club.reputation, bias);
  return assignContract(
    {
      id: `${club.id}-p${index + 1}`,
      clubId: club.id,
      name: `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`,
      age,
      nationality: pick(rng, NATIONALITIES),
      position,
      ...attrs,
      fitness: randInt(rng, 78, 100),
      sharpness: randInt(rng, 60, 90),
      morale: randInt(rng, 55, 85),
      form: randInt(rng, 8, 14),
      isStarter: false,
      squadOrder: index,
      injuredDays: 0,
      listedForSale: false,
    },
    season,
  );
}

/** `bias` tilts computer squads by difficulty (see DIFFICULTY.aiBias); the user's squad always uses 0. */
export function buildSquad(saveId: string, seed: ClubSeed, formation: Formation, season = 1, bias = 0): Player[] {
  const rng = mulberry32(hashString(`${saveId}:${seed.id}:squad`));
  const squad = POSITION_PLAN.map((_, i) => makePlayer(rng, seed, i, season, bias));
  return assignClubShirts(applyFormation(squad, seed.id, formation), seed.id);
}

export function createNewGame(input: {
  userClubId: string;
  managerName: string;
  saveName?: string;
  saveId?: string;
  formation?: Formation;
  leagueId?: string;
  difficulty?: Difficulty;
}): GameState {
  const clubSeed = catalogClub(input.userClubId);
  const difficulty = input.difficulty ?? "normal";
  const aiBias = DIFFICULTY[difficulty].aiBias;
  if (!clubSeed) throw new Error(`Unknown club: ${input.userClubId}`);

  const saveId = input.saveId ?? crypto.randomUUID();
  const formation = input.formation ?? "4-3-3";
  const league = leagueById(input.leagueId);
  const leagueIds = pickLeagueClubIds(input.userClubId, saveId, league.size);
  const reserveClubIds = CATALOG_CLUBS.map((c) => c.id).filter((id) => !leagueIds.includes(id));
  const staff = seedStaff(saveId);

  const clubs: Club[] = leagueIds.map((id) => {
    const seed = catalogClub(id)!;
    const raw = clubFromSeed(seed, id === input.userClubId ? formation : "4-3-3");
    return normalizeLeagueClub(raw, league.id, saveId);
  });

  let players: Player[] = [];
  for (const club of clubs) {
    players = players.concat(buildSquad(saveId, clubToSeed(club), club.formation, 1, club.id === input.userClubId ? 0 : aiBias));
  }

  const fixtures = roundRobinFixtures(clubs.map((c) => c.id), 1);
  const cups = buildSeasonCompetitions(
    league.id,
    1,
    clubs.map((c) => c.id),
    reserveClubIds,
    saveId,
  );
  const allFixtures = [...fixtures, ...cups.fixtures];
  const allClubs = [...clubs, ...cups.clubs.filter((c) => !clubs.some((x) => x.id === c.id))];
  let allPlayers = players;
  for (const p of cups.players) {
    if (!allPlayers.some((x) => x.id === p.id)) allPlayers = allPlayers.concat(p);
  }
  const saveName = input.saveName?.trim() || `${clubSeed.shortName} · ${input.managerName}`;

  return primeCommercialInbox({
    saveId,
    saveName,
    difficulty,
    balanceVersion: BALANCE_VERSION,
    managerName: input.managerName.trim() || "Gaffer",
    userClubId: input.userClubId,
    season: 1,
    day: 1,
    clubs: allClubs,
    players: allPlayers,
    fixtures: allFixtures,
    competitions: cups.competitions,
    guestClubIds: cups.foreignClubIds,
    reserveClubIds,
    leagueId: league.id,
    leagueName: league.name,
    news: [
      {
        id: `${saveId}-news-0`,
        day: 1,
        title: "New gaffer in the building",
        body: `${input.managerName.trim() || "Gaffer"} takes charge of ${clubSeed.name} in the ${league.name} (${league.size} clubs). ${cups.competitions.map((c) => c.name).join(" and ")} run alongside the league.`,
      },
    ],
    lastMatchEvents: [],
    sponsorships: [],
    ledger: [],
    lastMatchReport: null,
    matchReports: [],
    proposals: [],
    roundResults: [],
    lastWorldDay: 0,
    staff,
    staffMarket: seedStaffMarket(saveId, 1, staff.map((s) => s.name)),
    ...seedDeskMarkets(saveId, 1),
  });
}
