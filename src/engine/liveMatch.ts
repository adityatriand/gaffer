import { clubDefaults, gateFill, prependNews, pushLedger, settleMerch } from "./clubOps";
import { competitionLabel } from "./competitions";
import { advanceAllCups } from "./cups";
import { applyMatchReputation } from "./clubGrowth";
import { MATCHDAY_MERCH_MULTIPLIER } from "./merch";
import { tickSponsorObjectives } from "./rewards";
import { staffOf, hiredOf, adviceIsDismissed } from "./staff";
import { fixtureScheduledDay } from "./fixtures";
import { attachReport, pushRoundResult, reportFromLive, roundFromFixture } from "./matchReport";
import { currentAbility, overall, sideStrength } from "./ratings";
import { Rng, clamp, hashString, pick, randInt } from "./rng";
import { clubXi, counterShapePlan, defaultTactics, formationModifier, preferredTaker, tacticsOf } from "./tactics";
import type { Club, Formation, GameState, MatchEvent, Player, SideStats, StaffAdvice, TeamTactics } from "./types";

export const MAX_SUBS = 5;

export type LiveMatchStatus = "live" | "dead" | "ht" | "ft";
export const DEAD_BALL_KINDS = new Set<MatchEvent["kind"]>([
  "goal",
  "corner",
  "foul",
  "injury",
  "red",
  "ht",
]);

export type PlayerMatchStats = {
  goals: number;
  shots: number;
  touches: number;
  yellow: boolean;
  red: boolean;
};

function emptyPlayerStats(): PlayerMatchStats {
  return { goals: 0, shots: 0, touches: 0, yellow: false, red: false };
}

export type LiveMatch = {
  fixtureId: string;
  matchday: number;
  homeClubId: string;
  awayClubId: string;
  userClubId: string;
  minute: number;
  status: LiveMatchStatus;
  homeGoals: number;
  awayGoals: number;
  homeStats: SideStats;
  awayStats: SideStats;
  events: MatchEvent[];
  homeXiIds: string[];
  awayXiIds: string[];
  homeFormation: Formation;
  awayFormation: Formation;
  homeTactics: TeamTactics;
  awayTactics: TeamTactics;
  kickoffHomeFormation: Formation;
  kickoffAwayFormation: Formation;
  kickoffHomeMentality: TeamTactics["mentality"];
  kickoffAwayMentality: TeamTactics["mentality"];
  userSubsUsed: number;
  maxSubs: number;
  /** Players already taken off — cannot return this match. */
  subbedOffIds: string[];
  redIds: string[];
  injuredIds: string[];
  yellowIds: string[];
  minutesPlayed: Record<string, number>;
  fitnessNow: Record<string, number>;
  playerStats: Record<string, PlayerMatchStats>;
  rngSeed: number;
  needsAttention: null | "injury" | "red";
  attentionPlayerId?: string;
  addedFirst: number;
  addedSecond: number;
  queuedOffId?: string;
  queuedOnId?: string;
  queuedFormation?: Formation;
  queuedTactics?: TeamTactics;
  queuedAiFormation?: Formation;
  queuedAiTactics?: TeamTactics;
  aiLastAdjustMinute?: number;
  flaggedTiredIds?: string[];
};

export function emptyStats(): SideStats {
  return {
    shots: 0,
    shotsOnTarget: 0,
    possession: 0,
    fouls: 0,
    corners: 0,
    yellows: 0,
    reds: 0,
  };
}

function addStats(a: SideStats, b: SideStats): SideStats {
  return {
    shots: a.shots + b.shots,
    shotsOnTarget: a.shotsOnTarget + b.shotsOnTarget,
    possession: a.possession + b.possession,
    fouls: a.fouls + b.fouls,
    corners: a.corners + b.corners,
    yellows: a.yellows + b.yellows,
    reds: a.reds + b.reds,
  };
}

function pickAttacker(rng: () => number, xi: Player[], preferredId?: string): Player {
  if (preferredId) {
    const named = xi.find((p) => p.id === preferredId && p.injuredDays <= 0);
    if (named && rng() < 0.55) return named;
  }
  const fw = xi.filter((p) => p.position === "FW");
  const mf = xi.filter((p) => p.position === "MF");
  const pool = fw.length ? fw : mf.length ? mf : xi;
  return pick(rng, pool);
}

function bumpPlayer(
  stats: Record<string, PlayerMatchStats>,
  id: string,
  patch: Partial<PlayerMatchStats>,
): Record<string, PlayerMatchStats> {
  const prev = stats[id] ?? emptyPlayerStats();
  const autoTouch = (patch.shots ?? 0) + (patch.goals ?? 0) + (patch.yellow || patch.red ? 1 : 0);
  return {
    ...stats,
    [id]: {
      ...prev,
      ...patch,
      goals: prev.goals + (patch.goals ?? 0),
      shots: prev.shots + (patch.shots ?? 0),
      touches: prev.touches + (patch.touches ?? 0) + autoTouch,
    },
  };
}

export function overlayLivePlayer(player: Player, match: LiveMatch): Player {
  return {
    ...player,
    fitness: match.fitnessNow[player.id] ?? player.fitness,
    injuredDays: match.injuredIds.includes(player.id) ? Math.max(player.injuredDays, 1) : player.injuredDays,
  };
}

export function liveXi(state: GameState, ids: string[], match: LiveMatch): Player[] {
  return ids
    .map((id) => state.players.find((p) => p.id === id))
    .filter((p): p is Player => Boolean(p))
    .map((p) => overlayLivePlayer(p, match));
}

export function possessionPct(match: LiveMatch): { home: number; away: number } {
  const total = match.homeStats.possession + match.awayStats.possession;
  if (!total) return { home: 50, away: 50 };
  const home = Math.round((match.homeStats.possession / total) * 100);
  return { home, away: 100 - home };
}

/** How much of the ball a side should see. Midfield, shape, instructions, extra men, score. */
export function possessionWeight(
  xi: Player[],
  club: Club,
  formation: Formation,
  isHome: boolean,
  goalsFor: number,
  goalsAgainst: number,
  tactics?: TeamTactics,
): number {
  const s = sideStrength(xi);
  const t = tacticsOf(tactics ?? club.tactics);
  const mod = formationModifier(formation, t);
  const fit = xi.filter((p) => p.injuredDays <= 0);
  const mf = fit.filter((p) => p.position === "MF").length;
  const n = Math.max(1, fit.length);

  let w = s.midfield * 1.15 + s.attack * 0.28 + s.defence * 0.18;
  w *= 0.82 + ((mod.attack + mod.defence) / 2) * 0.18;
  w *= 0.88 + mf * 0.03;
  w *= n / 11;

  if (t.mentality === "park-the-bus") w *= 0.78;
  else if (t.mentality === "defensive") w *= 0.88;
  else if (t.mentality === "attacking") w *= 1.08;
  else if (t.mentality === "all-out") w *= 1.14;

  if (t.pressing === "high") w *= 1.1;
  else if (t.pressing === "low") w *= 0.9;

  if (t.tempo === "slow") w *= 1.08;
  else if (t.tempo === "fast") w *= 0.93;

  if (isHome) w *= 1.07;

  const lead = goalsFor - goalsAgainst;
  if (lead >= 2) w *= 0.88;
  else if (lead <= -2) w *= 1.1;

  return Math.max(0.1, w);
}

function awardMinutePossession(
  rng: () => number,
  homeW: number,
  awayW: number,
  homeDelta: SideStats,
  awayDelta: SideStats,
): void {
  let p = homeW / Math.max(0.2, homeW + awayW);
  if (homeDelta.shots > awayDelta.shots) p += 0.1;
  else if (awayDelta.shots > homeDelta.shots) p -= 0.1;
  if (homeDelta.corners > awayDelta.corners) p += 0.04;
  else if (awayDelta.corners > homeDelta.corners) p -= 0.04;
  p = clamp(p + (rng() - 0.5) * 0.24, 0.14, 0.86);

  if (rng() < 0.7) {
    if (rng() < p) homeDelta.possession += 1;
    else awayDelta.possession += 1;
  } else {
    homeDelta.possession += p;
    awayDelta.possession += 1 - p;
  }
}

