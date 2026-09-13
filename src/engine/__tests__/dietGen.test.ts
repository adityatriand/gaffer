import { describe, expect, it } from "vitest";
import { spawnDeskMarkets } from "../clubOps";
import { generateDietCatalog, nutritionMeta } from "../dietGen";
import { createNewGame, LEAGUES } from "../seed";

describe("generated kitchens", () => {
  it("rolls different visiting menus per save", () => {
    const a = generateDietCatalog("kit-a");
    const b = generateDietCatalog("kit-b");
    expect(a.length).toBeGreaterThanOrEqual(6);
    expect(new Set(a.map((d) => d.label)).size).toBe(a.length);
    expect(a.map((d) => d.label).join("|")).not.toBe(b.map((d) => d.label).join("|"));
    expect(a.every((d) => !["altitude", "plant", "youth-plus"].includes(d.id))).toBe(true);
  });

  it("stores a kitchen catalog on a new career and looks up labels", () => {
    const state = createNewGame({
      userClubId: "pearl-city",
      managerName: "Cook",
      saveId: "kit-save-1",
    });
    expect(state.dietCatalog?.length).toBeGreaterThanOrEqual(6);
    expect(state.dietMarket?.[0]?.label).toBeTruthy();
    expect(nutritionMeta(state.dietMarket![0]!.id, state).label).toBe(state.dietMarket![0]!.label);
    expect(nutritionMeta("standard", state).label).toBe("Standard canteen");
  });

  it("lets the head of medical spawn extra generated kitchens", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Med",
      saveId: "kit-spawn",
    });
    const next = spawnDeskMarkets({ ...state, dietMarket: [], day: 11 }, 11);
    expect(next.dietMarket?.length).toBeGreaterThanOrEqual(2);
    expect(next.dietMarket?.every((d) => d.label.includes(" "))).toBe(true);
  });

  it("does not spawn kitchens when medical is vacant", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Empty",
      saveId: "kit-vacant",
    });
    const vacant = { ...state, staff: (state.staff ?? []).filter((s) => s.desk !== "nutrition"), dietMarket: [] };
    const next = spawnDeskMarkets(vacant, 11);
    expect(next.dietMarket ?? []).toEqual([]);
  });

  it("keeps club names and league sizes on the static seed", () => {
    const state = createNewGame({
      userClubId: "coral-island",
      managerName: "Isle",
      saveId: "kit-league",
      leagueId: "coral-islands",
    });
    expect(state.leagueName).toBe(LEAGUES.find((l) => l.id === "coral-islands")?.name);
    expect(state.clubs.filter((c) => !(state.guestClubIds ?? []).includes(c.id))).toHaveLength(8);
    expect(state.clubs.find((c) => c.id === "coral-island")?.name).toBeTruthy();
  });
});
