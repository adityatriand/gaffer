import { describe, expect, it } from "vitest";
import { hydrateShirts, nextShirtNumber, takenShirtNumbers } from "../shirtNumbers";
import { createNewGame } from "../seed";
import { buyPlayer } from "../clubOps";
import { askingFee } from "../transfers";

describe("shirt numbers", () => {
  it("gives every club unique 1–99 shirts", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "Kit",
      saveId: "shirt-1",
    });
    for (const club of state.clubs) {
      const squad = state.players.filter((p) => p.clubId === club.id);
      const nums = squad.map((p) => p.shirtNumber ?? 0);
      expect(nums.every((n) => n >= 1 && n <= 99)).toBe(true);
      expect(new Set(nums).size).toBe(squad.length);
      const gkOne = squad.filter((p) => p.position === "GK").map((p) => p.shirtNumber);
      expect(gkOne).toContain(1);
    }
  });

  it("hydrates missing shirts without collisions", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Blank",
      saveId: "shirt-2",
    });
    const stripped = state.players.map((p) => {
      const { shirtNumber: _n, ...rest } = p;
      return rest;
    });
    const next = hydrateShirts(stripped as typeof state.players);
    const squad = next.filter((p) => p.clubId === state.userClubId);
    expect(takenShirtNumbers(next, state.userClubId).size).toBe(squad.length);
  });

  it("assigns a free shirt on a signing", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "In",
      saveId: "shirt-3",
    });
    const target = state.players
      .filter((p) => p.clubId !== state.userClubId && p.clubId !== "free-agent")
      .sort((a, b) => a.value - b.value)[0]!;
    const taken = takenShirtNumbers(state.players, state.userClubId);
    const next = buyPlayer(state, target.id, askingFee(target));
    const signed = next.players.find((p) => p.id === target.id)!;
    expect(signed.clubId).toBe(state.userClubId);
    expect(signed.shirtNumber).toBeGreaterThan(0);
    expect(taken.has(signed.shirtNumber ?? 0)).toBe(false);
    expect(nextShirtNumber(next.players, state.userClubId, "FW")).toBeGreaterThan(0);
  });
});