export function rollAddedTime(rng: () => number): { addedFirst: number; addedSecond: number } {
  return { addedFirst: randInt(rng, 1, 4), addedSecond: randInt(rng, 2, 6) };
}

export function firstHalfEnd(match: Pick<LiveMatch, "addedFirst">): number {
  return 45 + (match.addedFirst ?? 0);
}

export function fullTimeEnd(match: Pick<LiveMatch, "addedFirst" | "addedSecond">): number {
  return 90 + (match.addedFirst ?? 0) + (match.addedSecond ?? 0);
}

export function clockLabel(match: LiveMatch): string {
  if (match.status === "ht") return "HT";
  if (match.status === "ft") return "FT";
  const m = match.minute;
  const a1 = match.addedFirst ?? 0;
  if (m <= 45) return `${m}'`;
  if (m <= 45 + a1) return `45+${m - 45}'`;
  if (m <= 90 + a1) return `${m - a1}'`;
  return `90+${m - (90 + a1)}'`;
}

export function canMakeChanges(match: LiveMatch): boolean {
  return match.status === "dead" || match.status === "ht";
}

export function hasDeadBall(events: MatchEvent[]): boolean {
  return events.some((e) => DEAD_BALL_KINDS.has(e.kind));
}

function sprinkleTouches(
  rng: () => number,
  xi: Player[],
  stats: Record<string, PlayerMatchStats>,
): Record<string, PlayerMatchStats> {
  const fit = xi.filter((p) => p.injuredDays <= 0);
  if (!fit.length) return stats;
  const mids = fit.filter((p) => p.position === "MF");
  const pool = mids.length ? [...mids, ...fit] : fit;
  const n = rng() < 0.4 ? 2 : 1;
  let next = stats;
  for (let i = 0; i < n; i += 1) {
    next = bumpPlayer(next, pick(rng, pool).id, { touches: 1 });
  }
  return next;
}

export type MinuteResult = {
  events: MatchEvent[];
  homeGoals: number;
  awayGoals: number;
  homeDelta: SideStats;
  awayDelta: SideStats;
  yellowIds: string[];
  redIds: string[];
  injuredIds: string[];
  playerStats: Record<string, PlayerMatchStats>;
};

/** One minute of football. Shared by instant sim and live match. */
export function resolveMinute(input: {
  minute: number;
  fixtureId: string;
  homeClub: Club;
  awayClub: Club;
  homeXi: Player[];
  awayXi: Player[];
  homeFormation: Formation;
  awayFormation: Formation;
  homeTactics?: TeamTactics;
  awayTactics?: TeamTactics;
  rng: () => number;
  homeGoals: number;
  awayGoals: number;
  yellowIds: string[];
  playerStats: Record<string, PlayerMatchStats>;
}): MinuteResult {
  const {
    minute,
    fixtureId,
    homeClub,
    awayClub,
    homeXi,
    awayXi,
    homeFormation,
    awayFormation,
    rng,
  } = input;
  const homeT = tacticsOf(input.homeTactics ?? homeClub.tactics);
  const awayT = tacticsOf(input.awayTactics ?? awayClub.tactics);
  let { homeGoals, awayGoals } = input;
  const yellowIds = [...input.yellowIds];
  let playerStats = { ...input.playerStats };
  const events: MatchEvent[] = [];
  const homeDelta = emptyStats();
  const awayDelta = emptyStats();
  const newReds: string[] = [];
  const newInjuries: string[] = [];

  const onPitch = [...homeXi, ...awayXi].filter((p) => p.injuredDays <= 0);
  if (!onPitch.length) {
    return {
      events,
      homeGoals,
      awayGoals,
      homeDelta,
      awayDelta,
      yellowIds: [],
      redIds: [],
      injuredIds: [],
      playerStats,
    };
  }

  const homeMod = formationModifier(homeFormation, homeT);
  const awayMod = formationModifier(awayFormation, awayT);
  const homeS = sideStrength(homeXi);
  const awayS = sideStrength(awayXi);
  const homeAttack = homeS.attack * homeMod.attack;
  const awayAttack = awayS.attack * awayMod.attack;
  const homeDef = homeS.defence * homeMod.defence;
  const awayDef = awayS.defence * awayMod.defence;

  const homeW = possessionWeight(homeXi, homeClub, homeFormation, true, homeGoals, awayGoals, homeT);
  const awayW = possessionWeight(awayXi, awayClub, awayFormation, false, awayGoals, homeGoals, awayT);
  const homeShare = homeW / Math.max(0.2, homeW + awayW);

  /** Soft ratio + ball share so underdogs still create; favorites cannot farm every minute. */
  const shotChance = (attack: number, defence: number, isHome: boolean, ballShare: number) => {
    const ratio = attack / Math.max(defence, 4);
    const pressure = ratio / (1 + ratio * 0.55);
    const ball = 0.5 + ballShare * 0.95;
    const venue = isHome ? 1.01 : 1;
    const parity = ratio < 0.85 ? 1.05 : 1;
    return clamp(0.073 * pressure * ball * venue * parity, 0.022, 0.13);
  };

  const tryChance = (
    attackClub: Club,
    defClub: Club,
    xi: Player[],
    gk: Player | undefined,
    chance: number,
    isHome: boolean,
  ) => {
    const side = isHome ? "h" : "a";
    const evId = (tag: string) => `${fixtureId}-m${minute}-${side}-${tag}`;
    if (rng() > chance) return;
    const usable = xi.filter((p) => p.injuredDays <= 0);
    if (!usable.length) return;
    const isPen = rng() < 0.035;
    const shooter = isPen
      ? preferredTaker(usable, attackClub.tactics?.penaltyId, usable)
      : pickAttacker(rng, usable);
    const shotQual = currentAbility(shooter) / 20 + rng() * 0.32;
    // Chance an on-target shot beats the keeper: ~30% at parity, shifted by the shooter/keeper gap.
    const goalChance = clamp(
      0.3 + (currentAbility(shooter) - (gk ? currentAbility(gk) : 8)) * 0.035 - (defClub.reputation - 55) / 1000,
      0.08,
      0.55,
    );
    const delta = isHome ? homeDelta : awayDelta;
    delta.shots += 1;
    playerStats = bumpPlayer(playerStats, shooter.id, { shots: 1 });

    const onTarget = shotQual + rng() * 0.18 > 0.46;
    if (!onTarget) {
      events.push({
        id: evId("ms"),
        fixtureId,
        minute,
        kind: "miss",
        clubId: attackClub.id,
        playerId: shooter.id,
        text: `${minute}' ${shooter.name} off target (${attackClub.shortName})`,
      });
      if (rng() < 0.25) {
        delta.corners += 1;
        const taker = preferredTaker(usable, attackClub.tactics?.cornerId, usable);
        playerStats = bumpPlayer(playerStats, taker.id, { touches: 1 });
        events.push({
          id: evId("cn"),
          fixtureId,
          minute,
          kind: "corner",
          clubId: attackClub.id,
          playerId: taker.id,
          text: `${minute}' Corner — ${taker.name} (${attackClub.shortName})`,
        });
      }
      return;
    }

    delta.shotsOnTarget += 1;
    events.push({
      id: evId("sh"),
      fixtureId,
      minute,
      kind: "shot",
      clubId: attackClub.id,
      playerId: shooter.id,
      text: `${minute}' ${shooter.name} shoots for ${attackClub.shortName}`,
    });
    if (rng() < goalChance) {
      if (isHome) homeGoals += 1;
      else awayGoals += 1;
      playerStats = bumpPlayer(playerStats, shooter.id, { goals: 1 });
      events.push({
        id: evId("g"),
        fixtureId,
        minute,
        kind: "goal",
        clubId: attackClub.id,
        playerId: shooter.id,
        text: `${minute}' GOAL! ${isPen ? "Penalty — " : ""}${shooter.name} (${attackClub.shortName}) ${isHome ? homeGoals : awayGoals}-${isHome ? awayGoals : homeGoals}`,
      });
    } else if (gk) {
      events.push({
        id: evId("sv"),
        fixtureId,
        minute,
        kind: "save",
        clubId: defClub.id,
        playerId: gk.id,
        text: `${minute}' ${gk.name} saves for ${defClub.shortName}`,
      });
    }
  };

  tryChance(
    homeClub,
    awayClub,
    homeXi,
    awayXi.find((p) => p.position === "GK"),
    shotChance(homeAttack, awayDef, true, homeShare),
    true,
  );
  tryChance(
    awayClub,
    homeClub,
    awayXi,
    homeXi.find((p) => p.position === "GK"),
    shotChance(awayAttack, homeDef, false, 1 - homeShare),
    false,
  );

  if (rng() < 0.04) {
    const victim = pick(rng, onPitch);
    const isHome = victim.clubId === homeClub.id;
    if (isHome) homeDelta.fouls += 1;
    else awayDelta.fouls += 1;
    const attackClubForFk = isHome ? homeClub : awayClub;
    const xiForFk = isHome ? homeXi : awayXi;
    const fkTaker = preferredTaker(
      xiForFk.filter((p) => p.injuredDays <= 0),
      attackClubForFk.tactics?.freeKickId,
      xiForFk,
    );
    playerStats = bumpPlayer(playerStats, victim.id, { touches: 1 });
    playerStats = bumpPlayer(playerStats, fkTaker.id, { touches: 1 });
    events.push({
      id: `${fixtureId}-m${minute}-fl-${victim.id}`,
      fixtureId,
      minute,
      kind: "foul",
      clubId: victim.clubId,
      playerId: victim.id,
      text: `${minute}' Foul involving ${victim.name} — free kick ${fkTaker.name}`,
    });
  }

  if (rng() < 0.01) {
    const victim = pick(rng, onPitch);
    const alreadyYellow = yellowIds.includes(victim.id);
    const isHome = victim.clubId === homeClub.id;
    if (alreadyYellow || rng() < 0.08) {
      newReds.push(victim.id);
      if (isHome) homeDelta.reds += 1;
      else awayDelta.reds += 1;
      playerStats = bumpPlayer(playerStats, victim.id, { red: true, yellow: true });
      events.push({
        id: `${fixtureId}-m${minute}-r-${victim.id}`,
        fixtureId,
        minute,
        kind: "red",
        clubId: victim.clubId,
        playerId: victim.id,
        text: `${minute}' RED — ${victim.name} is off`,
      });
    } else {
      yellowIds.push(victim.id);
      if (isHome) homeDelta.yellows += 1;
      else awayDelta.yellows += 1;
      playerStats = bumpPlayer(playerStats, victim.id, { yellow: true });
      events.push({
        id: `${fixtureId}-m${minute}-y-${victim.id}`,
        fixtureId,
        minute,
        kind: "yellow",
        clubId: victim.clubId,
        playerId: victim.id,
        text: `${minute}' Yellow card — ${victim.name}`,
      });
    }
  }

  if (rng() < 0.003) {
    const victim = pick(rng, onPitch);
    newInjuries.push(victim.id);
    events.push({
      id: `${fixtureId}-m${minute}-inj-${victim.id}`,
      fixtureId,
      minute,
      kind: "injury",
      clubId: victim.clubId,
      playerId: victim.id,
      text: `${minute}' Injury — ${victim.name} is down`,
    });
  }

  awardMinutePossession(
    rng,
    possessionWeight(homeXi, homeClub, homeFormation, true, homeGoals, awayGoals, homeT),
    possessionWeight(awayXi, awayClub, awayFormation, false, awayGoals, homeGoals, awayT),
    homeDelta,
    awayDelta,
  );

  const possSide = homeDelta.possession >= awayDelta.possession ? homeXi : awayXi;
  playerStats = sprinkleTouches(rng, possSide, playerStats);

  return {
    events,
    homeGoals,
    awayGoals,
    homeDelta,
    awayDelta,
    yellowIds: yellowIds.filter((id) => !newReds.includes(id)),
    redIds: newReds,
    injuredIds: newInjuries,
    playerStats,
  };
}

