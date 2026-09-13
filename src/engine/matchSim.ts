import { clubDefaults, gateFill, prependNews, pushLedger, settleMerch } from "./clubOps";
import { competitionLabel, LEAGUE_COMPETITION_ID } from "./competitions";
import { advanceAllCups } from "./cups";
import { applyMatchReputation } from "./clubGrowth";
import { MATCHDAY_MERCH_MULTIPLIER } from "./merch";
import { applySeasonPrizes, tickSponsorObjectives } from "./rewards";
import { fixtureScheduledDay, isKnockoutFixture, isLeagueFixture } from "./fixtures";
import { resolveMinute, rollAddedTime } from "./liveMatch";
import { attachReport, buildMatchReport, pushRoundResult, roundFromFixture } from "./matchReport";
import { simulateWorldDay } from "./worldSim";
import { clamp, hashString, mulberry32, randInt } from "./rng";
import { clubXi, counterShapePlan, tacticsOf } from "./tactics";
import type { Fixture, GameState, MatchEvent, Player, SideStats, TeamTactics } from "./types";

function pushNews(state: GameState, title: string, body: string): GameState {
  return {
    ...state,
    news: prependNews(state.news, {
      id: `${state.saveId}-n-${state.day}-${state.news.length}`,
      day: state.day,
      title,
      body,
    }),
  };
}

export type MatchSimResult = {
  state: GameState;
  fixture: Fixture;
  events: MatchEvent[];
  homeGoals: number;
  awayGoals: number;
  homeStats: SideStats;
  awayStats: SideStats;
};

function fixtureLabel(state: GameState, fixture: Fixture): string {
  const comp = competitionLabel(state, fixture.competitionId);
  if (isLeagueFixture(fixture)) return `MD${fixture.matchday}`;
  return `${comp} ${fixture.cupRound ?? ""}`.trim();
}

