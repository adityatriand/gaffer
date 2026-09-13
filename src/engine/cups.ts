import { cupConfigForLeague, isContinentalCupId, LEAGUE_COMPETITION_ID, namedCup, type Competition } from "./competitions";
import { fixtureScheduledDay } from "./fixtures";
import { standingsFromFixtures } from "./league";
import { hashString, mulberry32 } from "./rng";
import { buildSquad, catalogClub, clubFromSeed } from "./seed";
import type { Club, Fixture, GameState, LeagueRow, Player } from "./types";

export const GROUP_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;

export const DOMESTIC_CUP_ROUND_DAYS: Record<string, number> = {
  GRP: 11,
  QF: 53,
  SF: 67,
  F: 81,
};

export const CONTINENTAL_CUP_ROUND_DAYS: Record<string, number> = {
  GRP: 15,
  SF: 57,
  F: 71,
};

const DOMESTIC_GROUP_DAYS = [11, 18, 25, 32, 39];
const CONTINENTAL_GROUP_DAYS = [15, 29, 43];

const ROUND_ORDER = ["GRP", "R1", "R2", "R3", "QF", "SF", "F"] as const;

export function nextCupRound(round: string): string | null {
  const i = ROUND_ORDER.indexOf(round as (typeof ROUND_ORDER)[number]);
  if (i < 0 || i >= ROUND_ORDER.length - 1) return null;
  return ROUND_ORDER[i + 1];
}

