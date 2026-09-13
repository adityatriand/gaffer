import { describe, expect, it } from "vitest";
import { advanceDay } from "../calendar";
import { createNewGame } from "../seed";
import { incomingOffers } from "../worldSim";

describe("day briefing", () => {
  it("returns a briefing after every successful advance", () => {
    const state = createNewGame({
      userClubId: "spice-rovers",
      managerName: "Brief",
      saveId: "brief-1",
    });
    const result = advanceDay(state);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.briefing.day).toBe(2);
    expect(result.briefing.happened.length).toBeGreaterThan(0);
    expect(result.state.players.filter((p) => p.clubId === "free-agent").length).toBeGreaterThan(
      state.players.filter((p) => p.clubId === "free-agent").length,
    );
    expect(incomingOffers(result.state, "sponsor").length + incomingOffers(result.state, "marketing").length).toBeGreaterThan(
      0,
    );
  });
});
