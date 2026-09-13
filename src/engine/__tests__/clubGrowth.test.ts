import { describe, expect, it } from "vitest";
import {
  applyMatchReputation,
  applySeasonReputation,
  leagueStartProfile,
  normalizeLeagueClub,
  simulateAiClubManagement,
} from "../clubGrowth";
import { createNewGame, clubFromSeed } from "../seed";
import { leagueTable } from "../league";
import { overall } from "../ratings";

describe("clubGrowth", () => {
  it("normalizes league clubs to a tight band at new game", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "Fair",
      saveId: "growth-equal-1",
    });
    const leagueClubs = state.clubs.filter((c) => !(state.guestClubIds ?? []).includes(c.id));
    const reps = leagueClubs.map((c) => c.reputation);
    expect(Math.max(...reps) - Math.min(...reps)).toBeLessThanOrEqual(4);
    expect(reps.every((r) => r >= 56 && r <= 60)).toBe(true);
  });

  it("builds squads from normalized reputation not catalog gap", () => {
    const weak = createNewGame({ userClubId: "coral-island", managerName: "A", saveId: "growth-squad-a" });
    const strong = createNewGame({ userClubId: "merdeka-united", managerName: "B", saveId: "growth-squad-b" });
    const avg = (players: typeof weak.players, clubId: string) => {
      const squad = players.filter((p) => p.clubId === clubId);
      return squad.reduce((s, p) => s + overall(p), 0) / squad.length;
    };
    const weakAvg = avg(weak.players, weak.userClubId);
    const strongAvg = avg(strong.players, strong.userClubId);
    expect(Math.abs(weakAvg - strongAvg)).toBeLessThan(3);
  });

  it("shifts reputation after league results", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Rep",
      saveId: "growth-rep-1",
    });
    const home = state.userClubId;
    const away = state.clubs.find((c) => c.id !== home && !(state.guestClubIds ?? []).includes(c.id))!.id;
    const homeBefore = state.clubs.find((c) => c.id === home)!.reputation;
    const awayBefore = state.clubs.find((c) => c.id === away)!.reputation;
    const fx = state.fixtures.find((f) => f.homeClubId === home && f.awayClubId === away)!;
    const next = applyMatchReputation(
      {
        ...state,
        fixtures: state.fixtures.map((f) =>
          f.id === fx.id ? { ...f, played: true, homeGoals: 2, awayGoals: 0, playedOnDay: 7 } : f,
        ),
      },
      { ...fx, played: true, homeGoals: 2, awayGoals: 0, playedOnDay: 7 },
    );
    expect(next.clubs.find((c) => c.id === home)!.reputation).toBe(homeBefore + 1);
    expect(next.clubs.find((c) => c.id === away)!.reputation).toBe(awayBefore - 1);
  });

  it("lets AI rivals upgrade training during the season", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "AI",
      saveId: "growth-ai-1",
    });
    const richRivals = state.clubs.map((c) =>
      c.id === state.userClubId ? c : { ...c, balance: 2_000_000 },
    );
    let working: typeof state = { ...state, clubs: richRivals, day: 7 };
    for (let day = 7; day <= 140; day += 7) {
      working = { ...working, day };
      working = simulateAiClubManagement(working, day);
    }
    const aiUpgraded = working.clubs.some(
      (c) => c.id !== state.userClubId && (c.trainingGroundLevel ?? 1) > 1,
    );
    expect(aiUpgraded).toBe(true);
  });

  it("applies season-end reputation from final table", () => {
    const base = leagueStartProfile("archipelago-premier");
    const clubs = ["a", "b", "c"].map((id) =>
      normalizeLeagueClub(
        clubFromSeed({
          id,
          name: id,
          shortName: id.toUpperCase(),
          color: "#111",
          reputation: base.reputation,
          stadiumCapacity: base.stadiumCapacity,
          ticketPrice: base.ticketPrice,
          balance: base.balance,
        }),
        "archipelago-premier",
        "season-rep-1",
      ),
    );
    const table = leagueTable(clubs, [], []);
    const next = applySeasonReputation(
      { ...createNewGame({ userClubId: "kampung-baru", managerName: "X", saveId: "season-rep-wrap" }), clubs },
      table,
    );
    const champ = next.clubs.find((c) => c.id === table[0]!.clubId)!;
    expect(champ.reputation).toBeGreaterThan(base.reputation);
  });
});
