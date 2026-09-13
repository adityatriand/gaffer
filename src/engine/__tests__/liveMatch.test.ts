import { describe, expect, it } from "vitest";
import { createNewGame } from "../seed";
import { userFixtureOnMatchday } from "../matchSim";
import { clubXi, defaultTactics } from "../tactics";
import { mulberry32 } from "../rng";
import {
  canMakeChanges,
  clockLabel,
  finishLiveMatch,
  fullTimeEnd,
  liveChangeFormation,
  liveSubstitute,
  possessionWeight,
  resolveMinute,
  resumeLiveMatch,
  startLiveMatch,
  tickLiveMinute,
  considerOpponentReact,
  userBench,
  userPitch,
} from "../liveMatch";

function playToFullTime(state: ReturnType<typeof createNewGame>, fixtureId: string) {
  let match = startLiveMatch(state, fixtureId);
  let guard = 0;
  while (match.status !== "ft" && guard < 250) {
    guard += 1;
    if (match.status === "ht" || match.status === "dead") {
      match = resumeLiveMatch(match);
      continue;
    }
    match = tickLiveMinute(state, match);
  }
  return match;
}

describe("live match", () => {
  it("plays through stoppage time with split possession", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Live",
      saveId: "live-1",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    const match = playToFullTime(state, fx.id);
    expect(match.status).toBe("ft");
    expect(match.minute).toBe(fullTimeEnd(match));
    expect(match.minute).toBeGreaterThan(90);
    expect(match.homeStats.possession).toBeGreaterThan(20);
    expect(match.awayStats.possession).toBeGreaterThan(20);
    const total = match.homeStats.possession + match.awayStats.possession;
    const homeShare = match.homeStats.possession / total;
    expect(homeShare).toBeGreaterThan(0.25);
    expect(homeShare).toBeLessThan(0.75);
    expect(match.events.some((e) => e.kind === "ht")).toBe(true);
    expect(match.events.some((e) => e.kind === "whistle")).toBe(true);
    expect(match.events.some((e) => /added minute/.test(e.text))).toBe(true);
    const touches = Object.values(match.playerStats).reduce((s, p) => s + (p.touches ?? 0), 0);
    expect(touches).toBeGreaterThan(20);
  });

  it("the opponent chases when two goals down at half-time", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "AiChase",
      saveId: "live-ai-chase",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    let match = startLiveMatch(state, fx.id);
    const aiHome = match.homeClubId !== match.userClubId;
    match = {
      ...match,
      minute: 45,
      status: "ht",
      homeGoals: aiHome ? 0 : 2,
      awayGoals: aiHome ? 2 : 0,
    };
    match = considerOpponentReact(state, match, true);
    const form = aiHome ? match.homeFormation : match.awayFormation;
    const ment = aiHome ? match.homeTactics.mentality : match.awayTactics.mentality;
    expect(["3-4-3", "4-3-3", "4-2-3-1"]).toContain(form);
    expect(["attacking", "all-out"]).toContain(ment);
    expect(match.events.some((e) => e.kind === "formation" && e.clubId !== match.userClubId)).toBe(true);
  });

  it("queues a sub during live play and applies it at a dead ball", () => {
    const state = createNewGame({
      userClubId: "harbour-lions",
      managerName: "Tactico",
      saveId: "live-2",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    let match = startLiveMatch(state, fx.id);
    match = tickLiveMinute(state, match);
    expect(match.status).toBe("live");
    const pitch = userPitch(state, match);
    const bench = userBench(state, match);
    const off = pitch.find((p) => p.position !== "GK")!;
    const on = bench.find((p) => p.position === off.position) ?? bench[0];
    match = liveSubstitute(state, match, off.id, on.id);
    expect(match.queuedOffId).toBe(off.id);
    expect(match.userSubsUsed).toBe(0);
    expect(canMakeChanges(match)).toBe(false);

    let guard = 0;
    while (match.userSubsUsed === 0 && match.status !== "ft" && guard < 120) {
      guard += 1;
      if (match.status === "ht" || match.status === "dead") {
        match = liveSubstitute(state, match, off.id, on.id);
        break;
      }
      match = tickLiveMinute(state, match);
    }
    expect(match.userSubsUsed).toBeGreaterThanOrEqual(1);
    const ids = match.userClubId === match.homeClubId ? match.homeXiIds : match.awayXiIds;
    expect(ids).toContain(on.id);
    expect(ids).not.toContain(off.id);

    if (match.status === "ht" || match.status === "dead") {
      match = liveChangeFormation(state, match, "4-4-2");
    } else {
      match = liveChangeFormation(state, match, "4-4-2");
    }
    const queuedOrApplied =
      match.queuedFormation === "4-4-2" ||
      (match.userClubId === match.homeClubId ? match.homeFormation : match.awayFormation) === "4-4-2";
    expect(queuedOrApplied).toBe(true);
  });

  it("blocks a subbed-off player from returning", () => {
    const state = createNewGame({
      userClubId: "harbour-lions",
      managerName: "NoReentry",
      saveId: "live-no-reentry",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    let match = startLiveMatch(state, fx.id);
    match = { ...match, status: "dead", needsAttention: null };
    const pitch = userPitch(state, match);
    const bench = userBench(state, match);
    const a = pitch.find((p) => p.position !== "GK")!;
    const b = bench.find((p) => p.position === a.position) ?? bench[0];
    match = liveSubstitute(state, match, a.id, b.id);
    expect(match.userSubsUsed).toBe(1);
    expect(match.subbedOffIds).toContain(a.id);
    expect(userBench(state, match).map((p) => p.id)).not.toContain(a.id);
    const c = userBench(state, match).find((p) => p.id !== a.id)!;
    expect(() => liveSubstitute(state, match, b.id, a.id)).toThrow(/already been substituted off/i);
    match = liveSubstitute(state, match, b.id, c.id);
    expect(match.subbedOffIds).toEqual(expect.arrayContaining([a.id, b.id]));
    expect(userBench(state, match).map((p) => p.id)).not.toContain(b.id);
  });

  it("shows 90+ clock during second-half stoppage", () => {
    const state = createNewGame({
      userClubId: "pearl-city",
      managerName: "Clock",
      saveId: "live-clock",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    let match = startLiveMatch(state, fx.id);
    match = { ...match, addedFirst: 2, addedSecond: 3, minute: 94, status: "live" };
    expect(clockLabel(match)).toBe("90+2'");
  });

  it("uses unique event ids for home and away in the same minute", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Ids",
      saveId: "live-ids",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    const match = playToFullTime(state, fx.id);
    const ids = match.events.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("does not produce blowout scorelines every week for a mid-table side", () => {
    const blowouts: number[] = [];
    for (let i = 0; i < 24; i += 1) {
      const state = createNewGame({
        userClubId: "kampung-baru",
        managerName: "Bal",
        saveId: `live-balance-${i}`,
      });
      const fx = userFixtureOnMatchday(state, 1)!;
      const match = playToFullTime(state, fx.id);
      const userHome = fx.homeClubId === state.userClubId;
      const userGoals = userHome ? match.homeGoals : match.awayGoals;
      blowouts.push(userGoals);
    }
    const avg = blowouts.reduce((s, g) => s + g, 0) / blowouts.length;
    const sixPlus = blowouts.filter((g) => g >= 6).length;
    expect(avg).toBeLessThan(4.5);
    expect(sixPlus).toBeLessThan(blowouts.length * 0.4);
  });

  it("writes the result into the save when finished", () => {
    const state = createNewGame({
      userClubId: "pearl-city",
      managerName: "Closer",
      saveId: "live-3",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    const match = playToFullTime(state, fx.id);
    const next = finishLiveMatch(state, match);
    const stored = next.fixtures.find((f) => f.id === fx.id)!;
    expect(stored.played).toBe(true);
    expect(stored.homeGoals).toBe(match.homeGoals);
    expect(stored.awayGoals).toBe(match.awayGoals);
    expect(next.lastMatchEvents.some((e) => e.kind === "whistle")).toBe(true);
    expect(next.lastMatchReport?.fixtureId).toBe(fx.id);
    expect(next.lastMatchReport?.analysis.length).toBeGreaterThan(0);
    expect((next.lastMatchReport?.homeStats.shots ?? 0) + (next.lastMatchReport?.awayStats.shots ?? 0)).toBeGreaterThan(0);
  });

  it("samples possession each minute instead of a fixed midfield split", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Poss",
      saveId: "live-poss-1",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    const homeClub = state.clubs.find((c) => c.id === fx.homeClubId)!;
    const awayClub = state.clubs.find((c) => c.id === fx.awayClubId)!;
    const homeXi = clubXi(state.players, homeClub.id, homeClub.formation);
    const awayXi = clubXi(state.players, awayClub.id, awayClub.formation);
    const shares = new Set<string>();
    for (let i = 0; i < 24; i += 1) {
      const r = resolveMinute({
        minute: 12,
        fixtureId: fx.id,
        homeClub,
        awayClub,
        homeXi,
        awayXi,
        homeFormation: homeClub.formation,
        awayFormation: awayClub.formation,
        rng: mulberry32(i * 17 + 3),
        homeGoals: 0,
        awayGoals: 0,
        yellowIds: [],
        playerStats: {},
      });
      shares.add(r.homeDelta.possession.toFixed(2));
    }
    expect(shares.size).toBeGreaterThan(2);
  });

  it("gives less of the ball to a parked bus than to all-out attack", () => {
    const state = createNewGame({
      userClubId: "harbour-lions",
      managerName: "Poss2",
      saveId: "live-poss-2",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    const homeClub = state.clubs.find((c) => c.id === fx.homeClubId)!;
    const xi = clubXi(state.players, homeClub.id, homeClub.formation);
    const parked = possessionWeight(
      xi,
      { ...homeClub, tactics: { ...defaultTactics(), ...homeClub.tactics, mentality: "park-the-bus", pressing: "low", tempo: "slow" } },
      homeClub.formation,
      true,
      0,
      0,
    );
    const chasing = possessionWeight(
      xi,
      { ...homeClub, tactics: { ...defaultTactics(), ...homeClub.tactics, mentality: "all-out", pressing: "high", tempo: "fast" } },
      homeClub.formation,
      true,
      0,
      0,
    );
    expect(parked).toBeLessThan(chasing);
  });
});
