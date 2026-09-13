import { describe, expect, it } from "vitest";
import { listPlayerForSale, normalizeState, unlistPlayer } from "../clubOps";
import { hydratePlayers, remainingContractYears, releaseSettlement } from "../contracts";
import { mulberry32 } from "../rng";
import { createNewGame } from "../seed";
import { generateIncomingOffers } from "../transfers";

describe("player contracts and listings", () => {
  it("seeds every player with a contract", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "Deals",
      saveId: "con-1",
    });
    const squad = state.players.filter((p) => p.clubId === state.userClubId);
    expect(squad.length).toBeGreaterThan(10);
    for (const p of squad) {
      expect(p.contractYears).toBeGreaterThan(0);
      expect(p.contractEndSeason).toBeGreaterThanOrEqual(state.season);
      expect(remainingContractYears(p, state)).toBeGreaterThan(0);
      expect(releaseSettlement(p, state)).toBeGreaterThan(p.wage);
    }
  });

  it("hydrates old saves that lack contract fields", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Old",
      saveId: "con-old",
    });
    const stripped = {
      ...state,
      players: state.players.map((p) => {
        const { contractYears: _y, contractEndSeason: _s, contractEndDay: _d, listedForSale: _l, listedAsking: _a, ...rest } = p;
        return rest;
      }),
    };
    const next = normalizeState(stripped as typeof state);
    expect(next.players.every((p) => p.contractEndSeason != null)).toBe(true);
    expect(hydratePlayers(stripped as typeof state).every((p) => p.contractYears != null)).toBe(true);
  });

  it("lists a player then prefers them for incoming bids", () => {
    let state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "Shop",
      saveId: "con-list",
    });
    const bench = state.players.find(
      (p) => p.clubId === state.userClubId && !p.isStarter && p.position !== "GK" && !p.loanedFromClubId,
    )!;
    state = listPlayerForSale(state, bench.id);
    expect(state.players.find((p) => p.id === bench.id)?.listedForSale).toBe(true);
    state = unlistPlayer(state, bench.id);
    expect(state.players.find((p) => p.id === bench.id)?.listedForSale).toBe(false);
    state = listPlayerForSale(state, bench.id);

    let bidForListed = false;
    for (let i = 0; i < 50; i += 1) {
      const next = generateIncomingOffers(state, mulberry32(i * 7919 + 3));
      const deal = (next.transferDeals ?? []).find((d) => d.incoming && (d.status === "open" || d.status === "counter"));
      if (deal) {
        expect(deal.playerId).toBe(bench.id);
        expect(deal.kind).toBe("buy");
        bidForListed = true;
        break;
      }
    }
    expect(bidForListed).toBe(true);
  });
});
