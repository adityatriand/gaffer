import { prependNews } from "./clubOps";
import { normalizeLeagueClub, clubToSeed, applySeasonReputation } from "./clubGrowth";
import { buildSeasonCompetitions } from "./cups";
import { applySeasonPrizes } from "./rewards";
import { clubFromSeed, buildSquad, catalogClub, CATALOG_CLUBS, relegationSpotsFor, type ClubSeed } from "./seed";
import { roundRobinFixtures } from "./fixtures";
import { leagueTable } from "./league";
import { hashString, mulberry32, randInt } from "./rng";
import { overall } from "./ratings";
import { difficultyOf } from "./difficulty";
import { returnDueLoans } from "./transfers";
import type { GameState, LeagueRow, Player } from "./types";

export function relegatedClubIds(table: LeagueRow[], userClubId: string, count?: number): string[] {
  const spots = count ?? 3;
  const fromBottom = [...table].reverse();
  const out: string[] = [];
  for (const row of fromBottom) {
    if (out.length >= spots) break;
    if (row.clubId === userClubId) continue;
    out.push(row.clubId);
  }
  return out;
}

const OUTFIELD = ["pace", "shooting", "passing", "dribbling", "defending", "physical"] as const;

/** A year older for every club: under-24s grow toward potential, 31+ lose pace and physicality. */
export function developPlayers(players: Player[], saveId: string, season: number): Player[] {
  const rng = mulberry32(hashString(`${saveId}:dev:${season}`));
  return players.map((p) => {
    if (p.clubId === "free-agent") return p;
    const next: Player = { ...p, age: p.age + 1 };
    if (p.age < 24 && overall(p) < p.potential) {
      const keys = p.position === "GK" ? (["goalkeeping", "physical"] as const) : OUTFIELD;
      for (const key of keys) next[key] = Math.min(20, next[key] + randInt(rng, 0, 1));
    }
    if (p.age >= 31) {
      next.pace = Math.max(1, next.pace - randInt(rng, 1, 2));
      next.physical = Math.max(1, next.physical - randInt(rng, 1, 2));
    }
    return next;
  });
}

export function startNextSeason(state: GameState): GameState {
  const awarded = applySeasonPrizes(state);
  const withRep = applySeasonReputation(awarded, leagueTable(awarded.clubs, awarded.fixtures, awarded.guestClubIds ?? []));
  const cleared = returnDueLoans({ ...withRep, day: 10_000 }, 10_000);
  const table = leagueTable(cleared.clubs, cleared.fixtures, cleared.guestClubIds ?? []);
  const spots = relegationSpotsFor(table.length, cleared.leagueId);
  const dropping = relegatedClubIds(table, cleared.userClubId, spots);
  const reserve = [...(cleared.reserveClubIds ?? [])];
  const rng = mulberry32(hashString(`${cleared.saveId}:promo:${cleared.season}`));
  for (let i = reserve.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = reserve[i];
    reserve[i] = reserve[j];
    reserve[j] = tmp;
  }
  const incoming = reserve.splice(0, dropping.length);
  while (incoming.length < dropping.length) {
    incoming.push(`promo-${cleared.season}-${incoming.length + 1}`);
  }

  const dropSet = new Set(dropping);
  const guestSet = new Set(cleared.guestClubIds ?? []);
  const staying = cleared.clubs.filter((c) => !dropSet.has(c.id) && !guestSet.has(c.id));
  let players = cleared.players.filter((p) => !dropSet.has(p.clubId) && !guestSet.has(p.clubId));
  const nextSeason = cleared.season + 1;

  const promotedClubs = incoming.map((id) => {
    const seed: ClubSeed =
      catalogClub(id) ?? {
        id,
        name: `Promoted ${id.slice(-4)}`,
        shortName: id.slice(0, 3).toUpperCase(),
        color: "#334155",
        reputation: 42,
        stadiumCapacity: 9000,
        ticketPrice: 22,
        balance: 500000,
      };
    const club = normalizeLeagueClub(clubFromSeed(seed), cleared.leagueId, cleared.saveId);
    players = players.concat(buildSquad(cleared.saveId, clubToSeed(club), club.formation, nextSeason, difficultyOf(cleared).aiBias));
    return club;
  });

  players = developPlayers(players, cleared.saveId, cleared.season).map((p) => ({ ...p, merchUnits: 0, merchIncome: 0 }));

  const leagueClubs = [...staying, ...promotedClubs];
  const leagueFixtures = roundRobinFixtures(leagueClubs.map((c) => c.id), nextSeason);
  const cups = buildSeasonCompetitions(
    cleared.leagueId,
    nextSeason,
    leagueClubs.map((c) => c.id),
    reserve,
    cleared.saveId,
  );
  const fixtures = [...leagueFixtures, ...cups.fixtures];
  const clubs = [...leagueClubs, ...cups.clubs.filter((c) => !leagueClubs.some((x) => x.id === c.id))];
  for (const p of cups.players) {
    if (!players.some((x) => x.id === p.id)) players = players.concat(p);
  }
  const nextReserve = [...reserve, ...dropping.filter((id) => CATALOG_CLUBS.some((c) => c.id === id))];

  const dropNames = dropping.map((id) => cleared.clubs.find((c) => c.id === id)?.name ?? id).join(", ");
  const upNames = promotedClubs.map((c) => c.name).join(", ");
  const userRow = table.findIndex((r) => r.clubId === state.userClubId) + 1;
  const userNote =
    userRow > table.length - spots
      ? " You finished in the drop zone but stay in the league as the incumbent gaffer."
      : "";

  const news = prependNews(cleared.news, {
      id: `${state.saveId}-season-${nextSeason}`,
      day: 1,
      title: `Season ${nextSeason} is underway`,
      body: `${dropNames} drop out. ${upNames} come up.${userNote} League + cup draws reset.`,
    });

  return {
    ...cleared,
    season: nextSeason,
    day: 1,
    clubs,
    players,
    fixtures,
    competitions: cups.competitions,
    guestClubIds: cups.foreignClubIds,
    reserveClubIds: nextReserve,
    lastMatchEvents: [],
    lastMatchReport: null,
    roundResults: [],
    transferDeals: [],
    news,
  };
}
