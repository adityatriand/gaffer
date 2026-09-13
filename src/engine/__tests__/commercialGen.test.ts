import { describe, expect, it } from "vitest";
import { generatePromoCatalog, generateSponsorCatalog } from "../commercialGen";
import { createNewGame } from "../seed";

describe("generated brands and promo", () => {
  it("rolls different names per save", () => {
    const a = generateSponsorCatalog("save-a");
    const b = generateSponsorCatalog("save-b");
    expect(a.length).toBeGreaterThan(8);
    expect(new Set(a.map((s) => s.name)).size).toBe(a.length);
    expect(a.map((s) => s.name).join("|")).not.toBe(b.map((s) => s.name).join("|"));
    const pa = generatePromoCatalog("save-a");
    const pb = generatePromoCatalog("save-b");
    expect(pa.length).toBeGreaterThan(3);
    expect(pa.map((c) => c.name).join("|")).not.toBe(pb.map((c) => c.name).join("|"));
  });

  it("stores catalogs on a new career", () => {
    const state = createNewGame({
      userClubId: "pearl-city",
      managerName: "Gen",
      saveId: "gen-brands-1",
    });
    expect(state.sponsorCatalog?.length).toBeGreaterThan(8);
    expect(state.promoCatalog?.length).toBeGreaterThan(3);
    expect(state.sponsorMarket?.[0]?.name).toBeTruthy();
    expect(state.promoCatalog?.[0]?.name).not.toBe("Local radio");
  });
});