function simulateOne(
  state: GameState,
  fixture: Fixture,
  rng: () => number,
): { fixture: Fixture; events: MatchEvent[]; playerPatches: Map<string, Partial<Player>>; homeIncome: number; homeStats: SideStats; awayStats: SideStats } {
  const homeClub = state.clubs.find((c) => c.id === fixture.homeClubId)!;
  const awayClub = state.clubs.find((c) => c.id === fixture.awayClubId)!;
  let homeXi = clubXi(state.players, homeClub.id, homeClub.formation);
  let awayXi = clubXi(state.players, awayClub.id, awayClub.formation);

  let homeGoals = 0;
  let awayGoals = 0;
  let yellowIds: string[] = [];
  let playerStats = {};
  let homeStats: SideStats = {
    shots: 0,
    shotsOnTarget: 0,
    possession: 0,
    fouls: 0,
    corners: 0,
    yellows: 0,
    reds: 0,
  };
  let awayStats: SideStats = { ...homeStats };
  const events: MatchEvent[] = [
    {
      id: `${fixture.id}-ko`,
      fixtureId: fixture.id,
      minute: 0,
      kind: "kickoff",
      text: `Kick-off: ${homeClub.shortName} vs ${awayClub.shortName}`,
    },
  ];
  const injuredIds = new Set<string>();
  const redIds = new Set<string>();

  let homeFormation = homeClub.formation;
  let awayFormation = awayClub.formation;
  let homeTactics = tacticsOf(homeClub.tactics);
  let awayTactics = tacticsOf(awayClub.tactics);
  let lastHomeAdjust = -99;
  let lastAwayAdjust = -99;

  const added = rollAddedTime(rng);
  const htAt = 45 + added.addedFirst;
  const secondAddedAt = 90 + added.addedFirst;
  const ftAt = 90 + added.addedFirst + added.addedSecond;

  const reactSide = (isHome: boolean, minute: number, force: boolean) => {
    const clubId = isHome ? homeClub.id : awayClub.id;
    if (clubId === state.userClubId) return;
    const last = isHome ? lastHomeAdjust : lastAwayAdjust;
    if (!force && minute - last < 12) return;
    const squad = state.players.filter((p) => p.clubId === clubId && p.injuredDays <= 0);
    const plan = counterShapePlan({
      squad,
      isHome,
      minute,
      goalsFor: isHome ? homeGoals : awayGoals,
      goalsAgainst: isHome ? awayGoals : homeGoals,
      oppFormation: isHome ? awayFormation : homeFormation,
      oppMentality: isHome ? awayTactics.mentality : homeTactics.mentality,
    });
    const cur: TeamTactics = isHome ? homeTactics : awayTactics;
    const curForm = isHome ? homeFormation : awayFormation;
    if (curForm === plan.formation && cur.mentality === plan.mentality) return;
    const nextT = tacticsOf({ ...cur, mentality: plan.mentality, pressing: plan.pressing, width: plan.width, tempo: plan.tempo });
    if (isHome) {
      homeFormation = plan.formation;
      homeTactics = nextT;
      lastHomeAdjust = minute;
    } else {
      awayFormation = plan.formation;
      awayTactics = nextT;
      lastAwayAdjust = minute;
    }
  };

  for (let minute = 1; minute <= ftAt; minute += 1) {
    const resolved = resolveMinute({
      minute,
      fixtureId: fixture.id,
      homeClub,
      awayClub,
      homeXi,
      awayXi,
      homeFormation,
      awayFormation,
      homeTactics,
      awayTactics,
      rng,
      homeGoals,
      awayGoals,
      yellowIds,
      playerStats,
    });
    homeGoals = resolved.homeGoals;
    awayGoals = resolved.awayGoals;
    yellowIds = resolved.yellowIds;
    playerStats = resolved.playerStats;
    homeStats = {
      shots: homeStats.shots + resolved.homeDelta.shots,
      shotsOnTarget: homeStats.shotsOnTarget + resolved.homeDelta.shotsOnTarget,
      possession: homeStats.possession + resolved.homeDelta.possession,
      fouls: homeStats.fouls + resolved.homeDelta.fouls,
      corners: homeStats.corners + resolved.homeDelta.corners,
      yellows: homeStats.yellows + resolved.homeDelta.yellows,
      reds: homeStats.reds + resolved.homeDelta.reds,
    };
    awayStats = {
      shots: awayStats.shots + resolved.awayDelta.shots,
      shotsOnTarget: awayStats.shotsOnTarget + resolved.awayDelta.shotsOnTarget,
      possession: awayStats.possession + resolved.awayDelta.possession,
      fouls: awayStats.fouls + resolved.awayDelta.fouls,
      corners: awayStats.corners + resolved.awayDelta.corners,
      yellows: awayStats.yellows + resolved.awayDelta.yellows,
      reds: awayStats.reds + resolved.awayDelta.reds,
    };
    events.push(...resolved.events);
    const scored = resolved.events.some((e) => e.kind === "goal");
    if (scored || minute === htAt || minute === 60 || minute === 75) {
      reactSide(true, minute, scored || minute === htAt);
      reactSide(false, minute, scored || minute === htAt);
    }
    if (minute === 45) {
      events.push({
        id: `${fixture.id}-add1`,
        fixtureId: fixture.id,
        minute: 45,
        kind: "info",
        text: `Minimum ${added.addedFirst} added minute${added.addedFirst === 1 ? "" : "s"}`,
      });
    }
    if (minute === htAt) {
      events.push({
        id: `${fixture.id}-ht`,
        fixtureId: fixture.id,
        minute,
        kind: "ht",
        text: `Half time ${homeClub.shortName} ${homeGoals}–${awayGoals} ${awayClub.shortName}`,
      });
    }
    if (minute === secondAddedAt) {
      events.push({
        id: `${fixture.id}-add2`,
        fixtureId: fixture.id,
        minute,
        kind: "info",
        text: `Minimum ${added.addedSecond} added minute${added.addedSecond === 1 ? "" : "s"}`,
      });
    }
    for (const id of resolved.injuredIds) injuredIds.add(id);
    for (const id of resolved.redIds) {
      redIds.add(id);
      homeXi = homeXi.filter((p) => p.id !== id);
      awayXi = awayXi.filter((p) => p.id !== id);
    }
    homeXi = homeXi.map((p) =>
      injuredIds.has(p.id) ? { ...p, injuredDays: Math.max(p.injuredDays, 1) } : p,
    );
    awayXi = awayXi.map((p) =>
      injuredIds.has(p.id) ? { ...p, injuredDays: Math.max(p.injuredDays, 1) } : p,
    );
  }

  if (isKnockoutFixture(fixture) && homeGoals === awayGoals) {
    if (rng() < 0.54) homeGoals += 1;
    else awayGoals += 1;
    events.push({
      id: `${fixture.id}-pen`,
      fixtureId: fixture.id,
      minute: ftAt,
      kind: "info",
      text: `Penalties — ${homeGoals > awayGoals ? homeClub.shortName : awayClub.shortName} through`,
    });
  }

  events.push({
    id: `${fixture.id}-ft`,
    fixtureId: fixture.id,
    minute: ftAt,
    kind: "whistle",
    text: `Full time ${homeClub.shortName} ${homeGoals}–${awayGoals} ${awayClub.shortName}`,
  });

  const patches = new Map<string, Partial<Player>>();
  const xiAll = [...clubXi(state.players, homeClub.id, homeClub.formation), ...clubXi(state.players, awayClub.id, awayClub.formation)];
  for (const p of xiAll) {
    const injured = injuredIds.has(p.id);
    const days = injured ? randInt(rng, 7, 21) : 0;
    const deltaForm =
      (p.clubId === homeClub.id && homeGoals > awayGoals) ||
      (p.clubId === awayClub.id && awayGoals > homeGoals)
        ? 1
        : (p.clubId === homeClub.id && homeGoals < awayGoals) ||
            (p.clubId === awayClub.id && awayGoals < homeGoals)
          ? -1
          : 0;
    patches.set(p.id, {
      fitness: clamp(p.fitness - (injured ? 20 : 8), 20, 100),
      sharpness: clamp(p.sharpness + 3, 20, 100),
      morale: clamp(p.morale + deltaForm * 4, 20, 100),
      form: clamp(p.form + deltaForm, 1, 20),
      injuredDays: injured ? days : p.injuredDays,
    });
  }

  const fill = gateFill(clubDefaults(homeClub), homeGoals + awayGoals);
  const homeIncome = Math.round(homeClub.stadiumCapacity * fill * homeClub.ticketPrice);

  const day = fixtureScheduledDay(fixture);
  return {
    fixture: {
      ...fixture,
      played: true,
      homeGoals,
      awayGoals,
      playedOnDay: day,
    },
    events,
    playerPatches: patches,
    homeIncome,
    homeStats,
    awayStats,
  };
}