export function startLiveMatch(state: GameState, fixtureId: string): LiveMatch {
  const fixture = state.fixtures.find((f) => f.id === fixtureId);
  if (!fixture) throw new Error("Fixture not found");
  if (fixture.played) throw new Error("Fixture already played");

  const homeClub = state.clubs.find((c) => c.id === fixture.homeClubId)!;
  const awayClub = state.clubs.find((c) => c.id === fixture.awayClubId)!;
  const homeXi = clubXi(state.players, homeClub.id, homeClub.formation);
  const awayXi = clubXi(state.players, awayClub.id, awayClub.formation);
  const fitnessNow: Record<string, number> = {};
  const minutesPlayed: Record<string, number> = {};
  for (const p of [...homeXi, ...awayXi]) {
    fitnessNow[p.id] = p.fitness;
    minutesPlayed[p.id] = 0;
  }

  const rng = new Rng(hashString(`${state.saveId}:${fixture.id}`));
  const added = rollAddedTime(rng.fn());

  return {
    fixtureId: fixture.id,
    matchday: fixture.matchday,
    homeClubId: homeClub.id,
    awayClubId: awayClub.id,
    userClubId: state.userClubId,
    minute: 0,
    status: "live",
    homeGoals: 0,
    awayGoals: 0,
    homeStats: emptyStats(),
    awayStats: emptyStats(),
    events: [
      {
        id: `${fixture.id}-ko`,
        fixtureId: fixture.id,
        minute: 0,
        kind: "kickoff",
        text: `Kick-off: ${homeClub.shortName} vs ${awayClub.shortName}`,
      },
    ],
    homeXiIds: homeXi.map((p) => p.id),
    awayXiIds: awayXi.map((p) => p.id),
    homeFormation: homeClub.formation,
    awayFormation: awayClub.formation,
    homeTactics: tacticsOf(homeClub.tactics),
    awayTactics: tacticsOf(awayClub.tactics),
    kickoffHomeFormation: homeClub.formation,
    kickoffAwayFormation: awayClub.formation,
    kickoffHomeMentality: tacticsOf(homeClub.tactics).mentality,
    kickoffAwayMentality: tacticsOf(awayClub.tactics).mentality,
    userSubsUsed: 0,
    maxSubs: MAX_SUBS,
    subbedOffIds: [],
    redIds: [],
    injuredIds: [],
    yellowIds: [],
    minutesPlayed,
    fitnessNow,
    playerStats: {},
    rngSeed: rng.seed,
    needsAttention: null,
    addedFirst: added.addedFirst,
    addedSecond: added.addedSecond,
    flaggedTiredIds: [],
  };
}

function drainFitness(match: LiveMatch, ids: string[]): Record<string, number> {
  const next = { ...match.fitnessNow };
  for (const id of ids) {
    const cur = next[id] ?? 80;
    next[id] = clamp(cur - 0.18, 20, 100);
  }
  return next;
}

function addMinutes(match: LiveMatch, ids: string[]): Record<string, number> {
  const next = { ...match.minutesPlayed };
  for (const id of ids) next[id] = (next[id] ?? 0) + 1;
  return next;
}

function aiBench(state: GameState, match: LiveMatch, clubId: string, xiIds: string[]): Player[] {
  const on = new Set(xiIds);
  const used = new Set(match.subbedOffIds ?? []);
  return state.players
    .filter(
      (p) =>
        p.clubId === clubId &&
        !on.has(p.id) &&
        !used.has(p.id) &&
        !match.redIds.includes(p.id) &&
        !match.injuredIds.includes(p.id) &&
        p.injuredDays <= 0,
    )
    .sort((a, b) => overall(b) - overall(a));
}

