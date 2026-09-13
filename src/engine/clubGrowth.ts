import { isLeagueFixture } from "./fixtures";
import { fairTicketPrice, canDoGroundWorks, canExpandStadium, MAX_TRAINING_LEVEL, STADIUM_EXPAND_SEATS } from "./stadiumPolicy";
import { hashString, mulberry32, randInt } from "./rng";
import type { Club, Fixture, GameState, LeagueRow } from "./types";

export type LeagueStartProfile = {
  reputation: number;
  stadiumCapacity: number;
  ticketPrice: number;
  balance: number;
};

export function leagueStartProfile(leagueId?: string): LeagueStartProfile {
  switch (leagueId) {
    case "nusantara-championship":
      return { reputation: 52, stadiumCapacity: 13000, ticketPrice: 36, balance: 1_100_000 };
    case "coral-islands":
      return { reputation: 48, stadiumCapacity: 11000, ticketPrice: 32, balance: 900_000 };
    case "archipelago-premier":
    default:
      return { reputation: 58, stadiumCapacity: 16000, ticketPrice: 42, balance: 1_500_000 };
  }
}

/** Small per-club jitter so squads are not byte-identical, but the league starts fair. */
export function normalizeLeagueClub(club: Club, leagueId: string | undefined, saveId: string): Club {
  const base = leagueStartProfile(leagueId);
  const rng = mulberry32(hashString(`${saveId}:league-start:${club.id}`));
  const rep = base.reputation + randInt(rng, -2, 2);
  const capacity = base.stadiumCapacity + randInt(rng, -400, 400);
  const balance = base.balance + randInt(rng, -80_000, 80_000);
  return {
    ...club,
    reputation: rep,
    stadiumCapacity: capacity,
    ticketPrice: fairTicketPrice(rep),
    balance,
    trainingGroundLevel: 1,
    nutritionPlan: "standard",
    marketingBoostDays: 0,
    marketingBoostPct: 0,
  };
}

export function clubToSeed(club: Club) {
  return {
    id: club.id,
    name: club.name,
    shortName: club.shortName,
    color: club.color,
    reputation: club.reputation,
    stadiumCapacity: club.stadiumCapacity,
    ticketPrice: club.ticketPrice,
    balance: club.balance,
  };
}

export function leagueClubIds(state: GameState): Set<string> {
  const guest = new Set(state.guestClubIds ?? []);
  return new Set(state.clubs.filter((c) => !guest.has(c.id)).map((c) => c.id));
}

export function matchReputationDelta(homeGoals: number, awayGoals: number): { home: number; away: number } {
  if (homeGoals === awayGoals) return { home: 0, away: 0 };
  return homeGoals > awayGoals ? { home: 1, away: -1 } : { home: -1, away: 1 };
}

export function applyMatchReputation(state: GameState, fixture: Fixture): GameState {
  if (!fixture.played || fixture.homeGoals == null || fixture.awayGoals == null) return state;
  if (!isLeagueFixture(fixture)) return state;
  const leagueIds = leagueClubIds(state);
  if (!leagueIds.has(fixture.homeClubId) || !leagueIds.has(fixture.awayClubId)) return state;
  const delta = matchReputationDelta(fixture.homeGoals, fixture.awayGoals);
  return {
    ...state,
    clubs: state.clubs.map((c) => {
      if (c.id === fixture.homeClubId) return { ...c, reputation: clampRep(c.reputation + delta.home) };
      if (c.id === fixture.awayClubId) return { ...c, reputation: clampRep(c.reputation + delta.away) };
      return c;
    }),
  };
}

export function applySeasonReputation(state: GameState, table: LeagueRow[]): GameState {
  const leagueIds = leagueClubIds(state);
  const n = table.length;
  const repByClub = new Map<string, number>();
  for (let i = 0; i < table.length; i += 1) {
    const row = table[i]!;
    if (!leagueIds.has(row.clubId)) continue;
    let delta = 0;
    if (i === 0) delta = 3;
    else if (i === 1) delta = 2;
    else if (i === 2) delta = 1;
    else if (i >= n - 3) delta = -2;
    else if (i >= n - 6) delta = -1;
    repByClub.set(row.clubId, delta);
  }
  return {
    ...state,
    clubs: state.clubs.map((c) => {
      const delta = repByClub.get(c.id);
      return delta ? { ...c, reputation: clampRep(c.reputation + delta) } : c;
    }),
  };
}

function clampRep(rep: number): number {
  return Math.max(35, Math.min(95, rep));
}

function trainingUpgradeCost(level: number): number {
  return 150_000 * level;
}

function stadiumExpandCost(club: Club): number {
  return Math.round(club.stadiumCapacity * 42 + (club.trainingGroundLevel ?? 1) * 80_000);
}

/** AI rivals invest in training and stands when they can afford it. */
export function simulateAiClubManagement(state: GameState, day: number): GameState {
  if (!canDoGroundWorks(state)) return state;
  if (day % 7 !== 0) return state;

  const leagueIds = leagueClubIds(state);
  const rng = mulberry32(hashString(`${state.saveId}:ai-clubs:${day}`));
  let clubs = state.clubs;
  let news = state.news;

  for (const club of clubs) {
    if (club.id === state.userClubId || !leagueIds.has(club.id)) continue;

    const level = club.trainingGroundLevel ?? 1;
    const trainCost = trainingUpgradeCost(level);
    if (level < MAX_TRAINING_LEVEL && club.balance >= trainCost * 1.15 && rng() < 0.22) {
      clubs = clubs.map((c) =>
        c.id === club.id
          ? { ...c, trainingGroundLevel: level + 1, balance: c.balance - trainCost }
          : c,
      );
      continue;
    }

    const fresh = clubs.find((c) => c.id === club.id)!;
    const expandCost = stadiumExpandCost(fresh);
    if (
      canExpandStadium(state, fresh) &&
      fresh.balance >= expandCost * 1.2 &&
      fresh.stadiumCapacity < 22_000 &&
      rng() < 0.12
    ) {
      const nextCap = fresh.stadiumCapacity + STADIUM_EXPAND_SEATS;
      clubs = clubs.map((c) =>
        c.id === fresh.id
          ? {
              ...c,
              stadiumCapacity: nextCap,
              balance: c.balance - expandCost,
              reputation: clampRep(c.reputation + 1),
            }
          : c,
      );
      if (rng() < 0.35) {
        news = [
          {
            id: `${state.saveId}-ai-std-${fresh.id}-${day}`,
            day,
            title: `${fresh.shortName} expand stands`,
            body: `${fresh.name} added ${STADIUM_EXPAND_SEATS.toLocaleString()} seats. Capacity is now ${nextCap.toLocaleString()}.`,
          },
          ...news,
        ].slice(0, 40);
      }
    }
  }

  return clubs === state.clubs && news === state.news ? state : { ...state, clubs, news };
}