function applySimBatch(state: GameState, batch: Fixture[], userFixtureId?: string): { state: GameState; userEvents: MatchEvent[]; userResult?: Fixture; userHomeStats?: SideStats; userAwayStats?: SideStats } {
  let next = state;
  let userEvents: MatchEvent[] = [];
  let userResult: Fixture | undefined;
  let userHomeStats: SideStats | undefined;
  let userAwayStats: SideStats | undefined;

  for (const fx of batch) {
    if (fx.homeClubId === fx.awayClubId) continue;
    const rng = mulberry32(hashString(`${next.saveId}:${fx.id}`));
    const sim = simulateOne(next, fx, rng);
    next = {
      ...next,
      fixtures: next.fixtures.map((f) => (f.id === fx.id ? sim.fixture : f)),
      players: next.players.map((p) => {
        const patch = sim.playerPatches.get(p.id);
        return patch ? { ...p, ...patch } : p;
      }),
      clubs: next.clubs.map((c) => {
        if (c.id !== fx.homeClubId) return c;
        return { ...c, balance: c.balance + sim.homeIncome };
      }),
    };
    next = applyMatchReputation(next, sim.fixture);

    const home = next.clubs.find((c) => c.id === fx.homeClubId)!;
    const away = next.clubs.find((c) => c.id === fx.awayClubId)!;
    const label = fixtureLabel(next, sim.fixture);
    const round = roundFromFixture(next, sim.fixture, {
      homeStats: sim.homeStats,
      awayStats: sim.awayStats,
      events: sim.events,
    });
    next = {
      ...next,
      roundResults: pushRoundResult(next, round),
    };
    next = pushNews(
      next,
      `${home.shortName} ${sim.fixture.homeGoals}–${sim.fixture.awayGoals} ${away.shortName}`,
      `${label}: ${home.name} ${sim.fixture.homeGoals}–${sim.fixture.awayGoals} ${away.name}.`,
    );

    if (fx.homeClubId === next.userClubId || fx.awayClubId === next.userClubId) {
      next = tickSponsorObjectives(next, sim.fixture);
    }
    if (fx.id === userFixtureId) {
      userEvents = sim.events;
      userResult = sim.fixture;
      userHomeStats = sim.homeStats;
      userAwayStats = sim.awayStats;
      if (fx.homeClubId === next.userClubId && sim.homeIncome) {
        next = {
          ...next,
          ledger: pushLedger(next, "ticket", sim.homeIncome, `Gate receipts · ${label}`),
        };
      }
      if (fx.homeClubId === next.userClubId) {
        next = settleMerch(next, { multiplier: MATCHDAY_MERCH_MULTIPLIER, note: `Stadium shop · ${label}` });
      }
    }
  }

  next = advanceAllCups(next);
  return { state: next, userEvents, userResult, userHomeStats, userAwayStats };
}

