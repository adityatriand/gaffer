import { fixtureScheduledDay } from "./fixtures";
import { leagueTable } from "./league";
import { displayOvr } from "./ratings";
import { clubXi } from "./tactics";
import type { Club, Fixture, GameState, Player } from "./types";

export type FormLetter = "W" | "D" | "L";

export type ClubPreview = {
  clubId: string;
  name: string;
  shortName: string;
  color: string;
  tablePos: number | null;
  pts: number | null;
  form: FormLetter[];
  xiOvr: number;
  fitness: number;
  injured: number;
  starName: string;
  starOvr: number;
};

export type HeadToHeadMeeting = {
  fixtureId: string;
  scheduledDay: number;
  homeClubId: string;
  awayClubId: string;
  homeGoals: number;
  awayGoals: number;
  competitionId?: string;
  cupRound?: string;
};

export type HeadToHead = {
  home: ClubPreview;
  away: ClubPreview;
  meetings: HeadToHeadMeeting[];
  homeWins: number;
  awayWins: number;
  draws: number;
  homeGf: number;
  awayGf: number;
};

function resultFor(clubId: string, fx: Fixture): FormLetter | null {
  if (!fx.played || fx.homeGoals == null || fx.awayGoals == null) return null;
  if (fx.homeClubId === fx.awayClubId) return null;
  const gf = fx.homeClubId === clubId ? fx.homeGoals : fx.awayGoals;
  const ga = fx.homeClubId === clubId ? fx.awayGoals : fx.homeGoals;
  if (gf > ga) return "W";
  if (gf < ga) return "L";
  return "D";
}

export function recentForm(state: GameState, clubId: string, limit = 5): FormLetter[] {
  const played = state.fixtures
    .filter(
      (f) =>
        f.played &&
        f.homeClubId !== f.awayClubId &&
        (f.homeClubId === clubId || f.awayClubId === clubId) &&
        f.homeGoals != null &&
        f.awayGoals != null,
    )
    .sort((a, b) => fixtureScheduledDay(a) - fixtureScheduledDay(b) || a.matchday - b.matchday);
  const letters: FormLetter[] = [];
  for (const fx of played) {
    const letter = resultFor(clubId, fx);
    if (letter) letters.push(letter);
  }
  return letters.slice(-limit);
}

function clubPreview(state: GameState, club: Club): ClubPreview {
  const table = leagueTable(state.clubs, state.fixtures, state.guestClubIds ?? []);
  const row = table.find((r) => r.clubId === club.id);
  const pos = row ? table.findIndex((r) => r.clubId === club.id) + 1 : null;
  const squad = state.players.filter((p) => p.clubId === club.id);
  const xi = clubXi(state.players, club.id, club.formation);
  const pool: Player[] = xi.length ? xi : squad;
  const xiOvr = pool.length
    ? Math.round(pool.reduce((s, p) => s + displayOvr(p), 0) / pool.length)
    : 0;
  const fitness = pool.length
    ? Math.round(pool.reduce((s, p) => s + p.fitness, 0) / pool.length)
    : 0;
  const injured = squad.filter((p) => p.injuredDays > 0).length;
  const star = [...squad].sort((a, b) => displayOvr(b) - displayOvr(a) || b.fitness - a.fitness)[0];
  return {
    clubId: club.id,
    name: club.name,
    shortName: club.shortName,
    color: club.color,
    tablePos: pos,
    pts: row?.pts ?? null,
    form: recentForm(state, club.id),
    xiOvr,
    fitness,
    injured,
    starName: star?.name ?? "—",
    starOvr: star ? displayOvr(star) : 0,
  };
}

export function meetingsBetween(
  state: GameState,
  clubA: string,
  clubB: string,
  limit = 6,
): HeadToHeadMeeting[] {
  return state.fixtures
    .filter(
      (f) =>
        f.played &&
        f.homeClubId !== f.awayClubId &&
        f.homeGoals != null &&
        f.awayGoals != null &&
        ((f.homeClubId === clubA && f.awayClubId === clubB) ||
          (f.homeClubId === clubB && f.awayClubId === clubA)),
    )
    .sort((a, b) => fixtureScheduledDay(b) - fixtureScheduledDay(a) || b.matchday - a.matchday)
    .slice(0, limit)
    .map((f) => ({
      fixtureId: f.id,
      scheduledDay: fixtureScheduledDay(f),
      homeClubId: f.homeClubId,
      awayClubId: f.awayClubId,
      homeGoals: f.homeGoals ?? 0,
      awayGoals: f.awayGoals ?? 0,
      competitionId: f.competitionId,
      cupRound: f.cupRound,
    }));
}

export function headToHead(state: GameState, homeClubId: string, awayClubId: string): HeadToHead | null {
  const home = state.clubs.find((c) => c.id === homeClubId);
  const away = state.clubs.find((c) => c.id === awayClubId);
  if (!home || !away) return null;
  const meetings = meetingsBetween(state, homeClubId, awayClubId);
  let homeWins = 0;
  let awayWins = 0;
  let draws = 0;
  let homeGf = 0;
  let awayGf = 0;
  for (const m of meetings) {
    const hg = m.homeClubId === homeClubId ? m.homeGoals : m.awayGoals;
    const ag = m.homeClubId === homeClubId ? m.awayGoals : m.homeGoals;
    homeGf += hg;
    awayGf += ag;
    if (hg > ag) homeWins += 1;
    else if (ag > hg) awayWins += 1;
    else draws += 1;
  }
  return {
    home: clubPreview(state, home),
    away: clubPreview(state, away),
    meetings,
    homeWins,
    awayWins,
    draws,
    homeGf,
    awayGf,
  };
}
