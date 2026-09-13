import type { Club, Fixture, LeagueRow } from "./types";
import { isLeagueFixture } from "./fixtures";

export function standingsFromFixtures(clubs: Club[], fixtures: Fixture[], clubIds?: string[]): LeagueRow[] {
  const allowed = clubIds ? new Set(clubIds) : null;
  const rows = new Map<string, LeagueRow>();
  const seedIds = allowed ?? new Set(clubs.map((c) => c.id));
  for (const club of clubs) {
    if (!seedIds.has(club.id)) continue;
    rows.set(club.id, {
      clubId: club.id,
      name: club.name,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      gf: 0,
      ga: 0,
      gd: 0,
      pts: 0,
    });
  }
  if (allowed) {
    for (const id of allowed) {
      if (rows.has(id)) continue;
      const club = clubs.find((c) => c.id === id);
      rows.set(id, {
        clubId: id,
        name: club?.name ?? id,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        gf: 0,
        ga: 0,
        gd: 0,
        pts: 0,
      });
    }
  }

  for (const fx of fixtures) {
    if (!fx.played || fx.homeGoals == null || fx.awayGoals == null) continue;
    if (fx.homeClubId === fx.awayClubId) continue;
    const home = rows.get(fx.homeClubId);
    const away = rows.get(fx.awayClubId);
    if (!home || !away) continue;

    home.played += 1;
    away.played += 1;
    home.gf += fx.homeGoals;
    home.ga += fx.awayGoals;
    away.gf += fx.awayGoals;
    away.ga += fx.homeGoals;

    if (fx.homeGoals > fx.awayGoals) {
      home.won += 1;
      home.pts += 3;
      away.lost += 1;
    } else if (fx.homeGoals < fx.awayGoals) {
      away.won += 1;
      away.pts += 3;
      home.lost += 1;
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.pts += 1;
      away.pts += 1;
    }
  }

  for (const row of rows.values()) {
    row.gd = row.gf - row.ga;
  }

  return [...rows.values()].sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.gd !== a.gd) return b.gd - a.gd;
    if (b.gf !== a.gf) return b.gf - a.gf;
    return a.name.localeCompare(b.name);
  });
}

export function leagueTable(clubs: Club[], fixtures: Fixture[], guestClubIds: string[] = []): LeagueRow[] {
  const leagueFixtures = fixtures.filter(isLeagueFixture);
  const guest = new Set(guestClubIds);
  return standingsFromFixtures(
    clubs.filter((c) => !guest.has(c.id)),
    leagueFixtures,
  );
}
