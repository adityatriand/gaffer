import { describe, expect, it } from "vitest";
import { createNewGame } from "../seed";
import { headToHead, recentForm } from "../headToHead";
import { isLeagueFixture } from "../fixtures";

describe("headToHead", () => {
  it("builds form and meetings from played fixtures", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "H2H",
      saveId: "h2h-1",
    });
    const fx = state.fixtures.find(
      (f) =>
        isLeagueFixture(f) &&
        (f.homeClubId === state.userClubId || f.awayClubId === state.userClubId),
    )!;
    const played = {
      ...state,
      fixtures: state.fixtures.map((f) =>
        f.id === fx.id
          ? {
              ...f,
              played: true,
              homeGoals: f.homeClubId === state.userClubId ? 2 : 0,
              awayGoals: f.awayClubId === state.userClubId ? 2 : 0,
              playedOnDay: 7,
            }
          : f,
      ),
    };
    const form = recentForm(played, state.userClubId);
    expect(form).toEqual(["W"]);
    const h2h = headToHead(played, fx.homeClubId, fx.awayClubId)!;
    expect(h2h.meetings).toHaveLength(1);
    expect(h2h.home.clubId).toBe(fx.homeClubId);
    expect(h2h.away.clubId).toBe(fx.awayClubId);
    expect(h2h.home.xiOvr).toBeGreaterThan(40);
    expect(h2h.away.xiOvr).toBeGreaterThan(40);
    if (fx.homeClubId === state.userClubId) expect(h2h.homeWins).toBe(1);
    else expect(h2h.awayWins).toBe(1);
  });
});
