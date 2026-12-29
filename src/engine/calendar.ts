import { clubDefaults, nutritionMeta, prependNews, pushLedger, settleMerch } from "./clubOps";
import { difficultyOf } from "./difficulty";
import { DAILY_MERCH_MULTIPLIER } from "./merch";
import { refreshStaffMarket, staffWageBill } from "./staff";
import { buildDayBriefing, type DayBriefing } from "./briefing";
import { fixtureScheduledDay } from "./fixtures";
import { simulateOpenMatchday, userFixtureOnDay } from "./matchSim";
import { clamp } from "./rng";
import type { Fixture, GameState } from "./types";
import { simulateWorldDay } from "./worldSim";

export function nextUserFixture(state: GameState): Fixture | undefined {
  return state.fixtures
    .filter(
      (f) =>
        !f.played &&
        f.homeClubId !== f.awayClubId &&
        (f.homeClubId === state.userClubId || f.awayClubId === state.userClubId),
    )
    .sort((a, b) => fixtureScheduledDay(a) - fixtureScheduledDay(b))[0];
}

export function isUserMatchDay(state: GameState): boolean {
  const fx = userFixtureOnDay(state, state.day);
  return Boolean(fx && !fx.played);
}

export function seasonFinished(state: GameState): boolean {
  return state.fixtures.every((f) => f.played);
}

export type AdvanceResult =
  | { ok: true; state: GameState; briefing: DayBriefing; reason?: string }
  | { ok: false; reason: "needs_match" | "season_over"; state: GameState };

const AI_COMMERCIAL_SHARE = 0.15;

export function advanceDay(state: GameState): AdvanceResult {
  let working = state;
  const userFx = userFixtureOnDay(working, working.day);
  if (userFx && !userFx.played) {
    return { ok: false, reason: "needs_match", state: working };
  }
  if (working.fixtures.some((f) => !f.played && fixtureScheduledDay(f) === working.day && f.homeClubId !== f.awayClubId)) {
    working = simulateOpenMatchday(working, working.day);
  }

  if (seasonFinished(working)) {
    return { ok: false, reason: "season_over", state: working };
  }

  const nextDay = working.day + 1;
  const userClub = clubDefaults(working.clubs.find((c) => c.id === working.userClubId)!);
  const nut = nutritionMeta(userClub.nutritionPlan, working);
  const tgBonus = Math.floor((userClub.trainingGroundLevel ?? 1) / 2);

  let players = working.players.map((p) => {
    const atUser = p.clubId === working.userClubId;
    const club = working.clubs.find((c) => c.id === p.clubId);
    const aiFit = club ? Math.floor(club.reputation / 45) : 0;
    const extraFit = atUser ? nut.fitness - 3 + tgBonus : aiFit;
    const extraSharp = atUser ? nut.sharpness : 0;
    const injuryTick = atUser && p.injuredDays > 0 && nut.injuryMod < 1 ? 2 : 1;
    return {
      ...p,
      fitness: clamp(p.fitness + 3 + extraFit, 20, 100),
      sharpness: clamp(p.sharpness - 1 + extraSharp, 20, 100),
      injuredDays: Math.max(0, p.injuredDays - injuryTick),
      morale: clamp(p.morale + (p.injuredDays > 0 ? -1 : 0), 20, 100),
    };
  });

  let clubs = working.clubs.map((c) => {
    const next = clubDefaults(c);
    const days = Math.max(0, (next.marketingBoostDays ?? 0) - 1);
    return {
      ...next,
      marketingBoostDays: days,
      marketingBoostPct: days > 0 ? next.marketingBoostPct ?? 0 : 0,
    };
  });

  let sponsorships = (working.sponsorships ?? []).map((s) => {
    if (!s.isActive) return s;
    const remaining = s.remainingDays - 1;
    return { ...s, remainingDays: remaining, isActive: remaining > 0 };
  });

  let news = working.news;
  let ledger = working.ledger ?? [];

  let shop: GameState = { ...working, day: nextDay, players, clubs, news, sponsorships, ledger };
  shop = settleMerch(shop, { multiplier: DAILY_MERCH_MULTIPLIER, note: "Club shop" });
  players = shop.players;
  clubs = shop.clubs.map((c) => clubDefaults(c));
  ledger = shop.ledger ?? [];

  if (nextDay % 7 === 1 && working.day > 1) {
    clubs = clubs.map((club) => {
      const wages = players
        .filter((p) => p.clubId === club.id)
        .reduce((sum, p) => sum + p.wage, 0);
      const staffPay = club.id === working.userClubId ? staffWageBill(working) : 0;
      // Computer clubs have no sponsor desk; a commercial stand-in keeps them able to trade.
      const commercial = club.id === working.userClubId ? 0 : Math.round(wages * AI_COMMERCIAL_SHARE * difficultyOf(working).aiIncome);
      return { ...club, balance: club.balance - wages - staffPay + commercial };
    });
    const user = clubs.find((c) => c.id === working.userClubId)!;
    const wages = players
      .filter((p) => p.clubId === working.userClubId)
      .reduce((sum, p) => sum + p.wage, 0);
    const staffPay = staffWageBill(working);
    const sponsorPay = Math.round(
      sponsorships
        .filter((s) => s.clubId === working.userClubId && s.isActive)
        .reduce((sum, s) => sum + s.weeklyIncome, 0) * difficultyOf(working).userSponsor,
    );
    const nutCost = nutritionMeta(user.nutritionPlan, working).weeklyCost;
    clubs = clubs.map((c) =>
      c.id === user.id ? { ...c, balance: c.balance + sponsorPay - nutCost } : c,
    );

    const stamp = { ...working, day: nextDay, ledger };
    ledger = pushLedger(stamp, "wage", -wages, "Squad wages");
    if (staffPay) {
      ledger = pushLedger({ ...working, day: nextDay, ledger }, "staff", -staffPay, "Staff wages");
    }
    if (sponsorPay) {
      ledger = pushLedger({ ...working, day: nextDay, ledger }, "sponsor", sponsorPay, "Sponsorship income");
    }
    if (nutCost) {
      ledger = pushLedger({ ...working, day: nextDay, ledger }, "nutrition", -nutCost, nutritionMeta(user.nutritionPlan, working).label);
    }

    const userAfter = clubs.find((c) => c.id === working.userClubId)!;

    news = prependNews(news, {
        id: `${working.saveId}-wage-${nextDay}`,
        day: nextDay,
        title: "Weekly books closed",
        body: `${userAfter.name} paid ${wages.toLocaleString()} squad wages${staffPay ? `, staff ${staffPay.toLocaleString()}` : ""}${sponsorPay ? `, collected ${sponsorPay.toLocaleString()} from sponsors` : ""}${nutCost ? `, kitchen ${nutCost.toLocaleString()}` : ""}. Balance: ${userAfter.balance.toLocaleString()}.`,
      });
  }

  const staffMarket = refreshStaffMarket({ ...working, day: nextDay });
  const advanced = { ...working, day: nextDay, players, clubs, news, sponsorships, ledger, staffMarket };
  const next = simulateWorldDay(advanced, nextDay);
  return {
    ok: true,
    state: next,
    briefing: buildDayBriefing(state, next),
  };
}

export function opponentName(state: GameState, fixture: Fixture): string {
  const oppId = fixture.homeClubId === state.userClubId ? fixture.awayClubId : fixture.homeClubId;
  return state.clubs.find((c) => c.id === oppId)?.name ?? "Unknown";
}

export function isHome(state: GameState, fixture: Fixture): boolean {
  return fixture.homeClubId === state.userClubId;
}
