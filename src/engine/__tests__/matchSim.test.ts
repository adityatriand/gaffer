import { describe, expect, it } from "vitest";
import { createNewGame } from "../seed";
import { simulateMatchday, userFixtureOnMatchday } from "../matchSim";

describe("simulateMatchday", () => {
  it("plays every fixture on the matchday and records a score", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Test Boss",
      saveId: "test-save-1",
    });
    const fx = userFixtureOnMatchday(state, 1);
    expect(fx).toBeTruthy();
    const result = simulateMatchday(state, fx!.id);
    const md1 = result.state.fixtures.filter((f) => f.matchday === 1);
    expect(md1.every((f) => f.played)).toBe(true);
    expect(md1.every((f) => f.homeGoals != null && f.awayGoals != null)).toBe(true);
    expect(result.events.some((e) => e.kind === "kickoff")).toBe(true);
    expect(result.events.some((e) => e.kind === "whistle")).toBe(true);
  });

  it("is deterministic for the same save id", () => {
    const a = createNewGame({
      userClubId: "harbour-lions",
      managerName: "A",
      saveId: "det-save",
    });
    const b = createNewGame({
      userClubId: "harbour-lions",
      managerName: "A",
      saveId: "det-save",
    });
    const fxA = userFixtureOnMatchday(a, 1)!;
    const fxB = userFixtureOnMatchday(b, 1)!;
    const ra = simulateMatchday(a, fxA.id);
    const rb = simulateMatchday(b, fxB.id);
    expect(ra.homeGoals).toBe(rb.homeGoals);
    expect(ra.awayGoals).toBe(rb.awayGoals);
  });
});
