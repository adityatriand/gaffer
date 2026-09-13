import { describe, expect, it } from "vitest";
import { advanceDay, isUserMatchDay, nextUserFixture } from "../calendar";
import { hydrateMatchHistory } from "../matchReport";
import { simulateMatchday, userFixtureOnMatchday } from "../matchSim";
import { createNewGame } from "../seed";
import { cheapestPromo } from "../commercialGen";
import { proposeSponsorship, resolveDueProposals, acceptProposal, offerIncomingSponsorship, offerIncomingMarketing, renegotiateProposal } from "../worldSim";
import { firstBrand } from "./brandHelp";

describe("world + history", () => {
  it("stores generated results for every club on a matchday", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "Eval",
      saveId: "world-1",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    const next = simulateMatchday(state, fx.id).state;
    const md1 = next.roundResults?.filter((r) => r.matchday === 1) ?? [];
    expect(md1.length).toBeGreaterThanOrEqual(4);
    expect(md1.every((r) => r.headline.includes("–") || r.headline.includes("-"))).toBe(true);
    expect(next.lastMatchReport).toBeTruthy();
  });

  it("hydrates evaluation + round list from an old save with only commentary", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "Old",
      saveId: "world-2",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    const played = simulateMatchday(state, fx.id).state;
    const legacy = {
      ...played,
      lastMatchReport: null,
      matchReports: [],
      roundResults: [],
    };
    const hydrated = hydrateMatchHistory(legacy);
    expect(hydrated.lastMatchReport?.fixtureId).toBe(fx.id);
    expect(hydrated.roundResults?.some((r) => r.fixtureId === fx.id)).toBe(true);
    expect(hydrated.matchReports?.some((r) => r.fixtureId === fx.id)).toBe(true);
  });

  it("keeps every user match evaluation, not only the last one", () => {
    let state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "Archive",
      saveId: "world-hist",
    });
    const fx1 = userFixtureOnMatchday(state, 1)!;
    state = simulateMatchday(state, fx1.id).state;
    let guard = 0;
    while (!isUserMatchDay(state) && guard < 40) {
      guard += 1;
      const step = advanceDay(state);
      if (!step.ok) break;
      state = step.state;
    }
    const fx2 = nextUserFixture(state)!;
    state = simulateMatchday(state, fx2.id).state;
    expect(state.matchReports?.length).toBe(2);
    expect(new Set(state.matchReports?.map((r) => r.fixtureId)).size).toBe(2);
    expect(state.lastMatchReport?.fixtureId).toBe(fx2.id);
  });

  it("sponsorship proposals resolve to approved, counter, or rejected", () => {
    let state = createNewGame({
      userClubId: "pearl-city",
      managerName: "Shirt",
      saveId: "world-3",
    });
    state = {
      ...state,
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, reputation: 90 } : c)),
      proposals: (state.proposals ?? []).filter((p) => p.kind !== "sponsor"),
    };
    const brand = firstBrand(state);
    state = proposeSponsorship(state, brand.key, 55000);
    const pending = state.proposals?.find((p) => p.kind === "sponsor");
    expect(pending?.status).toBe("pending");
    const resolved = resolveDueProposals({ ...state, day: pending!.resolveOnDay }, pending!.resolveOnDay);
    const after = resolved.proposals?.find((p) => p.id === pending!.id);
    expect(["approved", "rejected", "counter"]).toContain(after?.status);
  });

  it("lets the gaffer accept or reject an inbound shirt offer", () => {
    let state = createNewGame({
      userClubId: "pearl-city",
      managerName: "Inbound",
      saveId: "world-in-sp",
    });
    state = { ...state, proposals: (state.proposals ?? []).filter((p) => p.kind !== "sponsor") };
    const brand = firstBrand(state);
    state = offerIncomingSponsorship(state, brand.key, 25000, 12);
    const inbound = state.proposals?.find((p) => p.kind === "sponsor" && p.incoming)!;
    const signed = acceptProposal(state, inbound.id);
    expect(signed.sponsorships?.some((s) => s.isActive && s.name === brand.name)).toBe(true);
    expect(signed.proposals?.find((p) => p.id === inbound.id)?.status).toBe("approved");
  });

  it("lapses inbound commercial offers that sit too long", () => {
    let state = createNewGame({
      userClubId: "pearl-city",
      managerName: "Lapse",
      saveId: "world-lapse",
    });
    const inbound = state.proposals?.find((p) => p.incoming && p.kind === "sponsor");
    expect(inbound).toBeTruthy();
    const next = resolveDueProposals({ ...state, day: inbound!.resolveOnDay }, inbound!.resolveOnDay);
    expect(next.proposals?.find((p) => p.id === inbound!.id)?.status).toBe("rejected");
  });

  it("re-cuts an inbound agency fee or they walk / counter", () => {
    let state = createNewGame({
      userClubId: "harbour-lions",
      managerName: "Promo",
      saveId: "world-reneg",
    });
    state = {
      ...state,
      proposals: (state.proposals ?? []).filter((p) => p.kind !== "marketing"),
    };
    const ad = cheapestPromo(state);
    state = offerIncomingMarketing(state, ad.id, ad.cost, ad.boostPct, 10);
    const inbound = state.proposals?.find((p) => p.kind === "marketing" && p.incoming)!;
    const next = renegotiateProposal(state, inbound.id, { cost: Math.round(ad.cost * 0.65) });
    const after = next.proposals?.find((p) => p.id === inbound.id);
    expect(["approved", "rejected", "counter"]).toContain(after?.status);
  });
});
