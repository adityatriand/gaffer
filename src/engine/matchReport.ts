import type { Fixture, GameState, MatchEvent, MatchReport, PlayerRating, RoundResult, SideStats } from "./types";

type PlayerMatchStats = {
  goals: number;
  shots: number;
  yellow: boolean;
  red: boolean;
};

function ratingNote(rating: number): string {
  if (rating >= 8.5) return "Outstanding";
  if (rating >= 7.5) return "Very good";
  if (rating >= 6.8) return "Solid";
  if (rating >= 6.0) return "Average";
  if (rating >= 5.2) return "Quiet";
  return "Poor";
}

export function buildMatchReport(input: {
  state: GameState;
  fixtureId: string;
  matchday: number;
  homeClubId: string;
  awayClubId: string;
  homeGoals: number;
  awayGoals: number;
  homeStats: SideStats;
  awayStats: SideStats;
  events: MatchEvent[];
  playerStats?: Record<string, PlayerMatchStats>;
  minutesPlayed?: Record<string, number>;
}): MatchReport {
  const { state } = input;
  const userIsHome = state.userClubId === input.homeClubId;
  const userStats = userIsHome ? input.homeStats : input.awayStats;
  const oppStats = userIsHome ? input.awayStats : input.homeStats;
  const userGoals = userIsHome ? input.homeGoals : input.awayGoals;
  const oppGoals = userIsHome ? input.awayGoals : input.homeGoals;
  const poss = {
    home: Math.round(
      (input.homeStats.possession / Math.max(1, input.homeStats.possession + input.awayStats.possession)) * 100,
    ),
    away: 0,
  };
  poss.away = 100 - poss.home;
  const userPoss = userIsHome ? poss.home : poss.away;

  const userPlayers = state.players.filter((p) => p.clubId === state.userClubId);
  const ratings: PlayerRating[] = userPlayers
    .map((p) => {
      const stats = input.playerStats?.[p.id];
      const mins = input.minutesPlayed?.[p.id] ?? (stats || input.events.some((e) => e.playerId === p.id) ? 70 : 0);
      if (mins <= 0 && !stats) return null;
      let rating = 6.2 + Math.min(1.2, mins / 90);
      rating += (stats?.goals ?? 0) * 0.8;
      rating += (stats?.shots ?? 0) * 0.08;
      if (stats?.yellow) rating -= 0.4;
      if (stats?.red) rating -= 1.6;
      if (userGoals > oppGoals) rating += 0.25;
      if (userGoals < oppGoals) rating -= 0.2;
      rating = Math.round(Math.max(4, Math.min(10, rating)) * 10) / 10;
      return {
        playerId: p.id,
        name: p.name,
        position: p.position,
        rating,
        note: ratingNote(rating),
      };
    })
    .filter((r): r is PlayerRating => Boolean(r))
    .sort((a, b) => b.rating - a.rating);

  const motm = ratings[0];
  const tired = userPlayers.filter((p) => p.fitness < 58).slice(0, 3);
  const analysis: string[] = [];
  if (userGoals > oppGoals) analysis.push(`Win by ${userGoals - oppGoals}. Control the week — don't rotate everyone.`);
  else if (userGoals < oppGoals) analysis.push(`Defeat by ${oppGoals - userGoals}. Review the press and the final third.`);
  else analysis.push("Draw. One clearer chance either way would have settled it.");

  if (userPoss >= 58 && userGoals <= oppGoals) {
    analysis.push(`You had ${userPoss}% possession but did not convert it. Creation is the issue, not territory.`);
  } else if (userPoss <= 42 && userGoals >= oppGoals) {
    analysis.push(`Low possession (${userPoss}%) but the counter worked. Keep the rest-defence tight.`);
  }

  const shotEff = userStats.shots ? userGoals / userStats.shots : 0;
  if (userStats.shots >= 8 && shotEff < 0.12) {
    analysis.push(`Wasteful: ${userStats.shots} shots, only ${userGoals} goals. Work the box, not the volume.`);
  }
  if (userStats.shotsOnTarget <= 2 && userStats.shots >= 6) {
    analysis.push("Too many efforts off target. Quality of shot > number of shots.");
  }
  if (oppStats.shotsOnTarget >= 6) {
    analysis.push("Defence was stretched. Full-backs and the 6 need a quieter next outing.");
  }
  if (tired.length) {
    analysis.push(`Fatigue: ${tired.map((p) => p.name).join(", ")} should be rotated or recovered.`);
  }
  if (motm) analysis.push(`Man of the match: ${motm.name} (${motm.rating.toFixed(1)}).`);

  const home = state.clubs.find((c) => c.id === input.homeClubId)!;
  const away = state.clubs.find((c) => c.id === input.awayClubId)!;
  const summary =
    userGoals > oppGoals
      ? `Professional result. ${home.shortName} ${input.homeGoals}–${input.awayGoals} ${away.shortName}.`
      : userGoals < oppGoals
        ? `Below the standard required. ${home.shortName} ${input.homeGoals}–${input.awayGoals} ${away.shortName}.`
        : `Points shared. ${home.shortName} ${input.homeGoals}–${input.awayGoals} ${away.shortName}.`;

  return {
    fixtureId: input.fixtureId,
    matchday: input.matchday,
    homeClubId: input.homeClubId,
    awayClubId: input.awayClubId,
    homeGoals: input.homeGoals,
    awayGoals: input.awayGoals,
    homeStats: input.homeStats,
    awayStats: input.awayStats,
    playerRatings: ratings.slice(0, 14),
    motmId: motm?.playerId,
    summary,
    analysis,
    events: input.events,
  };
}