export function cupRoundDay(competitionId: string, round: string): number {
  if (isContinentalCupId(competitionId)) {
    return CONTINENTAL_CUP_ROUND_DAYS[round] ?? 140;
  }
  return DOMESTIC_CUP_ROUND_DAYS[round] ?? 140;
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Single round-robin rounds (bye skipped). */
function groupRounds(clubIds: string[]): { home: string; away: string }[][] {
  const n = clubIds.length;
  if (n < 2) return [];
  const odd = n % 2 === 1;
  const rotation = odd ? [...clubIds] : clubIds.slice(1);
  const rounds = odd ? n : n - 1;
  const half = (odd ? n + 1 : n) / 2;
  const BYE = "__bye__";
  const out: { home: string; away: string }[][] = [];
  for (let round = 0; round < rounds; round += 1) {
    const teams = odd ? [BYE, ...rotation] : [clubIds[0], ...rotation];
    const pairs: { home: string; away: string }[] = [];
    for (let i = 0; i < half; i += 1) {
      const a = teams[i];
      const b = teams[teams.length - 1 - i];
      if (a === BYE || b === BYE) continue;
      if (round % 2 === 0) pairs.push({ home: a, away: b });
      else pairs.push({ home: b, away: a });
    }
    out.push(pairs);
    rotation.unshift(rotation.pop() as string);
  }
  return out;
}

export function groupLayout(teamCount: number): { groups: number; size: number } {
  if (teamCount <= 5) return { groups: 1, size: teamCount };
  if (teamCount <= 8) return { groups: 2, size: 4 };
  if (teamCount <= 16) return { groups: 4, size: 4 };
  return { groups: 5, size: 4 };
}

export function generateGroupStage(
  clubIds: string[],
  competition: Competition,
  saveId: string,
): Fixture[] {
  const rng = mulberry32(hashString(`${saveId}:${competition.id}:groups`));
  const shuffled = shuffle(clubIds, rng);
  const layout = groupLayout(shuffled.length);
  const take = Math.min(shuffled.length, layout.groups * layout.size);
  const pool = shuffled.slice(0, take);
  const days = isContinentalCupId(competition.id) ? CONTINENTAL_GROUP_DAYS : DOMESTIC_GROUP_DAYS;
  const fixtures: Fixture[] = [];
  for (let g = 0; g < layout.groups; g += 1) {
    const start = g * layout.size;
    const teams = pool.slice(start, start + layout.size);
    if (teams.length < 2) continue;
    const letter = GROUP_LETTERS[g]!;
    const rounds = groupRounds(teams);
    rounds.forEach((pairs, ri) => {
      const day = days[ri] ?? (days[days.length - 1]! + (ri - days.length + 1) * 7);
      pairs.forEach((pair, i) => {
        fixtures.push({
          id: `${saveId}-s${competition.season}-${competition.id}-G${letter}-${ri}-${i}`,
          season: competition.season,
          matchday: day,
          scheduledDay: day,
          competitionId: competition.id,
          cupRound: "GRP",
          groupId: letter,
          homeClubId: pair.home,
          awayClubId: pair.away,
          played: false,
          homeGoals: null,
          awayGoals: null,
          playedOnDay: null,
        });
      });
    });
  }
  return fixtures;
}

export function pairKnockoutRound(
  teamIds: string[],
  round: string,
  competitionId: string,
  season: number,
  saveId: string,
  startIdx = 0,
): Fixture[] {
  const teams = [...teamIds];
  const fixtures: Fixture[] = [];
  let idx = startIdx;
  let bye: string | undefined;
  if (teams.length % 2 === 1) {
    bye = teams.pop();
  }
  for (let i = 0; i < teams.length; i += 2) {
    const home = teams[i];
    const away = teams[i + 1];
    const day = cupRoundDay(competitionId, round);
    fixtures.push({
      id: `${saveId}-s${season}-${competitionId}-${round}-${idx}`,
      season,
      matchday: day,
      scheduledDay: day,
      competitionId,
      cupRound: round,
      homeClubId: home,
      awayClubId: away,
      played: false,
      homeGoals: null,
      awayGoals: null,
      playedOnDay: null,
    });
    idx += 1;
  }
  if (bye) {
    const day = cupRoundDay(competitionId, round);
    fixtures.push({
      id: `${saveId}-s${season}-${competitionId}-${round}-bye-${bye}`,
      season,
      matchday: day,
      scheduledDay: day,
      competitionId,
      cupRound: round,
      homeClubId: bye,
      awayClubId: bye,
      played: true,
      homeGoals: 1,
      awayGoals: 0,
      playedOnDay: day,
    });
  }
  return fixtures;
}

function winnersOfRound(fixtures: Fixture[], rng: () => number): string[] {
  const winners: string[] = [];
  for (const fx of fixtures) {
    if (!fx.played || fx.homeGoals == null || fx.awayGoals == null) continue;
    if (fx.homeClubId === fx.awayClubId) {
      winners.push(fx.homeClubId);
      continue;
    }
    if (fx.homeGoals > fx.awayGoals) winners.push(fx.homeClubId);
    else if (fx.awayGoals > fx.homeGoals) winners.push(fx.awayClubId);
    else winners.push(rng() < 0.54 ? fx.homeClubId : fx.awayClubId);
  }
  return winners;
}

export function cupGroupTables(state: GameState, competitionId: string): { groupId: string; rows: LeagueRow[] }[] {
  const grp = cupFixturesForCompetition(state, competitionId).filter((f) => f.cupRound === "GRP");
  const letters = [...new Set(grp.map((f) => f.groupId).filter(Boolean))] as string[];
  return letters
    .sort((a, b) => a.localeCompare(b))
    .map((groupId) => {
      const fixtures = grp.filter((f) => f.groupId === groupId);
      const clubIds = [...new Set(fixtures.flatMap((f) => [f.homeClubId, f.awayClubId]))];
      return {
        groupId,
        rows: standingsFromFixtures(state.clubs, fixtures, clubIds),
      };
    });
}

/** Seed order for first knockout round after groups (crossing: A1-B2, B1-A2, …). */
export function groupKnockoutSeeds(state: GameState, competitionId: string): string[] {
  const tables = cupGroupTables(state, competitionId);
  if (!tables.length) return [];
  const perGroup = tables.length >= 4 ? 2 : tables.length >= 2 ? 2 : Math.min(2, tables[0]!.rows.length);
  const firsts: string[] = [];
  const seconds: { id: string; pts: number; gd: number; gf: number }[] = [];
  for (const t of tables) {
    const top = t.rows.slice(0, perGroup);
    if (top[0]) firsts.push(top[0].clubId);
    if (perGroup >= 2 && top[1]) {
      seconds.push({ id: top[1].clubId, pts: top[1].pts, gd: top[1].gd, gf: top[1].gf });
    }
  }
  if (tables.length === 5) {
    // 5 winners + 3 best runners-up
    seconds.sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf);
    const bestSeconds = seconds.slice(0, 3).map((s) => s.id);
    return [...firsts, ...bestSeconds].slice(0, 8);
  }
  if (tables.length === 1) {
    return tables[0]!.rows.slice(0, 2).map((r) => r.clubId);
  }
  // Cross pair into flat list for pairKnockoutRound: A1,B2,B1,A2,C1,D2,D1,C2
  const seeds: string[] = [];
  for (let i = 0; i < tables.length; i += 2) {
    const left = tables[i];
    const right = tables[i + 1];
    if (!left) continue;
    if (!right) {
      seeds.push(...left.rows.slice(0, perGroup).map((r) => r.clubId));
      continue;
    }
    const a1 = left.rows[0]?.clubId;
    const a2 = left.rows[1]?.clubId;
    const b1 = right.rows[0]?.clubId;
    const b2 = right.rows[1]?.clubId;
    if (a1 && b2) {
      seeds.push(a1, b2);
    } else if (a1) seeds.push(a1);
    if (b1 && a2) {
      seeds.push(b1, a2);
    } else if (b1) seeds.push(b1);
  }
  return seeds;
}