function applyAiInjurySub(state: GameState, match: LiveMatch, injuredId: string): LiveMatch {
  const clubId = clubIdOf(state, injuredId);
  if (!clubId || clubId === match.userClubId) return match;
  const isHome = clubId === match.homeClubId;
  const xiIds = isHome ? match.homeXiIds : match.awayXiIds;
  if (!xiIds.includes(injuredId)) return match;
  const off = state.players.find((p) => p.id === injuredId);
  const bench = aiBench(state, match, clubId, xiIds);
  const replacement =
    bench.find((p) => p.position === off?.position) ?? bench[0];
  if (!replacement) {
    const nextXi = xiIds.filter((id) => id !== injuredId);
    return {
      ...match,
      homeXiIds: isHome ? nextXi : match.homeXiIds,
      awayXiIds: isHome ? match.awayXiIds : nextXi,
    };
  }
  const nextXi = xiIds.map((id) => (id === injuredId ? replacement.id : id));
  const club = state.clubs.find((c) => c.id === clubId)!;
  return {
    ...match,
    homeXiIds: isHome ? nextXi : match.homeXiIds,
    awayXiIds: isHome ? match.awayXiIds : nextXi,
    subbedOffIds: [...(match.subbedOffIds ?? []), injuredId],
    fitnessNow: { ...match.fitnessNow, [replacement.id]: replacement.fitness },
    minutesPlayed: { ...match.minutesPlayed, [replacement.id]: match.minutesPlayed[replacement.id] ?? 0 },
    events: [
      ...match.events,
      {
        id: `${match.fixtureId}-m${match.minute}-aisub`,
        fixtureId: match.fixtureId,
        minute: match.minute,
        kind: "sub",
        clubId,
        playerId: replacement.id,
        text: `${match.minute}' ${club.shortName} sub: ${off?.name ?? "?"} → ${replacement.name}`,
      },
    ],
  };
}

function clubIdOf(state: GameState, playerId: string): string | undefined {
  return state.players.find((p) => p.id === playerId)?.clubId;
}

function commitSub(
  state: GameState,
  match: LiveMatch,
  offId: string,
  onId: string,
): LiveMatch {
  if (match.status === "ft") throw new Error("Match is over");
  if (match.userSubsUsed >= match.maxSubs) throw new Error(`No substitutions left (${match.maxSubs})`);
  if (offId === onId) throw new Error("Pick two different players");
  if (match.redIds.includes(onId) || match.injuredIds.includes(onId)) {
    throw new Error("That player cannot come on");
  }
  if ((match.subbedOffIds ?? []).includes(onId)) {
    throw new Error("That player has already been substituted off");
  }

  const userIsHome = match.userClubId === match.homeClubId;
  const xiIds = userIsHome ? match.homeXiIds : match.awayXiIds;
  if (!xiIds.includes(offId)) throw new Error("Player to replace is not on the pitch");
  if (xiIds.includes(onId)) throw new Error("That player is already on the pitch");
  if (match.redIds.includes(offId)) throw new Error("You cannot replace a sent-off player");

  const on = state.players.find((p) => p.id === onId);
  const off = state.players.find((p) => p.id === offId);
  if (!on || on.clubId !== match.userClubId) throw new Error("Substitute must be from your squad");
  if (!off || off.clubId !== match.userClubId) throw new Error("Player to replace must be yours");
  if (on.injuredDays > 0) throw new Error("That player is injured");

  const nextXi = xiIds.map((id) => (id === offId ? onId : id));
  const club = state.clubs.find((c) => c.id === match.userClubId)!;
  return {
    ...match,
    homeXiIds: userIsHome ? nextXi : match.homeXiIds,
    awayXiIds: userIsHome ? match.awayXiIds : nextXi,
    userSubsUsed: match.userSubsUsed + 1,
    subbedOffIds: [...(match.subbedOffIds ?? []), offId],
    queuedOffId: undefined,
    queuedOnId: undefined,
    needsAttention: match.attentionPlayerId === offId ? null : match.needsAttention,
    attentionPlayerId: match.attentionPlayerId === offId ? undefined : match.attentionPlayerId,
    fitnessNow: { ...match.fitnessNow, [onId]: match.fitnessNow[onId] ?? on.fitness },
    minutesPlayed: { ...match.minutesPlayed, [onId]: match.minutesPlayed[onId] ?? 0 },
    events: [
      ...match.events,
      {
        id: `${match.fixtureId}-m${match.minute}-sub-${onId}`,
        fixtureId: match.fixtureId,
        minute: match.minute,
        kind: "sub",
        clubId: match.userClubId,
        playerId: onId,
        text: `${clockLabel({ ...match, status: "live" })} Sub: ${off.name} → ${on.name} (${club.shortName})`,
      },
    ],
  };
}

function sideTactics(match: LiveMatch, home: boolean): TeamTactics {
  const stored = home ? match.homeTactics : match.awayTactics;
  return tacticsOf(stored ?? defaultTactics());
}

function commitFormation(state: GameState, match: LiveMatch, formation: Formation, tactics?: TeamTactics): LiveMatch {
  if (match.status === "ft") throw new Error("Match is over");
  const userIsHome = match.userClubId === match.homeClubId;
  const club = state.clubs.find((c) => c.id === match.userClubId)!;
  const nextT = tacticsOf({ ...sideTactics(match, userIsHome), ...tactics });
  const label = tactics ? `${formation}, ${nextT.mentality}` : formation;
  return {
    ...match,
    homeFormation: userIsHome ? formation : match.homeFormation,
    awayFormation: userIsHome ? match.awayFormation : formation,
    homeTactics: userIsHome ? nextT : sideTactics(match, true),
    awayTactics: userIsHome ? sideTactics(match, false) : nextT,
    queuedFormation: undefined,
    queuedTactics: undefined,
    events: [
      ...match.events,
      {
        id: `${match.fixtureId}-m${match.minute}-form-${formation}-${nextT.mentality}`,
        fixtureId: match.fixtureId,
        minute: match.minute,
        kind: "formation",
        clubId: match.userClubId,
        text: `${clockLabel({ ...match, status: "live" })} ${club.shortName} switch to ${label}`,
      },
    ],
  };
}

function commitAiShape(state: GameState, match: LiveMatch): LiveMatch {
  const formation = match.queuedAiFormation;
  const tactics = match.queuedAiTactics;
  if (!formation && !tactics) return match;
  const aiHome = match.homeClubId !== match.userClubId;
  const club = state.clubs.find((c) => c.id === (aiHome ? match.homeClubId : match.awayClubId));
  if (!club) {
    return { ...match, queuedAiFormation: undefined, queuedAiTactics: undefined };
  }
  const curForm = aiHome ? match.homeFormation : match.awayFormation;
  const curT = sideTactics(match, aiHome);
  const nextForm = formation ?? curForm;
  const nextT = tacticsOf({ ...curT, ...tactics });
  if (nextForm === curForm && nextT.mentality === curT.mentality && nextT.pressing === curT.pressing) {
    return { ...match, queuedAiFormation: undefined, queuedAiTactics: undefined };
  }
  return {
    ...match,
    homeFormation: aiHome ? nextForm : match.homeFormation,
    awayFormation: aiHome ? match.awayFormation : nextForm,
    homeTactics: aiHome ? nextT : sideTactics(match, true),
    awayTactics: aiHome ? sideTactics(match, false) : nextT,
    queuedAiFormation: undefined,
    queuedAiTactics: undefined,
    aiLastAdjustMinute: match.minute,
    events: [
      ...match.events,
      {
        id: `${match.fixtureId}-m${match.minute}-ai-form-${nextForm}-${nextT.mentality}`,
        fixtureId: match.fixtureId,
        minute: match.minute,
        kind: "formation",
        clubId: club.id,
        text: `${clockLabel({ ...match, status: "live" })} ${club.shortName} switch to ${nextForm}, ${nextT.mentality}`,
      },
    ],
  };
}