export function reportFromLive(
  state: GameState,
  match: {
    fixtureId: string;
    matchday: number;
    homeClubId: string;
    awayClubId: string;
    homeGoals: number;
    awayGoals: number;
    homeStats: SideStats;
    awayStats: SideStats;
    events: MatchEvent[];
    playerStats?: Record<string, PlayerMatchStats>;
    minutesPlayed?: Record<string, number>;
  },
): MatchReport {
  return buildMatchReport({
    state,
    fixtureId: match.fixtureId,
    matchday: match.matchday,
    homeClubId: match.homeClubId,
    awayClubId: match.awayClubId,
    homeGoals: match.homeGoals,
    awayGoals: match.awayGoals,
    homeStats: match.homeStats,
    awayStats: match.awayStats,
    events: match.events,
    playerStats: match.playerStats,
    minutesPlayed: match.minutesPlayed,
  });
}

export function attachReport(state: GameState, report: MatchReport): GameState {
  const matchReports = [report, ...(state.matchReports ?? []).filter((r) => r.fixtureId !== report.fixtureId)].sort(
    (a, b) => b.matchday - a.matchday,
  );
  return {
    ...state,
    lastMatchReport: report,
    matchReports,
  };
}

export function reportForUserFixture(state: GameState, fixture: Fixture, events: MatchEvent[] = []): MatchReport {
  const round = (state.roundResults ?? []).find((r) => r.fixtureId === fixture.id);
  const stats = round
    ? { home: round.homeStats, away: round.awayStats }
    : statsFromEvents(events, fixture.homeClubId, fixture.awayClubId);
  return buildMatchReport({
    state,
    fixtureId: fixture.id,
    matchday: fixture.matchday,
    homeClubId: fixture.homeClubId,
    awayClubId: fixture.awayClubId,
    homeGoals: fixture.homeGoals ?? 0,
    awayGoals: fixture.awayGoals ?? 0,
    homeStats: stats.home,
    awayStats: stats.away,
    events: events.length ? events : round?.keyEvents.map((text, i) => ({
      id: `${fixture.id}-k${i}`,
      fixtureId: fixture.id,
      minute: 0,
      kind: "info",
      text,
    })) ?? [],
  });
}

export function possFromStats(home: SideStats, away: SideStats): { home: number; away: number } {
  const total = home.possession + away.possession;
  if (!total) return { home: 50, away: 50 };
  const h = Math.round((home.possession / total) * 100);
  return { home: h, away: 100 - h };
}

export function emptySideStats(): SideStats {
  return {
    shots: 0,
    shotsOnTarget: 0,
    possession: 50,
    fouls: 0,
    corners: 0,
    yellows: 0,
    reds: 0,
  };
}