function knockoutRoundForQualifiers(count: number): string {
  if (count >= 8) return "QF";
  if (count >= 4) return "SF";
  return "F";
}

export function maybeAdvanceCupRound(state: GameState, competitionId: string): GameState {
  if (competitionId === LEAGUE_COMPETITION_ID) return state;
  const cupFixtures = state.fixtures.filter((f) => f.competitionId === competitionId);
  if (!cupFixtures.length) return state;

  const rounds = [...new Set(cupFixtures.map((f) => f.cupRound).filter(Boolean))] as string[];
  const lastRound = rounds.sort(
    (a, b) =>
      ROUND_ORDER.indexOf(a as (typeof ROUND_ORDER)[number]) -
      ROUND_ORDER.indexOf(b as (typeof ROUND_ORDER)[number]),
  )[rounds.length - 1];
  if (!lastRound) return state;

  if (lastRound === "GRP") {
    const grp = cupFixtures.filter((f) => f.cupRound === "GRP" && f.homeClubId !== f.awayClubId);
    if (grp.some((f) => !f.played)) return state;
    const seeds = groupKnockoutSeeds(state, competitionId);
    if (seeds.length < 2) return state;
    const nextRound = knockoutRoundForQualifiers(seeds.length);
    if (cupFixtures.some((f) => f.cupRound === nextRound)) return state;
    const existingIds = new Set(state.fixtures.map((f) => f.id));
    let batch = pairKnockoutRound(seeds, nextRound, competitionId, state.season, state.saveId, cupFixtures.length);
    batch = batch.filter((f) => !existingIds.has(f.id));
    const comp = state.competitions?.find((c) => c.id === competitionId);
    const title = comp?.name ?? competitionId;
    return {
      ...state,
      fixtures: [...state.fixtures, ...batch],
      news: [
        {
          id: `${state.saveId}-cup-${competitionId}-${nextRound}-${state.day}`,
          day: state.day,
          title: `${title} knockout draw`,
          body: `Group stage done. ${seeds.length} clubs into ${nextRound} on day ${cupRoundDay(competitionId, nextRound)}.`,
        },
        ...state.news,
      ].slice(0, 40),
    };
  }

  const lastFixtures = cupFixtures.filter((f) => f.cupRound === lastRound && f.homeClubId !== f.awayClubId);
  if (lastFixtures.some((f) => !f.played)) return state;

  const winners = winnersOfRound(lastFixtures, mulberry32(hashString(`${state.saveId}:${competitionId}:${lastRound}:winners`)));
  if (winners.length <= 1) return state;

  const nextRound = nextCupRound(lastRound);
  if (!nextRound || nextRound === "GRP") return state;
  if (cupFixtures.some((f) => f.cupRound === nextRound)) return state;

  const existingIds = new Set(state.fixtures.map((f) => f.id));
  let batch = pairKnockoutRound(
    winners,
    nextRound,
    competitionId,
    state.season,
    state.saveId,
    cupFixtures.length,
  );
  batch = batch.filter((f) => !existingIds.has(f.id));

  const comp = state.competitions?.find((c) => c.id === competitionId);
  const title = comp?.name ?? competitionId;
  return {
    ...state,
    fixtures: [...state.fixtures, ...batch],
    news: [
      {
        id: `${state.saveId}-cup-${competitionId}-${nextRound}-${state.day}`,
        day: state.day,
        title: `${title} ${nextRound} draw`,
        body: `${winners.length} clubs advance. ${batch.filter((f) => !f.played).length} ties scheduled for day ${cupRoundDay(competitionId, nextRound)}.`,
      },
      ...state.news,
    ].slice(0, 40),
  };
}

