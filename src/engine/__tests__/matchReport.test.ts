import { describe, expect, it } from "vitest";
import { buildMatchReport } from "../matchReport";
import { createNewGame } from "../seed";
import { simulateMatchday, userFixtureOnMatchday } from "../matchSim";
import { finishLiveMatch, resumeLiveMatch, startLiveMatch, tickLiveMinute } from "../liveMatch";

describe("matchReport", () => {
  it("attaches evaluation after instant matchday sim", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Eval",
      saveId: "rep-1",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    const result = simulateMatchday(state, fx.id);
    expect(result.state.lastMatchReport).toBeTruthy();
    expect(result.state.lastMatchReport?.analysis.length).toBeGreaterThan(0);
    const report = result.state.lastMatchReport!;
    expect(report.homeStats.shots + report.awayStats.shots).toBeGreaterThan(0);
    expect(result.state.matchReports?.length).toBe(1);
  });

  it("builds motm and analysis from live finish", () => {
    const state = createNewGame({
      userClubId: "orchid-town",
      managerName: "LiveEval",
      saveId: "rep-2",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    let match = startLiveMatch(state, fx.id);
    let guard = 0;
    while (match.status !== "ft" && guard < 200) {
      guard += 1;
      if (match.status === "ht" || match.status === "dead") {
        match = resumeLiveMatch(match);
        continue;
      }
      match = tickLiveMinute(state, match);
    }
    const next = finishLiveMatch(state, match);
    expect(next.lastMatchReport?.fixtureId).toBe(fx.id);
    expect(next.lastMatchReport?.playerRatings.length).toBeGreaterThan(0);
    expect(next.lastMatchReport?.summary).toContain(String(match.homeGoals));
  });

  it("flags wasteful shooting in analysis", () => {
    const state = createNewGame({
      userClubId: "spice-rovers",
      managerName: "Waste",
      saveId: "rep-3",
    });
    const report = buildMatchReport({
      state,
      fixtureId: "fx-1",
      matchday: 1,
      homeClubId: state.userClubId,
      awayClubId: state.clubs.find((c) => c.id !== state.userClubId)!.id,
      homeGoals: 0,
      awayGoals: 1,
      homeStats: {
        shots: 12,
        shotsOnTarget: 1,
        possession: 80,
        fouls: 8,
        corners: 4,
        yellows: 1,
        reds: 0,
      },
      awayStats: {
        shots: 4,
        shotsOnTarget: 3,
        possession: 40,
        fouls: 6,
        corners: 1,
        yellows: 0,
        reds: 0,
      },
      events: [],
    });
    expect(report.analysis.some((l) => /possession|Wasteful|off target|Defeat/i.test(l))).toBe(true);
  });
});