export function considerOpponentReact(state: GameState, match: LiveMatch, force: boolean): LiveMatch {
  if (match.status === "ft") return match;
  const last = match.aiLastAdjustMinute ?? -99;
  if (!force && match.minute - last < 12) return match;
  const aiHome = match.homeClubId !== match.userClubId;
  const aiClubId = aiHome ? match.homeClubId : match.awayClubId;
  const userHome = !aiHome;
  const squad = state.players.filter(
    (p) =>
      p.clubId === aiClubId &&
      p.injuredDays <= 0 &&
      !match.redIds.includes(p.id) &&
      !match.injuredIds.includes(p.id),
  );
  const plan = counterShapePlan({
    squad,
    isHome: aiHome,
    minute: match.minute,
    goalsFor: aiHome ? match.homeGoals : match.awayGoals,
    goalsAgainst: aiHome ? match.awayGoals : match.homeGoals,
    oppFormation: userHome ? match.homeFormation : match.awayFormation,
    oppMentality: sideTactics(match, userHome).mentality,
  });
  const curForm = aiHome ? match.homeFormation : match.awayFormation;
  const curT = sideTactics(match, aiHome);
  if (curForm === plan.formation && curT.mentality === plan.mentality && curT.pressing === plan.pressing) {
    return match;
  }
  const queued: LiveMatch = {
    ...match,
    queuedAiFormation: plan.formation,
    queuedAiTactics: {
      ...curT,
      mentality: plan.mentality,
      pressing: plan.pressing,
      width: plan.width,
      tempo: plan.tempo,
    },
  };
  if (canMakeChanges(match) || match.status === "ht") return commitAiShape(state, queued);
  return queued;
}

function flushQueue(state: GameState, match: LiveMatch): LiveMatch {
  let next = match;
  if (next.queuedOffId && next.queuedOnId) {
    try {
      next = commitSub(state, next, next.queuedOffId, next.queuedOnId);
    } catch {
      next = { ...next, queuedOffId: undefined, queuedOnId: undefined };
    }
  }
  if (next.queuedFormation || next.queuedTactics) {
    next = commitFormation(
      state,
      next,
      next.queuedFormation ?? (next.userClubId === next.homeClubId ? next.homeFormation : next.awayFormation),
      next.queuedTactics,
    );
  }
  if (next.queuedAiFormation || next.queuedAiTactics) {
    next = commitAiShape(state, next);
  }
  return next;
}

export function tickLiveMinute(state: GameState, match: LiveMatch): LiveMatch {
  if (match.status === "ft" || match.status === "ht" || match.status === "dead") return match;
  if (match.minute >= fullTimeEnd(match)) {
    return closeFullTime(state, match);
  }

  const rng = new Rng(match.rngSeed);
  const homeClub = state.clubs.find((c) => c.id === match.homeClubId)!;
  const awayClub = state.clubs.find((c) => c.id === match.awayClubId)!;
  const minute = match.minute + 1;
  const homeXi = liveXi(state, match.homeXiIds, match);
  const awayXi = liveXi(state, match.awayXiIds, match);
  const pitchIds = [...match.homeXiIds, ...match.awayXiIds];
  const htAt = firstHalfEnd(match);
  const secondAddedAt = 90 + (match.addedFirst ?? 0);
  const ftAt = fullTimeEnd(match);

  const resolved = resolveMinute({
    minute,
    fixtureId: match.fixtureId,
    homeClub,
    awayClub,
    homeXi,
    awayXi,
    homeFormation: match.homeFormation,
    awayFormation: match.awayFormation,
    homeTactics: sideTactics(match, true),
    awayTactics: sideTactics(match, false),
    rng: rng.fn(),
    homeGoals: match.homeGoals,
    awayGoals: match.awayGoals,
    yellowIds: match.yellowIds,
    playerStats: match.playerStats,
  });

  const boardEvents: MatchEvent[] = [...resolved.events];
  if (minute === 45) {
    boardEvents.push({
      id: `${match.fixtureId}-add1`,
      fixtureId: match.fixtureId,
      minute: 45,
      kind: "info",
      text: `Minimum ${match.addedFirst} added minute${match.addedFirst === 1 ? "" : "s"}`,
    });
  }
  if (minute === secondAddedAt) {
    boardEvents.push({
      id: `${match.fixtureId}-add2`,
      fixtureId: match.fixtureId,
      minute,
      kind: "info",
      text: `Minimum ${match.addedSecond} added minute${match.addedSecond === 1 ? "" : "s"}`,
    });
  }

  let next: LiveMatch = {
    ...match,
    minute,
    status: "live",
    homeGoals: resolved.homeGoals,
    awayGoals: resolved.awayGoals,
    homeStats: addStats(match.homeStats, resolved.homeDelta),
    awayStats: addStats(match.awayStats, resolved.awayDelta),
    events: [...match.events, ...boardEvents],
    yellowIds: [...new Set([...resolved.yellowIds])],
    redIds: [...match.redIds, ...resolved.redIds],
    injuredIds: [...match.injuredIds, ...resolved.injuredIds],
    minutesPlayed: addMinutes(match, pitchIds),
    fitnessNow: drainFitness(match, pitchIds),
    playerStats: resolved.playerStats,
    rngSeed: rng.seed,
    needsAttention: null,
    attentionPlayerId: undefined,
  };

  const userIds = match.userClubId === match.homeClubId ? next.homeXiIds : next.awayXiIds;
  const flagged = new Set(match.flaggedTiredIds ?? []);
  const newlyTired: string[] = [];
  for (const id of userIds) {
    if (flagged.has(id) || next.redIds.includes(id) || next.injuredIds.includes(id)) continue;
    if ((next.fitnessNow[id] ?? 100) < 68) {
      flagged.add(id);
      newlyTired.push(id);
    }
  }
  if (newlyTired.length) {
    const names = newlyTired.map((id) => state.players.find((p) => p.id === id)?.name ?? "A player");
    next = {
      ...next,
      flaggedTiredIds: [...flagged],
      events: [
        ...next.events,
        {
          id: `${match.fixtureId}-m${minute}-tired`,
          fixtureId: match.fixtureId,
          minute,
          kind: "info",
          text: `Analyst: ${names.join(", ")} ${newlyTired.length === 1 ? "is" : "are"} tiring. Consider a change.`,
        },
      ],
    };
  }

  for (const redId of resolved.redIds) {
    const isHome = match.homeXiIds.includes(redId);
    next = {
      ...next,
      homeXiIds: isHome ? next.homeXiIds.filter((id) => id !== redId) : next.homeXiIds,
      awayXiIds: !isHome && match.awayXiIds.includes(redId)
        ? next.awayXiIds.filter((id) => id !== redId)
        : next.awayXiIds,
    };
    if (clubIdOf(state, redId) === match.userClubId) {
      next = { ...next, status: "dead", needsAttention: "red", attentionPlayerId: redId };
    }
  }

  for (const injId of resolved.injuredIds) {
    if (clubIdOf(state, injId) === match.userClubId) {
      next = { ...next, status: "dead", needsAttention: "injury", attentionPlayerId: injId };
    } else {
      next = applyAiInjurySub(state, { ...next, minute }, injId);
    }
  }

  const scored = resolved.events.some((e) => e.kind === "goal");
  if (scored || minute === 60 || minute === 75 || minute === htAt) {
    next = considerOpponentReact(state, next, scored || minute === htAt);
  }

  if (hasDeadBall(boardEvents) || next.status === "dead") {
    next = flushQueue(state, next);
  }

  if (minute === htAt && next.status !== "ft") {
    next = flushQueue(state, {
      ...next,
      status: "ht",
      events: [
        ...next.events,
        {
          id: `${match.fixtureId}-ht`,
          fixtureId: match.fixtureId,
          minute,
          kind: "ht",
          text: `Half time ${homeClub.shortName} ${next.homeGoals}–${next.awayGoals} ${awayClub.shortName}`,
        },
      ],
    });
  }

  if (minute >= ftAt) {
    next = closeFullTime(state, next);
  }

  return next;
}