export function advanceAllCups(state: GameState): GameState {
  let next = state;
  for (const comp of state.competitions ?? []) {
    if (comp.kind === "league") continue;
    next = maybeAdvanceCupRound(next, comp.id);
  }
  return next;
}

export function domesticCupCompetition(
  leagueId: string | undefined,
  season: number,
  saveId: string,
): Competition {
  return namedCup(saveId, leagueId, season, "domestic_cup");
}

export function continentalCupCompetition(
  leagueId: string | undefined,
  season: number,
  saveId: string,
): Competition {
  return namedCup(saveId, leagueId, season, "continental_cup");
}

export function generateDomesticCupFixtures(clubIds: string[], competition: Competition, saveId: string): Fixture[] {
  return generateGroupStage(clubIds, competition, saveId);
}

export function generateContinentalCupFixtures(
  entrants: string[],
  competition: Competition,
  saveId: string,
): Fixture[] {
  return generateGroupStage(entrants, competition, saveId);
}

export function pickContinentalForeignClubs(
  leagueClubIds: string[],
  reserveIds: string[],
  slots: number,
  saveId: string,
): string[] {
  const pool = reserveIds.filter((id) => !leagueClubIds.includes(id) && catalogClub(id));
  const rng = mulberry32(hashString(`${saveId}:continental:foreign`));
  const shuffled = shuffle(pool, rng);
  return shuffled
    .sort((a, b) => (catalogClub(b)?.reputation ?? 0) - (catalogClub(a)?.reputation ?? 0))
    .slice(0, slots);
}

export function pickContinentalQualifiers(leagueClubIds: string[], slots: number, saveId: string): string[] {
  const rng = mulberry32(hashString(`${saveId}:continental:qualifiers`));
  return [...leagueClubIds]
    .sort((a, b) => {
      const ar = catalogClub(a)?.reputation ?? 0;
      const br = catalogClub(b)?.reputation ?? 0;
      if (br !== ar) return br - ar;
      return rng() - 0.5;
    })
    .slice(0, slots);
}

export function attachForeignClubs(
  state: Pick<GameState, "saveId" | "season" | "clubs" | "players">,
  foreignIds: string[],
): { clubs: Club[]; players: Player[] } {
  let clubs = [...state.clubs];
  let players = [...state.players];
  const have = new Set(clubs.map((c) => c.id));
  for (const id of foreignIds) {
    if (have.has(id)) continue;
    const seed = catalogClub(id);
    if (!seed) continue;
    const club = clubFromSeed(seed);
    clubs.push(club);
    players = players.concat(buildSquad(state.saveId, seed, club.formation, state.season));
    have.add(id);
  }
  return { clubs, players };
}

export function buildSeasonCompetitions(
  leagueId: string | undefined,
  season: number,
  leagueClubIds: string[],
  reserveIds: string[],
  saveId: string,
): {
  competitions: Competition[];
  fixtures: Fixture[];
  clubs: Club[];
  players: Player[];
  foreignClubIds: string[];
} {
  const cfg = cupConfigForLeague(leagueId);
  const domestic = domesticCupCompetition(leagueId, season, saveId);
  const continental = continentalCupCompetition(leagueId, season, saveId);

  const domesticFixtures = generateDomesticCupFixtures(leagueClubIds, domestic, saveId);

  const qualifiers = pickContinentalQualifiers(leagueClubIds, cfg.continentalSlots, saveId);
  const foreignNeeded = Math.max(0, 8 - qualifiers.length);
  const foreignIds = pickContinentalForeignClubs(leagueClubIds, reserveIds, Math.max(cfg.continentalSlots, foreignNeeded), saveId);
  const entrants = [...qualifiers, ...foreignIds].slice(0, 8);
  const continentalFixtures = entrants.length >= 2 ? generateContinentalCupFixtures(entrants, continental, saveId) : [];

  const { clubs, players } = attachForeignClubs(
    { saveId, season, clubs: [], players: [] },
    foreignIds.filter((id) => !leagueClubIds.includes(id)),
  );

  return {
    competitions: [domestic, continental],
    fixtures: [...domesticFixtures, ...continentalFixtures],
    clubs,
    players,
    foreignClubIds: foreignIds.filter((id) => !leagueClubIds.includes(id)),
  };
}

