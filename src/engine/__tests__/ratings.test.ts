import { describe, expect, it } from "vitest";
import { displayOvr, overall } from "../ratings";
import { createNewGame } from "../seed";

describe("ratings display", () => {
  it("maps 1–20 current ability onto a 40–99 overall", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "Stars",
      saveId: "ovr-1",
    });
    const player = state.players[0];
    const ca = overall(player);
    const shown = displayOvr(player);
    expect(ca).toBeGreaterThanOrEqual(1);
    expect(ca).toBeLessThanOrEqual(20);
    expect(shown).toBeGreaterThanOrEqual(40);
    expect(shown).toBeLessThanOrEqual(99);
    expect(shown).toBeGreaterThan(ca);
  });
});
