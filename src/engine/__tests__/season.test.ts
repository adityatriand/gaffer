import { describe, expect, it } from "vitest";
import { leagueTable } from "../league";
import { createNewGame, LEAGUE_SIZE, RELEGATION_SPOTS } from "../seed";
import { relegatedClubIds, startNextSeason } from "../season";

describe("season roll", () => {
  it("starts a 20-club league with a reserve pool", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "Big",
      saveId: "szn-1",
    });
    const table = leagueTable(state.clubs, state.fixtures, state.guestClubIds ?? []);
    const leagueClubCount = table.length;
    expect(leagueClubCount).toBe(LEAGUE_SIZE);
    expect(state.clubs.some((c) => c.id === "merdeka-united")).toBe(true);
    expect(state.reserveClubIds?.length).toBeGreaterThanOrEqual(RELEGATION_SPOTS);
    const leagueFx = state.fixtures.filter((f) => !f.competitionId || f.competitionId === "league");
    expect(leagueFx).toHaveLength(LEAGUE_SIZE * (LEAGUE_SIZE - 1));
    expect(state.competitions?.length).toBeGreaterThanOrEqual(2);
  });

  it("replaces the bottom three and keeps the user club", () => {
    const state = createNewGame({
      userClubId: "spice-rovers",
      managerName: "Stay",
      saveId: "szn-2",
    });
    const table = leagueTable(state.clubs, state.fixtures, state.guestClubIds ?? []);
    const dropping = relegatedClubIds(table, state.userClubId);
    expect(dropping).toHaveLength(RELEGATION_SPOTS);
    expect(dropping).not.toContain(state.userClubId);

    const next = startNextSeason(state);
    expect(next.season).toBe(2);
    expect(next.day).toBe(1);
    expect(next.clubs.filter((c) => !(next.guestClubIds ?? []).includes(c.id))).toHaveLength(LEAGUE_SIZE);
    expect(next.clubs.some((c) => c.id === state.userClubId)).toBe(true);
    for (const id of dropping) {
      expect(next.clubs.some((c) => c.id === id)).toBe(false);
      expect(next.players.some((p) => p.clubId === id)).toBe(false);
    }
    const leagueFx = next.fixtures.filter((f) => !f.competitionId || f.competitionId === "league");
    expect(leagueFx.every((f) => f.season === 2 && !f.played)).toBe(true);
    expect(leagueFx).toHaveLength(LEAGUE_SIZE * (LEAGUE_SIZE - 1));
  });

  it("can start a smaller selected league", () => {
    const state = createNewGame({
      userClubId: "coral-island",
      managerName: "Isle",
      saveId: "szn-isle",
      leagueId: "coral-islands",
    });
    expect(state.clubs.filter((c) => !(state.guestClubIds ?? []).includes(c.id))).toHaveLength(8);
    expect(state.leagueName).toBe("Coral Islands League");
    const leagueFx = state.fixtures.filter((f) => !f.competitionId || f.competitionId === "league");
    expect(leagueFx).toHaveLength(8 * 7);
  });
});