/** Simulate every unplayed fixture scheduled for this fixture's day. */
export function simulateMatchday(state: GameState, userFixtureId: string): MatchSimResult {
  const userFx = state.fixtures.find((f) => f.id === userFixtureId);
  if (!userFx) throw new Error("Fixture not found");
  if (userFx.played) throw new Error("Fixture already played");

  const day = fixtureScheduledDay(userFx);
  let next: GameState = {
    ...state,
    day,
    fixtures: [...state.fixtures],
    players: [...state.players],
    clubs: state.clubs.map((c) => ({ ...c })),
  };

  const batch = next.fixtures.filter((f) => !f.played && fixtureScheduledDay(f) === day && f.homeClubId !== f.awayClubId);
  const { state: simmed, userEvents, userResult, userHomeStats, userAwayStats } = applySimBatch(next, batch, userFixtureId);
  next = simmed;

  if (!userResult || !userHomeStats || !userAwayStats) throw new Error("User fixture was not simulated");

  const report = buildMatchReport({
    state: next,
    fixtureId: userResult.id,
    matchday: userResult.matchday,
    homeClubId: userResult.homeClubId,
    awayClubId: userResult.awayClubId,
    homeGoals: userResult.homeGoals ?? 0,
    awayGoals: userResult.awayGoals ?? 0,
    homeStats: userHomeStats,
    awayStats: userAwayStats,
    events: userEvents,
  });

  next = simulateWorldDay(next, day);
  next = applySeasonPrizes(next);

  return {
    state: attachReport({ ...next, lastMatchEvents: userEvents }, report),
    fixture: userResult,
    events: userEvents,
    homeGoals: userResult.homeGoals ?? 0,
    awayGoals: userResult.awayGoals ?? 0,
    homeStats: userHomeStats,
    awayStats: userAwayStats,
  };
}

/** Instantly sim remaining day fixtures except an already-finished user match. */
export function simulateRestOfMatchday(state: GameState, skipFixtureId: string): GameState {
  const userFx = state.fixtures.find((f) => f.id === skipFixtureId);
  if (!userFx) return state;
  return simulateOpenMatchday(state, fixtureScheduledDay(userFx), skipFixtureId);
}

/** Simulate every unplayed fixture on a calendar day (bye rounds / leftover AI games). */
export function simulateOpenMatchday(state: GameState, day: number, skipFixtureId?: string): GameState {
  const batch = state.fixtures.filter(
    (f) => !f.played && fixtureScheduledDay(f) === day && f.id !== skipFixtureId && f.homeClubId !== f.awayClubId,
  );
  const { state: next } = applySimBatch(state, batch);
  return applySeasonPrizes(simulateWorldDay(next, day));
}

export function userFixtureOnDay(state: GameState, day: number): Fixture | undefined {
  return state.fixtures.find(
    (f) =>
      fixtureScheduledDay(f) === day &&
      f.homeClubId !== f.awayClubId &&
      (f.homeClubId === state.userClubId || f.awayClubId === state.userClubId),
  );
}

/** @deprecated Use userFixtureOnDay — kept for tests keyed to league MD1 = day 7. */
export function userFixtureOnMatchday(state: GameState, matchday: number): Fixture | undefined {
  return userFixtureOnDay(state, matchday * 7);
}

export function fixturesOnDay(state: GameState, day: number): Fixture[] {
  return state.fixtures.filter((f) => !f.played && fixtureScheduledDay(f) === day && f.homeClubId !== f.awayClubId);
}

export { LEAGUE_COMPETITION_ID };