function closeFullTime(state: GameState, match: LiveMatch): LiveMatch {
  if (match.status === "ft") return match;
  const homeClub = state.clubs.find((c) => c.id === match.homeClubId)!;
  const awayClub = state.clubs.find((c) => c.id === match.awayClubId)!;
  const minute = Math.max(match.minute, fullTimeEnd(match));
  return {
    ...match,
    minute,
    status: "ft",
    needsAttention: null,
    events: [
      ...match.events,
      {
        id: `${match.fixtureId}-ft`,
        fixtureId: match.fixtureId,
        minute,
        kind: "whistle",
        text: `Full time ${homeClub.shortName} ${match.homeGoals}–${match.awayGoals} ${awayClub.shortName}`,
      },
    ],
  };
}

export function tickLiveMinutes(state: GameState, match: LiveMatch, count: number): LiveMatch {
  let next = match;
  for (let i = 0; i < count; i += 1) {
    if (next.status === "ft" || next.status === "ht" || next.status === "dead") break;
    next = tickLiveMinute(state, next);
    if (next.needsAttention || next.status === "ht" || next.status === "ft" || next.status === "dead") break;
  }
  return next;
}

export function resumeLiveMatch(match: LiveMatch): LiveMatch {
  if (match.status === "ft") return match;
  if (match.status === "ht") {
    return {
      ...match,
      status: "live",
      needsAttention: null,
      events: [
        ...match.events,
        {
          id: `${match.fixtureId}-sh`,
          fixtureId: match.fixtureId,
          minute: match.minute,
          kind: "info",
          text: "Second half underway",
        },
      ],
    };
  }
  return { ...match, status: "live", needsAttention: null };
}

export function queueLiveSub(match: LiveMatch, offId: string, onId: string): LiveMatch {
  if (match.status === "ft") throw new Error("Match is over");
  if (offId === onId) throw new Error("Pick two different players");
  if ((match.subbedOffIds ?? []).includes(onId)) {
    throw new Error("That player has already been substituted off");
  }
  if ((match.subbedOffIds ?? []).includes(offId)) {
    throw new Error("That player is already off the pitch");
  }
  return { ...match, queuedOffId: offId, queuedOnId: onId };
}

export function queueLiveFormation(match: LiveMatch, formation: Formation): LiveMatch {
  if (match.status === "ft") throw new Error("Match is over");
  return { ...match, queuedFormation: formation };
}

export function liveSubstitute(
  state: GameState,
  match: LiveMatch,
  offId: string,
  onId: string,
): LiveMatch {
  if (match.status === "live") {
    return queueLiveSub(match, offId, onId);
  }
  if (!canMakeChanges(match)) throw new Error("Wait for a dead ball to substitute");
  return commitSub(state, match, offId, onId);
}

export function liveChangeFormation(
  state: GameState,
  match: LiveMatch,
  formation: Formation,
): LiveMatch {
  return liveChangeShape(state, match, formation);
}

export function liveChangeShape(
  state: GameState,
  match: LiveMatch,
  formation?: Formation,
  tactics?: Partial<TeamTactics>,
): LiveMatch {
  if (match.status === "ft") throw new Error("Match is over");
  const userHome = match.userClubId === match.homeClubId;
  const nextForm = formation ?? (userHome ? match.homeFormation : match.awayFormation);
  const nextT = tactics ? tacticsOf({ ...sideTactics(match, userHome), ...tactics }) : undefined;
  if (match.status === "live") {
    return { ...match, queuedFormation: nextForm, queuedTactics: nextT };
  }
  if (!canMakeChanges(match)) throw new Error("Wait for a dead ball to change shape");
  return commitFormation(state, match, nextForm, nextT);
}

export function userBench(state: GameState, match: LiveMatch): Player[] {
  const xi = new Set(
    match.userClubId === match.homeClubId ? match.homeXiIds : match.awayXiIds,
  );
  const used = new Set(match.subbedOffIds ?? []);
  return state.players
    .filter(
      (p) =>
        p.clubId === match.userClubId &&
        !xi.has(p.id) &&
        !used.has(p.id) &&
        !match.redIds.includes(p.id) &&
        !match.injuredIds.includes(p.id) &&
        p.injuredDays <= 0,
    )
    .sort((a, b) => overall(b) - overall(a));
}

export function userPitch(state: GameState, match: LiveMatch): Player[] {
  const ids = match.userClubId === match.homeClubId ? match.homeXiIds : match.awayXiIds;
  return liveXi(state, ids, match);
}

function involvement(stats?: PlayerMatchStats): number {
  if (!stats) return 0;
  return stats.goals * 5 + stats.shots * 2 + stats.touches;
}

function pickLiveOn(bench: Player[], want: Player["position"]): Player | undefined {
  return (
    bench.filter((p) => p.position === want).sort((a, b) => overall(b) - overall(a) || b.fitness - a.fitness)[0] ??
    [...bench].sort((a, b) => overall(b) - overall(a) || b.fitness - a.fitness)[0]
  );
}

function liveShapeAdvice(
  state: GameState,
  match: LiveMatch,
  pack: (action: StaffAdvice["action"], summary: string, detail: string, extra?: Partial<StaffAdvice>) => StaffAdvice,
  liveQueue: boolean,
  userGoals: number,
  oppGoals: number,
): StaffAdvice | null {
  if (match.minute < 12) return null;
  const userHome = match.userClubId === match.homeClubId;
  const ourForm = userHome ? match.homeFormation : match.awayFormation;
  const ourT = sideTactics(match, userHome);
  const oppForm = userHome ? match.awayFormation : match.homeFormation;
  const oppT = sideTactics(match, !userHome);
  const kickForm = userHome ? match.kickoffAwayFormation : match.kickoffHomeFormation;
  const kickMent = userHome ? match.kickoffAwayMentality : match.kickoffHomeMentality;
  const oppChanged = Boolean(
    (kickForm && oppForm !== kickForm) || (kickMent && oppT.mentality !== kickMent),
  );
  const squad = state.players.filter((p) => p.clubId === match.userClubId);
  const plan = counterShapePlan({
    squad,
    isHome: userHome,
    minute: match.minute,
    goalsFor: userGoals,
    goalsAgainst: oppGoals,
    oppFormation: oppForm,
    oppMentality: oppT.mentality,
  });
  if (ourForm === plan.formation && ourT.mentality === plan.mentality && ourT.pressing === plan.pressing) {
    return null;
  }
  const scoreTilt = plan.why === "chase" || plan.why === "protect";
  if (!oppChanged && !scoreTilt) return null;
  const oppClub = state.clubs.find((c) => c.id === (userHome ? match.awayClubId : match.homeClubId));
  const summaryKey =
    plan.why === "chase"
      ? "advice.match.chase"
      : plan.why === "protect"
        ? "advice.match.protect"
        : plan.why === "vs-attack"
          ? "advice.match.vsAttack"
          : "advice.match.vsBlock";
  const queue = liveQueue
    ? "Queue the shape — it applies at the next dead ball."
    : "Ball is dead — you can change now.";
  return pack(
    "shape",
    plan.why === "chase"
      ? `Chase the game — ${plan.formation}, ${plan.mentality}.`
      : plan.why === "protect"
        ? `Shut it down — ${plan.formation}.`
        : plan.why === "vs-attack"
          ? `They've gone ${oppForm}. Sit in ${plan.formation}.`
          : `They've parked. Break it with ${plan.formation}.`,
    `${oppClub?.shortName ?? "They"} are ${oppT.mentality} in ${oppForm} (${userGoals}–${oppGoals}). Switch to ${plan.formation} · ${plan.mentality} · ${plan.pressing} press. ${queue}`,
    {
      suggestedFormation: plan.formation,
      suggestedMentality: plan.mentality,
      suggestedPressing: plan.pressing,
      suggestedWidth: plan.width,
      suggestedTempo: plan.tempo,
      summaryKey,
      detailKey: liveQueue ? "advice.match.liveShapeDetailLive" : "advice.match.liveShapeDetailDead",
      copyVars: {
        shape: plan.formation,
        mentality: plan.mentality,
        press: plan.pressing,
        opp: oppClub?.shortName ?? "Opp",
        oppShape: oppForm,
        oppMent: oppT.mentality,
        scoreline: `${userGoals}–${oppGoals}`,
        why: plan.why,
      },
    },
  );
}

