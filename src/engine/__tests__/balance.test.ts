import { describe, expect, it } from "vitest";
import { advanceDay } from "../calendar";
import { createNewGame } from "../seed";
import { simulateMatchday, userFixtureOnDay } from "../matchSim";
import { resolveMinute } from "../liveMatch";
import { overall } from "../ratings";
import { mulberry32 } from "../rng";
import { BALANCE_VERSION, rebalanceLegacy } from "../difficulty";
import { normalizeState } from "../clubOps";
import { developPlayers } from "../season";
import { aiSignings } from "../transfers";
import type { Club, GameState, Player } from "../types";

function playSeason(state: GameState): GameState {
  for (let guard = 0; guard < 600; guard++) {
    const r = advanceDay(state);
    if (r.ok) {
      state = r.state;
      continue;
    }
    if (r.reason === "season_over") break;
    state = simulateMatchday(state, userFixtureOnDay(state, state.day)!.id).state;
  }
  return state;
}

const leagueClubs = (s: GameState) => s.clubs.filter((c) => !(s.guestClubIds ?? []).includes(c.id));

describe("balance", () => {
  const season = playSeason(createNewGame({ userClubId: "spice-rovers", managerName: "B", saveId: "bal-1" }));

  it("plays a season with real-football scorelines", () => {
    const league = season.fixtures.filter((f) => f.played && (f.competitionId ?? "league") === "league");
    const goals = league.reduce((a, f) => a + (f.homeGoals ?? 0) + (f.awayGoals ?? 0), 0) / league.length;
    const draws = league.filter((f) => f.homeGoals === f.awayGoals).length / league.length;
    expect(goals).toBeGreaterThanOrEqual(2.2);
    expect(goals).toBeLessThanOrEqual(3.0);
    expect(draws).toBeGreaterThanOrEqual(0.18);
    expect(draws).toBeLessThanOrEqual(0.32);
  });

  it("keeps computer clubs solvent over a season", () => {
    const ai = leagueClubs(season).filter((c) => c.id !== season.userClubId);
    expect(Math.min(...ai.map((c) => c.balance))).toBeGreaterThan(-1_000_000);
  });

  it("spreads squads around CA 11-13 with room to grow", () => {
    const s = createNewGame({ userClubId: "pearl-city", managerName: "B", saveId: "bal-2" });
    const all = s.players.map(overall);
    const mean = all.reduce((a, b) => a + b, 0) / all.length;
    expect(mean).toBeGreaterThan(10.5);
    expect(mean).toBeLessThan(13.5);
    expect(Math.min(...all)).toBeLessThanOrEqual(8);
  });

  it("lets a clearly stronger side win most matches", () => {
    const s = createNewGame({ userClubId: "orchid-town", managerName: "B", saveId: "bal-3" });
    const club = { ...s.clubs[0], reputation: 55 } as Club;
    const xi = s.players.filter((p) => p.clubId === club.id && p.isStarter);
    const boost = (p: Player): Player => {
      const up = (n: number) => Math.min(20, n + 3);
      return { ...p, id: `${p.id}-s`, pace: up(p.pace), shooting: up(p.shooting), passing: up(p.passing), dribbling: up(p.dribbling), defending: up(p.defending), physical: up(p.physical), goalkeeping: up(p.goalkeeping) };
    };
    const strong = xi.map(boost);
    let wins = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const rng = mulberry32(seed);
      let homeGoals = 0;
      let awayGoals = 0;
      let yellowIds: string[] = [];
      let playerStats = {};
      for (let minute = 1; minute <= 90; minute++) {
        const r = resolveMinute({ minute, fixtureId: `f${seed}`, homeClub: club, awayClub: { ...club, id: `${club.id}-b` }, homeXi: strong, awayXi: xi, homeFormation: club.formation, awayFormation: club.formation, rng, homeGoals, awayGoals, yellowIds, playerStats });
        ({ homeGoals, awayGoals, yellowIds, playerStats } = r);
      }
      if (homeGoals > awayGoals) wins++;
    }
    expect(wins / 200).toBeGreaterThanOrEqual(0.55);
  });

  it("tilts computer squads by difficulty", () => {
    const avgAi = (difficulty: "easy" | "normal" | "hard") => {
      const s = createNewGame({ userClubId: "spice-rovers", managerName: "B", saveId: "bal-4", difficulty });
      const ai = s.players.filter((p) => p.clubId !== s.userClubId);
      return ai.reduce((a, p) => a + overall(p), 0) / ai.length;
    };
    expect(avgAi("easy")).toBeLessThan(avgAi("normal"));
    expect(avgAi("hard")).toBeGreaterThan(avgAi("normal"));
    const normal = createNewGame({ userClubId: "spice-rovers", managerName: "B", saveId: "bal-4" });
    const hard = createNewGame({ userClubId: "spice-rovers", managerName: "B", saveId: "bal-4", difficulty: "hard" });
    const mine = (s: GameState) => s.players.filter((p) => p.clubId === s.userClubId).map(overall);
    expect(mine(hard)).toEqual(mine(normal));
  });

  it("rescales a pre-rebalance save once", () => {
    const fresh = createNewGame({ userClubId: "spice-rovers", managerName: "B", saveId: "bal-5" });
    const legacy: GameState = { ...fresh, balanceVersion: undefined, difficulty: undefined, players: fresh.players.map((p) => ({ ...p, goalkeeping: 20, shooting: 18, wage: 1000 })) };
    const once = rebalanceLegacy(legacy);
    expect(once.balanceVersion).toBe(BALANCE_VERSION);
    expect(once.difficulty).toBe("normal");
    expect(once.players[0].goalkeeping).toBe(14);
    expect(once.players[0].shooting).toBe(13);
    expect(once.players[0].wage).toBe(550);
    expect(rebalanceLegacy(once)).toBe(once);
    expect(normalizeState(once).players[0].goalkeeping).toBe(14);
  });

  it("ages every player, grows the young and slows the old", () => {
    const s = createNewGame({ userClubId: "spice-rovers", managerName: "B", saveId: "bal-6" });
    const young = { ...s.players[1], age: 19, potential: 20 };
    const old = { ...s.players[2], age: 33 };
    const [y, o] = developPlayers([young, old], s.saveId, 1);
    expect(y.age).toBe(20);
    expect(overall(y)).toBeGreaterThanOrEqual(overall(young));
    expect(o.pace).toBeLessThan(old.pace);
    expect(o.physical).toBeLessThan(old.physical);
  });

  it("has computer clubs sign a free agent who beats their weakest starter", () => {
    const s = createNewGame({ userClubId: "spice-rovers", managerName: "B", saveId: "bal-7" });
    const club = leagueClubs(s).find((c) => c.id !== s.userClubId)!;
    const weakest = s.players.filter((p) => p.clubId === club.id && p.isStarter).sort((a, b) => overall(a) - overall(b))[0];
    const star: Player = { ...weakest, id: "fa-star", clubId: "free-agent", isStarter: false, value: 100_000, pace: 20, shooting: 20, passing: 20, dribbling: 20, defending: 20, physical: 20, goalkeeping: 20 };
    const next = aiSignings({ ...s, players: [...s.players, star], clubs: s.clubs.map((c) => (c.id === club.id ? { ...c, balance: 5_000_000 } : c)) });
    const signedBy = next.players.find((p) => p.id === "fa-star")!;
    expect(next.clubs.some((c) => signedBy.clubId === c.id && c.id !== s.userClubId)).toBe(true);
    expect(signedBy.isStarter).toBe(true);
  });
});
