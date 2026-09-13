import { prependNews, pushLedger } from "./clubOps";
import { leagueTable } from "./league";
import { leagueById } from "./seed";
import type { Fixture, GameState, SponsorObjective } from "./types";

export function leaguePrizeForPlace(place: number, clubCount: number, leagueId?: string): number {
  if (place < 1 || place > clubCount) return 0;
  const info = leagueById(leagueId);
  const tier = info.id === "archipelago-premier" ? 1 : info.id === "nusantara-championship" ? 0.55 : 0.32;
  const champion = Math.round(1_200_000 * tier * (clubCount / 16));
  const weight = clubCount - place + 1;
  const extra = place === 1 ? 1.35 : place === 2 ? 1.12 : place === 3 ? 1.05 : 1;
  return Math.max(8000, Math.round((champion * weight) / clubCount * extra));
}

export function leaguePrizeTable(clubCount: number, leagueId?: string): number[] {
  return Array.from({ length: clubCount }, (_, i) => leaguePrizeForPlace(i + 1, clubCount, leagueId));
}

function seasonComplete(state: GameState): boolean {
  return state.fixtures.length > 0 && state.fixtures.every((f) => f.played);
}

function payObjective(state: GameState, dealName: string, obj: SponsorObjective): GameState {
  if (obj.paid || obj.reward <= 0) return state;
  const clubs = state.clubs.map((c) =>
    c.id === state.userClubId ? { ...c, balance: c.balance + obj.reward } : c,
  );
  const stamped = { ...state, clubs };
  return {
    ...stamped,
    ledger: pushLedger(stamped, "sponsor_bonus", obj.reward, `${dealName} · bonus`),
    news: prependNews(stamped.news, {
      id: `${state.saveId}-spb-${dealName}-${obj.kind}-${state.day}`,
      day: state.day,
      title: `${dealName} bonus paid`,
      body: `${dealName} released ${obj.reward.toLocaleString()} after the club hit the agreed target.`,
    }),
  };
}

function bumpObjective(obj: SponsorObjective, add: number, resetOnFail = false, failed = false): SponsorObjective {
  if (obj.paid) return obj;
  if (resetOnFail && failed) return { ...obj, progress: 0 };
  const progress = Math.min(obj.target, obj.progress + add);
  return { ...obj, progress };
}

function maybePay(state: GameState, dealName: string, obj: SponsorObjective): { state: GameState; obj: SponsorObjective } {
  if (obj.paid || obj.progress < obj.target) return { state, obj };
  const paid = payObjective(state, dealName, obj);
  return { state: paid, obj: { ...obj, paid: true, progress: obj.target } };
}

/** Progress (and pay) sponsor clauses after a user fixture is stored. */
export function tickSponsorObjectives(state: GameState, fixture: Fixture): GameState {
  if (!fixture.played || fixture.homeGoals == null || fixture.awayGoals == null) return state;
  const userHome = fixture.homeClubId === state.userClubId;
  const userAway = fixture.awayClubId === state.userClubId;
  if (!userHome && !userAway) return state;

  const gf = userHome ? fixture.homeGoals : fixture.awayGoals;
  const ga = userHome ? fixture.awayGoals : fixture.homeGoals;
  const win = gf > ga;
  const loss = gf < ga;
  const clean = ga === 0;

  let next = state;
  const sponsorships = (state.sponsorships ?? []).map((deal) => {
    if (!deal.isActive || deal.clubId !== state.userClubId || !deal.objectives?.length) return deal;
    const objectives = deal.objectives.map((obj) => {
      let updated = obj;
      if (obj.kind === "wins") updated = bumpObjective(obj, win ? 1 : 0);
      else if (obj.kind === "home_wins") updated = bumpObjective(obj, userHome && win ? 1 : 0);
      else if (obj.kind === "goals") updated = bumpObjective(obj, gf);
      else if (obj.kind === "clean_sheets") updated = bumpObjective(obj, clean ? 1 : 0);
      else if (obj.kind === "unbeaten") updated = bumpObjective(obj, loss ? 0 : 1, true, loss);
      const settled = maybePay(next, deal.name, updated);
      next = settled.state;
      return settled.obj;
    });
    return { ...deal, objectives };
  });
  return { ...next, sponsorships };
}

function settleLeaguePlaceObjectives(state: GameState): GameState {
  const table = leagueTable(state.clubs, state.fixtures, state.guestClubIds ?? []);
  const place = table.findIndex((r) => r.clubId === state.userClubId) + 1;
  if (place <= 0) return state;
  let next = state;
  const sponsorships = (state.sponsorships ?? []).map((deal) => {
    if (!deal.isActive || deal.clubId !== state.userClubId || !deal.objectives?.length) return deal;
    const objectives = deal.objectives.map((obj) => {
      if (obj.kind !== "league_place" || obj.paid) return obj;
      const hit = place > 0 && place <= obj.target;
      const updated = { ...obj, progress: hit ? obj.target : 0 };
      const settled = maybePay(next, deal.name, updated);
      next = settled.state;
      return settled.obj;
    });
    return { ...deal, objectives };
  });
  return { ...next, sponsorships };
}

/** Pay every club its league finishing prize once the table is complete. */
export function applySeasonPrizes(state: GameState): GameState {
  if (!seasonComplete(state)) return state;
  if (state.seasonPrizePaid === state.season) return settleLeaguePlaceObjectives(state);

  const table = leagueTable(state.clubs, state.fixtures, state.guestClubIds ?? []);
  const n = table.length;
  const prizes = new Map<string, number>();
  for (let i = 0; i < table.length; i += 1) {
    prizes.set(table[i]!.clubId, leaguePrizeForPlace(i + 1, n, state.leagueId));
  }

  const clubs = state.clubs.map((c) => {
    const extra = prizes.get(c.id) ?? 0;
    return extra ? { ...c, balance: c.balance + extra } : c;
  });

  const userPlace = table.findIndex((r) => r.clubId === state.userClubId) + 1;
  const userPrize = prizes.get(state.userClubId) ?? 0;
  const leagueName = state.leagueName ?? "League";
  let next: GameState = { ...state, clubs, seasonPrizePaid: state.season };
  if (userPrize) {
    next = {
      ...next,
      ledger: pushLedger(next, "prize", userPrize, `${leagueName} · ${userPlace}${placeSuffix(userPlace)}`),
      news: prependNews(next.news, {
        id: `${state.saveId}-prize-${state.season}`,
        day: state.day,
        title: userPlace === 1 ? `${leagueName} champions' purse` : `${leagueName} prize money`,
        body: `${next.clubs.find((c) => c.id === state.userClubId)?.name ?? "Club"} finished ${userPlace}${placeSuffix(userPlace)} and collected ${userPrize.toLocaleString()}.`,
      }),
    };
  }
  return settleLeaguePlaceObjectives(next);
}

function placeSuffix(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return "th";
  if (n % 10 === 1) return "st";
  if (n % 10 === 2) return "nd";
  if (n % 10 === 3) return "rd";
  return "th";
}

export function settleMatchRewards(state: GameState, fixture: Fixture): GameState {
  return applySeasonPrizes(tickSponsorObjectives(state, fixture));
}
