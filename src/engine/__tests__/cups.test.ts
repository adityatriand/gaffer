import { describe, expect, it } from "vitest";
import { createNewGame } from "../seed";
import { isLeagueFixture } from "../fixtures";
import { buildSeasonCompetitions, cupCompetitionView, maybeAdvanceCupRound, userStillInCup } from "../cups";
import { leagueTable } from "../league";
import { simulateMatchday, userFixtureOnDay } from "../matchSim";

describe("cups", () => {
  it("creates domestic and continental competitions for a new game", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Cup",
      saveId: "cup-new-1",
      leagueId: "archipelago-premier",
    });
    expect(state.competitions?.length).toBe(2);
    expect(state.competitions?.some((c) => c.kind === "domestic_cup")).toBe(true);
    expect(state.competitions?.some((c) => c.kind === "continental_cup")).toBe(true);
    const cupFx = state.fixtures.filter((f) => !isLeagueFixture(f));
    expect(cupFx.length).toBeGreaterThan(0);
    expect(state.competitions?.every((c) => !/fa cup|champions/i.test(`${c.name} ${c.shortName}`))).toBe(true);
  });

  it("keeps guest clubs out of the league table", () => {
    const state = createNewGame({
      userClubId: "harbour-lions",
      managerName: "Guest",
      saveId: "cup-guest-1",
    });
    const table = leagueTable(state.clubs, state.fixtures, state.guestClubIds ?? []);
    for (const id of state.guestClubIds ?? []) {
      expect(table.some((r) => r.clubId === id)).toBe(false);
    }
  });

  it("advances domestic cup to knockout after group stage", () => {
    const state = createNewGame({
      userClubId: "pearl-city",
      managerName: "Draw",
      saveId: "cup-advance-1",
    });
    const domestic = state.competitions!.find((c) => c.kind === "domestic_cup")!;
    const grp = state.fixtures.filter((f) => f.competitionId === domestic.id && f.cupRound === "GRP");
    expect(grp.length).toBeGreaterThan(0);
    expect(grp.some((f) => f.groupId)).toBe(true);

    let working = state;
    for (const fx of grp.filter((f) => f.homeClubId !== f.awayClubId)) {
      working = {
        ...working,
        fixtures: working.fixtures.map((f) =>
          f.id === fx.id ? { ...f, played: true, homeGoals: 2, awayGoals: 0, playedOnDay: fx.scheduledDay ?? 11 } : f,
        ),
      };
    }
    const next = maybeAdvanceCupRound(working, domestic.id);
    expect(next.fixtures.some((f) => f.competitionId === domestic.id && f.cupRound === "QF")).toBe(true);
  });

  it("schedules cup ties on explicit calendar days", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Day",
      saveId: "cup-day-1",
    });
    const cupFx = state.fixtures.find((f) => !isLeagueFixture(f) && f.homeClubId !== f.awayClubId);
    expect(cupFx?.scheduledDay).toBeGreaterThan(0);
    const userCup = state.fixtures.find(
      (f) =>
        !isLeagueFixture(f) &&
        (f.homeClubId === state.userClubId || f.awayClubId === state.userClubId),
    );
    if (userCup) {
      expect(userStillInCup(state, userCup.competitionId!)).toBe(true);
      const onDay = userFixtureOnDay(state, userCup.scheduledDay!);
      expect(onDay?.id).toBe(userCup.id);
    }
  });

  it("exposes group tables and knockout rounds for cup UI", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "View",
      saveId: "cup-view-1",
    });
    const domestic = state.competitions!.find((c) => c.kind === "domestic_cup")!;
    const view = cupCompetitionView(state, domestic.id);
    expect(view.groupStageStarted).toBe(true);
    expect(view.groups.length).toBeGreaterThanOrEqual(4);
    expect(view.knockoutRounds.length).toBe(0);
  });

  it("buildSeasonCompetitions scales continental slots by league", () => {
    const premier = buildSeasonCompetitions(
      "archipelago-premier",
      1,
      ["a", "b", "c", "d", "e"],
      ["x", "y", "z", "w", "v", "u", "t", "s"],
      "cfg-1",
    );
    const islands = buildSeasonCompetitions(
      "coral-islands",
      1,
      ["a", "b", "c", "d", "e", "f", "g", "h"],
      ["x", "y", "z", "w", "v", "u", "t", "s"],
      "cfg-2",
    );
    expect(premier.competitions.find((c) => c.kind === "continental_cup")).toBeTruthy();
    expect(islands.competitions.find((c) => c.kind === "continental_cup")).toBeTruthy();
    expect(premier.competitions[0]!.name).not.toMatch(/FA Cup|Champions/i);
    expect(premier.competitions[0]!.name).not.toEqual(premier.competitions[1]!.name);
  });
});

describe("cup matchday", () => {
  it("simulates league MD1 without breaking cup fixtures", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Mix",
      saveId: "cup-mix-1",
    });
    const fx = userFixtureOnDay(state, 7);
    expect(fx).toBeTruthy();
    expect(isLeagueFixture(fx!)).toBe(true);
    const result = simulateMatchday(state, fx!.id);
    const unplayedCups = result.state.fixtures.filter((f) => !isLeagueFixture(f) && !f.played);
    expect(unplayedCups.length).toBeGreaterThan(0);
  });
});