export function cupFixturesForCompetition(state: GameState, competitionId: string): Fixture[] {
  return state.fixtures
    .filter((f) => f.competitionId === competitionId)
    .sort((a, b) => fixtureScheduledDay(a) - fixtureScheduledDay(b) || a.id.localeCompare(b.id));
}

export function cupBracketRounds(state: GameState, competitionId: string): { round: string; fixtures: Fixture[] }[] {
  const fixtures = cupFixturesForCompetition(state, competitionId);
  const rounds = [...new Set(fixtures.map((f) => f.cupRound).filter(Boolean))] as string[];
  return rounds
    .sort((a, b) => ROUND_ORDER.indexOf(a as (typeof ROUND_ORDER)[number]) - ROUND_ORDER.indexOf(b as (typeof ROUND_ORDER)[number]))
    .map((round) => ({ round, fixtures: fixtures.filter((f) => f.cupRound === round) }));
}

export function userStillInCup(state: GameState, competitionId: string): boolean {
  const fx = cupFixturesForCompetition(state, competitionId);
  return fx.some(
    (f) =>
      !f.played &&
      f.homeClubId !== f.awayClubId &&
      (f.homeClubId === state.userClubId || f.awayClubId === state.userClubId),
  );
}

export type CupBracketTie = {
  id: string;
  homeClubId: string;
  awayClubId: string;
  homeGoals: number | null;
  awayGoals: number | null;
  played: boolean;
  scheduledDay: number;
  isBye: boolean;
  winnerId: string | null;
};

export type CupKnockoutRoundView = {
  round: string;
  ties: CupBracketTie[];
};

export type CupCompetitionView = {
  groups: { groupId: string; rows: LeagueRow[] }[];
  groupStageStarted: boolean;
  groupStageComplete: boolean;
  knockoutRounds: CupKnockoutRoundView[];
};

export function fixtureWinner(fx: Pick<Fixture, "played" | "homeClubId" | "awayClubId" | "homeGoals" | "awayGoals">): string | null {
  if (!fx.played || fx.homeGoals == null || fx.awayGoals == null) return null;
  if (fx.homeClubId === fx.awayClubId) return fx.homeClubId;
  if (fx.homeGoals > fx.awayGoals) return fx.homeClubId;
  if (fx.awayGoals > fx.homeGoals) return fx.awayClubId;
  return null;
}

export function cupCompetitionView(state: GameState, competitionId: string): CupCompetitionView {
  const fixtures = cupFixturesForCompetition(state, competitionId);
  const groups = cupGroupTables(state, competitionId);
  const grpReal = fixtures.filter((f) => f.cupRound === "GRP" && f.homeClubId !== f.awayClubId);
  const groupStageStarted = fixtures.some((f) => f.cupRound === "GRP");
  const groupStageComplete = grpReal.length > 0 && grpReal.every((f) => f.played);

  const knockoutRoundIds = [
    ...new Set(fixtures.filter((f) => f.cupRound && f.cupRound !== "GRP").map((f) => f.cupRound!)),
  ].sort(
    (a, b) =>
      ROUND_ORDER.indexOf(a as (typeof ROUND_ORDER)[number]) -
      ROUND_ORDER.indexOf(b as (typeof ROUND_ORDER)[number]),
  );

  const knockoutRounds = knockoutRoundIds.map((round) => ({
    round,
    ties: fixtures
      .filter((f) => f.cupRound === round)
      .map((f) => ({
        id: f.id,
        homeClubId: f.homeClubId,
        awayClubId: f.awayClubId,
        homeGoals: f.homeGoals,
        awayGoals: f.awayGoals,
        played: f.played,
        scheduledDay: f.scheduledDay ?? f.matchday,
        isBye: f.homeClubId === f.awayClubId,
        winnerId: fixtureWinner(f),
      })),
  }));

  return {
    groups,
    groupStageStarted,
    groupStageComplete,
    knockoutRounds,
  };
}