export function dugoutAdvice(state: GameState, match: LiveMatch): StaffAdvice | null {
  if (match.status === "ft") return null;
  if (!hiredOf(state, "match")) return null;
  const analyst = staffOf(state, "match");
  const pitch = userPitch(state, match).filter(
    (p) => !match.redIds.includes(p.id) && !match.injuredIds.includes(p.id),
  );
  const bench = userBench(state, match).filter(
    (p) => p.injuredDays <= 0 && !match.redIds.includes(p.id) && !match.injuredIds.includes(p.id),
  );
  const pack = (action: StaffAdvice["action"], summary: string, detail: string, extra: Partial<StaffAdvice> = {}): StaffAdvice => ({
    desk: "match",
    staffName: analyst.name,
    staffTitle: analyst.title,
    action,
    summary,
    detail,
    ...extra,
  });
  const emit = (note: StaffAdvice | null) => (note && !adviceIsDismissed(state, note) ? note : null);
  const liveQueue = match.status === "live";
  const noSubs = match.userSubsUsed >= match.maxSubs || !bench.length;
  const userGoals = match.userClubId === match.homeClubId ? match.homeGoals : match.awayGoals;
  const oppGoals = match.userClubId === match.homeClubId ? match.awayGoals : match.homeGoals;
  const outfield = pitch.filter((p) => p.position !== "GK");
  const fieldAvg =
    outfield.length > 0
      ? outfield.reduce((s, p) => s + involvement(match.playerStats[p.id]), 0) / outfield.length
      : 0;

  const gassed = pitch.filter((p) => p.fitness < 48).sort((a, b) => a.fitness - b.fitness)[0];
  if (gassed && noSubs) {
    const cooked = emit(
      pack("hold", `${gassed.name} is cooked.`, "No sub left — drop the tempo or protect them.", {
        summaryKey: "advice.match.cooked",
        detailKey: "advice.match.cookedDetail",
        copyVars: { name: gassed.name },
      }),
    );
    if (cooked) return cooked;
  }

  if (!noSubs && gassed) {
    const on = pickLiveOn(bench, gassed.position);
    if (on) {
      const level = gassed.fitness < 45 ? "exhausted" : "tiring";
      const sub = emit(
        pack(
          "sub",
          `Sub ${gassed.name} (${level}, ${Math.round(gassed.fitness)}).`,
          `Put ${on.name} on (${on.position}, fit ${Math.round(on.fitness)}). ${liveQueue ? "Queue it — applies at the next dead ball." : "Ball is dead — you can change now."}`,
          {
            suggestedOffId: gassed.id,
            suggestedOnId: on.id,
            summaryKey: "advice.match.sub",
            detailKey: liveQueue ? "advice.match.subDetailLive" : "advice.match.subDetailDead",
            copyVars: {
              name: gassed.name,
              level,
              fit: Math.round(gassed.fitness),
              on: on.name,
              pos: on.position,
              onFit: Math.round(on.fitness),
            },
          },
        ),
      );
      if (sub) return sub;
    }
  }

  const shapeTip = emit(liveShapeAdvice(state, match, pack, liveQueue, userGoals, oppGoals));
  if (shapeTip && (shapeTip.copyVars?.why === "vs-attack" || shapeTip.copyVars?.why === "vs-block")) {
    return shapeTip;
  }

  const quiet = outfield
    .filter((p) => {
      const mins = match.minutesPlayed[p.id] ?? match.minute;
      const score = involvement(match.playerStats[p.id]);
      const stats = match.playerStats[p.id];
      if (mins < 28) return false;
      if ((stats?.goals ?? 0) > 0) return false;
      const peers = outfield.filter((x) => x.position === p.position);
      const peerAvg =
        peers.length > 0
          ? peers.reduce((s, x) => s + involvement(match.playerStats[x.id]), 0) / peers.length
          : fieldAvg;
      const share = p.position === "DF" ? 0.55 : p.position === "FW" ? 1.15 : 1;
      const bar = (peers.length >= 2 ? peerAvg : fieldAvg * share) * 0.4;
      const floor = peers.length >= 2 ? peerAvg : fieldAvg;
      if (score > 2 && score >= bar) return false;
      return floor >= 4 || mins >= 40;
    })
    .sort((a, b) => involvement(match.playerStats[a.id]) - involvement(match.playerStats[b.id]))[0];

  if (quiet && !noSubs) {
    const on = pickLiveOn(bench, quiet.position);
    if (on && on.id !== quiet.id) {
      const mins = match.minutesPlayed[quiet.id] ?? match.minute;
      const score = involvement(match.playerStats[quiet.id]);
      const quietTip = emit(
        pack(
          "sub",
          `${quiet.name} is a passenger (${mins}').`,
          `Almost no involvement (${score}). Put ${on.name} on (${on.position}, OVR ${Math.round(overall(on))}). ${liveQueue ? "Queue it — applies at the next dead ball." : "Ball is dead — you can change now."}`,
          {
            suggestedOffId: quiet.id,
            suggestedOnId: on.id,
            summaryKey: "advice.match.quiet",
            detailKey: liveQueue ? "advice.match.quietDetailLive" : "advice.match.quietDetailDead",
            copyVars: {
              name: quiet.name,
              mins,
              score,
              on: on.name,
              pos: on.position,
              ovr: Math.round(overall(on)),
            },
          },
        ),
      );
      if (quietTip) return quietTip;
    }
  }

  const leaking = outfield
    .filter((p) => {
      if (p.position !== "DF") return false;
      const mins = match.minutesPlayed[p.id] ?? match.minute;
      if (mins < 32) return false;
      if (userGoals >= oppGoals || oppGoals < 1) return false;
      const dfs = outfield.filter((x) => x.position === "DF");
      if (dfs.length < 2) return false;
      const mine = involvement(match.playerStats[p.id]);
      const worst = Math.min(...dfs.map((x) => involvement(match.playerStats[x.id])));
      return mine === worst && mine < fieldAvg * 0.5;
    })
    .sort((a, b) => involvement(match.playerStats[a.id]) - involvement(match.playerStats[b.id]))[0];

  if (leaking && !noSubs) {
    const on = pickLiveOn(bench, leaking.position);
    if (on && on.id !== leaking.id) {
      const leakTip = emit(
        pack(
          "sub",
          `${leaking.name} is getting done at the back.`,
          `The defence is leaking (${userGoals}–${oppGoals}). Put ${on.name} on (${on.position}, OVR ${Math.round(overall(on))}). ${liveQueue ? "Queue it — applies at the next dead ball." : "Ball is dead — you can change now."}`,
          {
            suggestedOffId: leaking.id,
            suggestedOnId: on.id,
            summaryKey: "advice.match.exposed",
            detailKey: liveQueue ? "advice.match.exposedDetailLive" : "advice.match.exposedDetailDead",
            copyVars: {
              name: leaking.name,
              scoreline: `${userGoals}–${oppGoals}`,
              on: on.name,
              pos: on.position,
              ovr: Math.round(overall(on)),
            },
          },
        ),
      );
      if (leakTip) return leakTip;
    }
  }

  const waste = outfield
    .filter((p) => {
      const mins = match.minutesPlayed[p.id] ?? match.minute;
      const stats = match.playerStats[p.id];
      if (p.position === "DF" || p.position === "GK") return false;
      if (mins < 32) return false;
      if ((stats?.goals ?? 0) > 0) return false;
      if ((stats?.shots ?? 0) < 3) return false;
      return userGoals <= oppGoals;
    })
    .sort((a, b) => (match.playerStats[b.id]?.shots ?? 0) - (match.playerStats[a.id]?.shots ?? 0))[0];

  if (waste && !noSubs) {
    const on = pickLiveOn(bench, waste.position);
    if (on && on.id !== waste.id) {
      const shots = match.playerStats[waste.id]?.shots ?? 0;
      const wasteTip = emit(
        pack(
          "sub",
          `${waste.name} is wasteful (${shots} shots, 0 goals).`,
          `No end product while the score is ${userGoals}–${oppGoals}. Try ${on.name} (${on.position}). ${liveQueue ? "Queue it — applies at the next dead ball." : "Ball is dead — you can change now."}`,
          {
            suggestedOffId: waste.id,
            suggestedOnId: on.id,
            summaryKey: "advice.match.waste",
            detailKey: liveQueue ? "advice.match.wasteDetailLive" : "advice.match.wasteDetailDead",
            copyVars: {
              name: waste.name,
              shots,
              scoreline: `${userGoals}–${oppGoals}`,
              on: on.name,
              pos: on.position,
            },
          },
        ),
      );
      if (wasteTip) return wasteTip;
    }
  }

  if (noSubs) return shapeTip ?? null;

  const tired = [...pitch].sort((a, b) => a.fitness - b.fitness)[0];
  if (!tired || tired.fitness >= 65) return shapeTip ?? null;
  const on = pickLiveOn(bench, tired.position);
  if (!on) return shapeTip ?? null;
  const level = tired.fitness < 45 ? "exhausted" : "tiring";
  return (
    emit(
      pack(
        "sub",
        `Sub ${tired.name} (${level}, ${Math.round(tired.fitness)}).`,
        `Put ${on.name} on (${on.position}, fit ${Math.round(on.fitness)}). ${liveQueue ? "Queue it — applies at the next dead ball." : "Ball is dead — you can change now."}`,
        {
          suggestedOffId: tired.id,
          suggestedOnId: on.id,
          summaryKey: "advice.match.sub",
          detailKey: liveQueue ? "advice.match.subDetailLive" : "advice.match.subDetailDead",
          copyVars: {
            name: tired.name,
            level,
            fit: Math.round(tired.fitness),
            on: on.name,
            pos: on.position,
            onFit: Math.round(on.fitness),
          },
        },
      ),
    ) ?? shapeTip ?? null
  );
}

