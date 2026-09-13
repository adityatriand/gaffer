import { describe, expect, it } from "vitest";
import { advanceDay } from "../calendar";
import {
  buyPlayer,
  clubDefaults,
  normalizeState,
  releasePlayer,
  prependNews,
  signSponsorship,
  spawnDeskMarkets,
  upgradeStadium,
  setTicketPrice,
  weeklySponsorIncome,
} from "../clubOps";
import { releaseSettlement } from "../contracts";
import { createNewGame } from "../seed";
import { distinctSectorKeys, sameSectorKeys } from "./brandHelp";

describe("clubOps", () => {
  it("suffixes colliding news ids instead of duplicating them", () => {
    const first = prependNews([], { id: "same", day: 1, title: "A", body: "a" });
    const second = prependNews(first, { id: "same", day: 1, title: "B", body: "b" });
    expect(second.map((n) => n.id)).toEqual(["same-2", "same"]);
  });

  it("normalizes old saves with department defaults", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Ops",
      saveId: "ops-0",
    });
    const raw = {
      ...state,
      clubs: state.clubs.map((c) => ({
        id: c.id,
        name: c.name,
        shortName: c.shortName,
        color: c.color,
        balance: c.balance,
        reputation: c.reputation,
        stadiumCapacity: c.stadiumCapacity,
        ticketPrice: c.ticketPrice,
        formation: c.formation,
      })),
      sponsorships: undefined,
      ledger: undefined,
    };
    const next = normalizeState(raw as typeof state);
    expect(clubDefaults(next.clubs[0]).trainingGroundLevel).toBe(1);
    expect(next.sponsorships).toEqual([]);
    expect(next.matchReports).toEqual([]);
    expect(next.transferDeals).toEqual([]);
    expect(next.leagueId).toBe("archipelago-premier");
  });

  it("seeds shirt brands and extra kitchens, then spawns more", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Desk",
      saveId: "ops-desk",
    });
    expect(state.sponsorMarket?.length).toBeGreaterThanOrEqual(5);
    expect(state.dietMarket?.length).toBeGreaterThanOrEqual(2);
    const next = spawnDeskMarkets({ ...state, sponsorMarket: [], dietMarket: [], day: 9 }, 9);
    expect(next.sponsorMarket?.length).toBeGreaterThanOrEqual(5);
    expect(next.dietMarket?.length).toBeGreaterThanOrEqual(2);
    expect(next.dietMarket?.every((d) => Boolean(d.label) && !["altitude", "plant"].includes(d.id))).toBe(true);
    expect(next.news[0]?.title).toMatch(/brand|kitchen|desk|book/i);
  });

  it("buys a listed player and deducts the fee", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Buyer",
      saveId: "ops-1",
    });
    const target = state.players
      .filter((p) => p.clubId !== state.userClubId)
      .sort((a, b) => a.value - b.value)[0]!;
    const before = state.clubs.find((c) => c.id === state.userClubId)!.balance;
    const next = buyPlayer(state, target.id);
    const signed = next.players.find((p) => p.id === target.id)!;
    expect(signed.clubId).toBe(state.userClubId);
    expect(next.clubs.find((c) => c.id === state.userClubId)!.balance).toBeLessThan(before);
    expect(next.ledger?.some((e) => e.kind === "transfer_in")).toBe(true);
  });

  it("releases a player to free agency for a contract settlement", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "Cut",
      saveId: "ops-rel",
    });
    const bench = state.players
      .filter((p) => p.clubId === state.userClubId && !p.isStarter && p.position !== "GK")
      .sort((a, b) => a.wage - b.wage)[0]!;
    const before = state.clubs.find((c) => c.id === state.userClubId)!.balance;
    const next = releasePlayer(state, bench.id);
    const gone = next.players.find((p) => p.id === bench.id)!;
    expect(gone.clubId).toBe("free-agent");
    expect(next.clubs.find((c) => c.id === state.userClubId)!.balance).toBe(before - releaseSettlement(bench, state));
    expect(next.ledger?.some((e) => e.kind === "release")).toBe(true);
  });

  it("expands the stadium when the club can pay", () => {
    const state = createNewGame({
      userClubId: "harbour-lions",
      managerName: "Ground",
      saveId: "ops-2",
    });
    const before = state.clubs.find((c) => c.id === state.userClubId)!;
    const next = upgradeStadium(state);
    const after = next.clubs.find((c) => c.id === state.userClubId)!;
    expect(after.stadiumCapacity).toBe(before.stadiumCapacity + 2000);
    expect(after.balance).toBeLessThan(before.balance);
  });

  it("blocks stand expansion and ticket swings mid-season", () => {
    const state = createNewGame({
      userClubId: "harbour-lions",
      managerName: "GroundLock",
      saveId: "ops-2b",
    });
    const mid = { ...state, day: 90 };
    expect(() => upgradeStadium(mid)).toThrow(/summer|winter|season/i);
    expect(() => setTicketPrice(mid, 80)).toThrow(/summer|winter|season/i);
    const winter = { ...state, day: 180 };
    const after = setTicketPrice(winter, Math.min(200, state.clubs.find((c) => c.id === state.userClubId)!.ticketPrice + 15));
    expect(after.clubs.find((c) => c.id === state.userClubId)!.ticketPrice).not.toBe(
      state.clubs.find((c) => c.id === state.userClubId)!.ticketPrice,
    );
  });

  it("signs a sponsor and pays weekly income", () => {
    let state = createNewGame({
      userClubId: "pearl-city",
      managerName: "Shirt",
      saveId: "ops-3",
    });
    state = {
      ...state,
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, reputation: 90 } : c)),
    };
    const keys = distinctSectorKeys(state, 2);
    state = signSponsorship(state, keys[0]!, 55000);
    expect(weeklySponsorIncome(state)).toBe(55000);
    expect(state.sponsorships?.[0]?.objectives?.length).toBeGreaterThanOrEqual(1);
    state = signSponsorship(state, keys[1]!);
    const newsIds = state.news.map((n) => n.id);
    expect(new Set(newsIds).size).toBe(newsIds.length);
    const sponsorPay = weeklySponsorIncome(state);
    expect(sponsorPay).toBeGreaterThan(55000);
    state = {
      ...state,
      day: 7,
      fixtures: state.fixtures.map((f) =>
        f.matchday === 1
          ? { ...f, played: true, homeGoals: 1, awayGoals: 0, playedOnDay: 7 }
          : f,
      ),
    };
    const week = advanceDay(state);
    expect(week.ok).toBe(true);
    if (week.ok) {
      expect(week.state.ledger?.some((e) => e.kind === "sponsor" && e.amount === sponsorPay)).toBe(true);
    }
  });

  it("lets shirt and banner run together and caps shirts at three", () => {
    let state = createNewGame({
      userClubId: "pearl-city",
      managerName: "Slots",
      saveId: "ops-slots",
    });
    state = {
      ...state,
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, reputation: 90 } : c)),
    };
    const keys = distinctSectorKeys(state, 5);
    state = signSponsorship(state, keys[0]!, undefined, "shirt");
    state = signSponsorship(state, keys[1]!, undefined, "banner");
    state = signSponsorship(state, keys[2]!, undefined, "shirt");
    const live = state.sponsorships?.filter((s) => s.isActive) ?? [];
    expect(live.filter((s) => s.slot === "shirt").length).toBe(2);
    expect(live.some((s) => s.slot === "banner")).toBe(true);
    state = signSponsorship(state, keys[3]!, undefined, "shirt");
    expect(() => signSponsorship(state, keys[4]!, undefined, "shirt")).toThrow(/shirt/i);
  });

  it("blocks a second brand in the same sector", () => {
    let state = createNewGame({
      userClubId: "pearl-city",
      managerName: "Sectors",
      saveId: "ops-sector",
    });
    state = {
      ...state,
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, reputation: 90 } : c)),
    };
    const pair = sameSectorKeys(state);
    state = signSponsorship(state, pair[0]!);
    expect(state.sponsorships?.find((s) => s.isActive)?.sector).toBeTruthy();
    expect(() => signSponsorship(state, pair[1]!)).toThrow(/sector/i);
  });
});
