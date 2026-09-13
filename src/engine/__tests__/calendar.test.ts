import { describe, expect, it } from "vitest";
import { advanceDay, isUserMatchDay } from "../calendar";
import { createNewGame } from "../seed";
import { simulateMatchday, userFixtureOnMatchday } from "../matchSim";

describe("advanceDay", () => {
  it("moves the calendar forward and recovers fitness", () => {
    const state = createNewGame({
      userClubId: "spice-rovers",
      managerName: "Fit",
      saveId: "cal-1",
    });
    const before = state.players[0].fitness;
    const result = advanceDay(state);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.day).toBe(2);
      expect(result.state.players[0].fitness).toBeGreaterThanOrEqual(before);
    }
  });

  it("blocks advance on an unplayed user matchday", () => {
    let state = createNewGame({
      userClubId: "orchid-town",
      managerName: "Wait",
      saveId: "cal-2",
    });
    for (let i = 0; i < 6; i += 1) {
      const r = advanceDay(state);
      expect(r.ok).toBe(true);
      if (r.ok) state = r.state;
    }
    expect(isUserMatchDay(state)).toBe(true);
    const blocked = advanceDay(state);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.reason).toBe("needs_match");
  });

  it("allows advance after the match is played", () => {
    let state = createNewGame({
      userClubId: "pearl-city",
      managerName: "Go",
      saveId: "cal-3",
    });
    for (let i = 0; i < 6; i += 1) {
      const r = advanceDay(state);
      if (r.ok) state = r.state;
    }
    const fx = userFixtureOnMatchday(state, 1)!;
    state = simulateMatchday(state, fx.id).state;
    const after = advanceDay(state);
    expect(after.ok).toBe(true);
    if (after.ok) expect(after.state.day).toBe(8);
  });
});