export function statsFromEvents(
  events: MatchEvent[],
  homeClubId: string,
  awayClubId: string,
): { home: SideStats; away: SideStats } {
  const home = emptySideStats();
  const away = emptySideStats();
  home.possession = 0;
  away.possession = 0;
  const bump = (clubId: string | undefined, key: keyof SideStats, n = 1) => {
    if (clubId === homeClubId) home[key] += n;
    else if (clubId === awayClubId) away[key] += n;
  };
  for (const ev of events) {
    if (ev.kind === "shot" || ev.kind === "miss") bump(ev.clubId, "shots");
    if (ev.kind === "goal") {
      bump(ev.clubId, "shots");
      bump(ev.clubId, "shotsOnTarget");
    }
    if (ev.kind === "save") {
      const attacker = ev.clubId === homeClubId ? awayClubId : homeClubId;
      bump(attacker, "shots");
      bump(attacker, "shotsOnTarget");
    }
    if (ev.kind === "foul") bump(ev.clubId, "fouls");
    if (ev.kind === "corner") bump(ev.clubId, "corners");
    if (ev.kind === "yellow") bump(ev.clubId, "yellows");
    if (ev.kind === "red") bump(ev.clubId, "reds");
  }
  home.possession = 16 + home.shots * 4 + home.corners * 3 + home.shotsOnTarget * 2;
  away.possession = 16 + away.shots * 4 + away.corners * 3 + away.shotsOnTarget * 2;
  if (!home.possession && !away.possession) {
    home.possession = 50;
    away.possession = 50;
  }
  return { home, away };
}

export function roundFromFixture(
  state: GameState,
  fixture: Fixture,
  extra?: { homeStats?: SideStats; awayStats?: SideStats; events?: MatchEvent[] },
): RoundResult {
  const home = state.clubs.find((c) => c.id === fixture.homeClubId);
  const away = state.clubs.find((c) => c.id === fixture.awayClubId);
  const events = extra?.events ?? [];
  const fromEvents = statsFromEvents(events, fixture.homeClubId, fixture.awayClubId);
  return {
    fixtureId: fixture.id,
    matchday: fixture.matchday,
    homeClubId: fixture.homeClubId,
    awayClubId: fixture.awayClubId,
    homeGoals: fixture.homeGoals ?? 0,
    awayGoals: fixture.awayGoals ?? 0,
    homeStats: extra?.homeStats ?? fromEvents.home,
    awayStats: extra?.awayStats ?? fromEvents.away,
    headline: `${home?.shortName ?? "H"} ${fixture.homeGoals ?? 0}–${fixture.awayGoals ?? 0} ${away?.shortName ?? "A"}`,
    keyEvents: events.filter((e) => e.kind === "goal" || e.kind === "red" || e.kind === "injury").map((e) => e.text),
  };
}

export function hydrateMatchHistory(state: GameState): GameState {
  const roundResults = [...(state.roundResults ?? [])];
  const known = new Set(roundResults.map((r) => r.fixtureId));
  for (const fx of state.fixtures.filter((f) => f.played)) {
    if (known.has(fx.id)) continue;
    const isUser = fx.homeClubId === state.userClubId || fx.awayClubId === state.userClubId;
    const events = isUser && !roundResults.length ? state.lastMatchEvents ?? [] : [];
    roundResults.push(roundFromFixture(state, fx, { events }));
  }

  let next: GameState = { ...state, roundResults: roundResults.sort((a, b) => b.matchday - a.matchday) };
  const userPlayed = [...next.fixtures]
    .filter((f) => f.played && (f.homeClubId === next.userClubId || f.awayClubId === next.userClubId))
    .sort((a, b) => b.matchday - a.matchday);
  const knownReports = new Set((next.matchReports ?? []).map((r) => r.fixtureId));
  for (const fx of userPlayed) {
    if (knownReports.has(fx.id)) continue;
    const events = fx.id === userPlayed[0]?.id ? next.lastMatchEvents ?? [] : [];
    next = attachReport(next, reportForUserFixture(next, fx, events));
    knownReports.add(fx.id);
  }
  return {
    ...next,
    lastMatchReport: next.matchReports?.[0] ?? next.lastMatchReport ?? null,
  };
}

export function pushRoundResult(state: GameState, round: RoundResult): RoundResult[] {
  return [round, ...(state.roundResults ?? []).filter((r) => r.fixtureId !== round.fixtureId)];
}
