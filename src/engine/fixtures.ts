import type { Fixture } from "./types";
import { LEAGUE_COMPETITION_ID } from "./competitions";

const BYE = "__bye__";

export function fixtureScheduledDay(fx: Fixture): number {
  return fx.scheduledDay ?? fx.matchday * 7;
}

export function isLeagueFixture(fx: Fixture): boolean {
  return !fx.competitionId || fx.competitionId === LEAGUE_COMPETITION_ID;
}

export function isKnockoutFixture(fx: Fixture): boolean {
  return !isLeagueFixture(fx) && Boolean(fx.cupRound) && fx.cupRound !== "GRP";
}

/** Circle method, home + away. Odd leagues get a bye each matchday. */
export function roundRobinFixtures(clubIds: string[], season = 1): Fixture[] {
  const n = clubIds.length;
  if (n < 2) {
    throw new Error("Need at least two clubs");
  }
  const odd = n % 2 === 1;
  const rotation = odd ? [...clubIds] : clubIds.slice(1);
  const rounds = odd ? n : n - 1;
  const half = (odd ? n + 1 : n) / 2;
  const firstHalf: { home: string; away: string }[][] = [];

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
    firstHalf.push(pairs);
    rotation.unshift(rotation.pop() as string);
  }

  const fixtures: Fixture[] = [];
  firstHalf.forEach((pairs, idx) => {
    pairs.forEach((pair, i) => {
      fixtures.push({
        id: `s${season}-md${idx + 1}-${i}`,
        season,
        matchday: idx + 1,
        scheduledDay: (idx + 1) * 7,
        competitionId: LEAGUE_COMPETITION_ID,
        homeClubId: pair.home,
        awayClubId: pair.away,
        played: false,
        homeGoals: null,
        awayGoals: null,
        playedOnDay: null,
      });
    });
  });
  firstHalf.forEach((pairs, idx) => {
    const matchday = rounds + idx + 1;
    pairs.forEach((pair, i) => {
      fixtures.push({
        id: `s${season}-md${matchday}-${i}`,
        season,
        matchday,
        scheduledDay: matchday * 7,
        competitionId: LEAGUE_COMPETITION_ID,
        homeClubId: pair.away,
        awayClubId: pair.home,
        played: false,
        homeGoals: null,
        awayGoals: null,
        playedOnDay: null,
      });
    });
  });
  return fixtures;
}

export function matchdayCount(clubCount: number): number {
  if (clubCount < 2) return 0;
  return clubCount % 2 === 0 ? (clubCount - 1) * 2 : clubCount * 2;
}

export function dayForMatchday(matchday: number): number {
  return matchday * 7;
}

export function matchdayForDay(day: number): number | null {
  if (day <= 0 || day % 7 !== 0) return null;
  return day / 7;
}