/** Apply finished live match + instantly sim the rest of the matchday. */
export function finishLiveMatch(state: GameState, match: LiveMatch): GameState {
  if (match.status !== "ft") throw new Error("Match is not finished");
  const fixture = state.fixtures.find((f) => f.id === match.fixtureId);
  if (!fixture || fixture.played) throw new Error("Fixture missing or already stored");

  const rng = new Rng(hashString(`${state.saveId}:${match.fixtureId}:post`));
  const homeClub = clubDefaults(state.clubs.find((c) => c.id === match.homeClubId)!);
  const awayClub = state.clubs.find((c) => c.id === match.awayClubId)!;
  const fill = gateFill(homeClub, match.homeGoals + match.awayGoals);
  const homeIncome = Math.round(homeClub.stadiumCapacity * fill * homeClub.ticketPrice);
  const report = reportFromLive(state, match);

  let players = state.players.map((p) => {
    const mins = match.minutesPlayed[p.id] ?? 0;
    if (mins <= 0 && !match.injuredIds.includes(p.id)) return p;
    const injured = match.injuredIds.includes(p.id);
    const userWin =
      (match.userClubId === match.homeClubId && match.homeGoals > match.awayGoals) ||
      (match.userClubId === match.awayClubId && match.awayGoals > match.homeGoals);
    const userLoss =
      (match.userClubId === match.homeClubId && match.homeGoals < match.awayGoals) ||
      (match.userClubId === match.awayClubId && match.awayGoals < match.homeGoals);
    const onUser = p.clubId === match.userClubId;
    const deltaForm = onUser ? (userWin ? 1 : userLoss ? -1 : 0) : 0;
    return {
      ...p,
      fitness: clamp(match.fitnessNow[p.id] ?? p.fitness, 20, 100),
      sharpness: clamp(p.sharpness + Math.round(mins / 30), 20, 100),
      morale: clamp(p.morale + deltaForm * 4, 20, 100),
      form: clamp(p.form + deltaForm, 1, 20),
      injuredDays: injured ? randInt(rng.fn(), 7, 21) : p.injuredDays,
    };
  });

  let clubs = state.clubs.map((c) => {
    if (c.id === match.homeClubId) {
      const formation = c.id === match.userClubId ? match.homeFormation : (match.kickoffHomeFormation ?? c.formation);
      return { ...c, balance: c.balance + homeIncome, formation };
    }
    if (c.id === match.awayClubId) {
      const formation = c.id === match.userClubId ? match.awayFormation : (match.kickoffAwayFormation ?? c.formation);
      return { ...c, formation };
    }
    return c;
  });

  const playDay = fixtureScheduledDay(fixture);
  const label = competitionLabel(state, fixture.competitionId);
  const mdLabel = fixture.competitionId && fixture.competitionId !== "league"
    ? `${label} ${fixture.cupRound ?? ""}`.trim()
    : `MD${match.matchday}`;

  let fixtures = state.fixtures.map((f) =>
    f.id === match.fixtureId
      ? {
          ...f,
          played: true,
          homeGoals: match.homeGoals,
          awayGoals: match.awayGoals,
          playedOnDay: playDay,
        }
      : f,
  );

  const news = prependNews(state.news, {
      id: `${state.saveId}-n-${state.day}-${match.fixtureId}`,
      day: state.day,
      title: `${homeClub.shortName} ${match.homeGoals}–${match.awayGoals} ${awayClub.shortName}`,
      body: `${mdLabel}: ${homeClub.name} ${match.homeGoals}–${match.awayGoals} ${awayClub.name}.`,
    });

  let ledger = state.ledger ?? [];
  if (match.homeClubId === state.userClubId && homeIncome) {
    ledger = pushLedger({ ...state, ledger }, "ticket", homeIncome, `Gate receipts · ${mdLabel}`);
  }
  let packed: GameState = { ...state, players, clubs, ledger };
  if (match.homeClubId === state.userClubId) {
    packed = settleMerch(packed, { multiplier: MATCHDAY_MERCH_MULTIPLIER, note: `Stadium shop · ${mdLabel}` });
    players = packed.players;
    clubs = packed.clubs;
    ledger = packed.ledger ?? [];
  }

  const playedFx = {
    ...fixture,
    played: true,
    homeGoals: match.homeGoals,
    awayGoals: match.awayGoals,
    playedOnDay: playDay,
  };
  const round = roundFromFixture(
    { ...state, clubs, fixtures },
    playedFx,
    { homeStats: match.homeStats, awayStats: match.awayStats, events: match.events },
  );

  let stored: GameState = {
    ...state,
    players,
    clubs,
    fixtures,
    news,
    ledger,
    lastMatchEvents: match.events,
    roundResults: pushRoundResult(state, round),
    day: playDay,
  };
  stored = applyMatchReputation(stored, playedFx);
  stored = advanceAllCups(stored);
  return attachReport(tickSponsorObjectives(stored, playedFx), report);
}
