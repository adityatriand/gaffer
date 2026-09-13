import { describe, expect, it } from "vitest";
import { signSponsorship } from "../clubOps";
import { generateSponsorObjectives } from "../commercialGen";
import { leagueTable } from "../league";
import { applySeasonPrizes, leaguePrizeForPlace, tickSponsorObjectives } from "../rewards";
import { mulberry32 } from "../rng";
import { createNewGame } from "../seed";
import { distinctSectorKeys } from "./brandHelp";

describe("league prizes", () => {
  it("pays the champion more than last place, and Premier more than Islands", () => {
    expect(leaguePrizeForPlace(1, 25, "archipelago-premier")).toBeGreaterThan(
      leaguePrizeForPlace(25, 25, "archipelago-premier"),
    );
    expect(leaguePrizeForPlace(1, 25, "archipelago-premier")).toBeGreaterThan(
      leaguePrizeForPlace(1, 8, "coral-islands"),
    );
  });

  it("credits every club once when the season is complete", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Purse",
      saveId: "prize-1",
      leagueId: "coral-islands",
    });
    const before = Object.fromEntries(state.clubs.map((c) => [c.id, c.balance]));
    const finished = {
      ...state,
      fixtures: state.fixtures.map((f) => ({
        ...f,
        played: true,
        homeGoals: 1,
        awayGoals: 0,
        playedOnDay: 1,
      })),
    };
    const paid = applySeasonPrizes(finished);
    const table = leagueTable(paid.clubs, paid.fixtures, paid.guestClubIds ?? []);
    const userPlace = table.findIndex((r) => r.clubId === state.userClubId) + 1;
    const userPrize = leaguePrizeForPlace(userPlace, table.length, state.leagueId);
    const leagueClubs = paid.clubs.filter((c) => !(paid.guestClubIds ?? []).includes(c.id));
    for (const club of leagueClubs) {
      const place = table.findIndex((r) => r.clubId === club.id) + 1;
      expect(club.balance).toBe(before[club.id]! + leaguePrizeForPlace(place, table.length, state.leagueId));
    }
    expect(paid.ledger?.some((e) => e.kind === "prize" && e.amount === userPrize)).toBe(true);
    expect(paid.seasonPrizePaid).toBe(state.season);
    const again = applySeasonPrizes(paid);
    expect(again.clubs.find((c) => c.id === state.userClubId)!.balance).toBe(
      paid.clubs.find((c) => c.id === state.userClubId)!.balance,
    );
  });
});

describe("sponsor objectives", () => {
  it("always attaches at least one clause", () => {
    const rng = mulberry32(1);
    expect(generateSponsorObjectives(rng, 40000).length).toBeGreaterThanOrEqual(1);
  });

  it("pays a bonus when the signed rule is met", () => {
    let state = createNewGame({
      userClubId: "pearl-city",
      managerName: "Bonus",
      saveId: "obj-1",
    });
    state = {
      ...state,
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, reputation: 90 } : c)),
    };
    state = signSponsorship(state, distinctSectorKeys(state, 1)[0]!, 40000);
    const deal = state.sponsorships![0]!;
    expect(deal.objectives?.length).toBeGreaterThanOrEqual(1);
    state = {
      ...state,
      sponsorships: [
        {
          ...deal,
          objectives: [{ kind: "wins", target: 1, progress: 0, reward: 50000, paid: false }],
        },
      ],
    };
    const homeFx = state.fixtures.find((f) => f.homeClubId === state.userClubId && !f.played)!;
    const played = {
      ...homeFx,
      played: true,
      homeGoals: 2,
      awayGoals: 0,
      playedOnDay: 7,
    };
    const next = tickSponsorObjectives({ ...state, fixtures: state.fixtures.map((f) => (f.id === played.id ? played : f)) }, played);
    const clause = next.sponsorships![0]!.objectives![0]!;
    expect(clause.progress).toBe(1);
    expect(clause.paid).toBe(true);
    expect(next.ledger?.some((e) => e.kind === "sponsor_bonus" && e.amount === 50000)).toBe(true);
    expect(next.clubs.find((c) => c.id === state.userClubId)!.balance).toBe(
      state.clubs.find((c) => c.id === state.userClubId)!.balance + 50000,
    );
  });

  it("pays a league-place clause when the table is final", () => {
    let state = createNewGame({
      userClubId: "coral-island",
      managerName: "Place",
      saveId: "obj-place",
      leagueId: "coral-islands",
    });
    state = {
      ...state,
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, reputation: 90 } : c)),
      sponsorships: [
        {
          id: "test-deal",
          clubId: "coral-island",
          name: "Test Bank",
          weeklyIncome: 20000,
          remainingDays: 80,
          isActive: true,
          objectives: [{ kind: "league_place", target: 8, progress: 0, reward: 90000, paid: false }],
        },
      ],
    };
    const finished = {
      ...state,
      fixtures: state.fixtures.map((f) => ({
        ...f,
        played: true,
        homeGoals: 1,
        awayGoals: 1,
        playedOnDay: 1,
      })),
    };
    const paid = applySeasonPrizes(finished);
    expect(paid.sponsorships![0]!.objectives![0]!.paid).toBe(true);
    expect(paid.ledger?.some((e) => e.kind === "sponsor_bonus" && e.amount === 90000)).toBe(true);
  });
});
