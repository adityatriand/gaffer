import { hydrateMatchHistory } from "./matchReport";
import { rebalanceLegacy } from "./difficulty";
import { isLeagueFixture } from "./fixtures";
import { LEAGUE_COMPETITION_ID, migrateCupCompetitionId, refreshGeneratedCupNames } from "./competitions";
import { buildSeasonCompetitions } from "./cups";
import { hiredOf, hydrateStaff, SQUAD_MAX, staffWageBill, seedStaffMarket } from "./staff";
import { hydratePlayers, listedPlayers, MARKETING_LISTING_MAX, newSigningContract, releaseSettlement } from "./contracts";
import { assignShirtOnJoin, hydrateShirts } from "./shirtNumbers";
import {
  listedWeeklyForSlot,
  offerSlot,
  sectorIsFull,
  slotIsFull,
  SPONSOR_SLOT_LABEL,
  sponsorInventoryMax,
  inventoryUsed,
} from "./sponsorInventory";
import { applyFormation, defaultTactics } from "./tactics";
import { applyMerchSales } from "./merch";
import { overall } from "./ratings";
import { clamp, hashString, mulberry32, pick, randInt } from "./rng";
import {
  canDoGroundWorks,
  canExpandStadium,
  fairTicketPrice,
  MAX_TRAINING_LEVEL,
  STADIUM_EXPAND_SEATS,
} from "./stadiumPolicy";
import {
  generateDietCatalog,
  generateDietOffer,
  liveDietCatalog,
  nutritionMeta,
} from "./dietGen";
import {
  findCampaign,
  findGeneratedSponsor,
  generatePromoCatalog,
  generateSponsorCatalog,
  generateSponsorObjectives,
  generateSponsorOffer,
  liveSponsorCatalog,
} from "./commercialGen";
import type {
  Club,
  DietOffer,
  GameState,
  LedgerEntry,
  LedgerKind,
  MarketDiet,
  MarketSponsor,
  NewsItem,
  NutritionPlan,
  Player,
  SponsorOffer,
  SponsorSlot,
  SponsorshipDeal,
} from "./types";

export function clubDefaults(club: Club): Required<
  Pick<Club, "trainingGroundLevel" | "nutritionPlan" | "marketingBoostDays" | "marketingBoostPct">
> & Club {
  return {
    ...club,
    trainingGroundLevel: club.trainingGroundLevel ?? 1,
    nutritionPlan: club.nutritionPlan ?? "standard",
    marketingBoostDays: club.marketingBoostDays ?? 0,
    marketingBoostPct: club.marketingBoostPct ?? 0,
    tactics: { ...defaultTactics(), ...club.tactics },
  };
}

export function normalizeState(input: GameState): GameState {
  const state = rebalanceLegacy(input);
  const desks = seedDeskMarkets(state.saveId, state.day);
  const sponsorCatalog = state.sponsorCatalog ?? desks.sponsorCatalog;
  const promoCatalog = state.promoCatalog ?? desks.promoCatalog;
  const base = {
    ...state,
    clubs: state.clubs.map((c) => clubDefaults(c)),
    sponsorships: (state.sponsorships ?? []).map((s) => ({
      ...s,
      slot: s.slot ?? "shirt",
      sector: s.sector ?? sponsorCatalog.find((o) => o.name === s.name)?.sector,
    })),
    sponsorCatalog,
    promoCatalog,
    dietCatalog: state.dietCatalog ?? desks.dietCatalog,
    sponsorMarket: state.sponsorMarket ?? desks.sponsorMarket,
    dietMarket: state.dietMarket ?? desks.dietMarket,
    ledger: state.ledger ?? [],
    lastMatchReport: state.lastMatchReport ?? null,
    matchReports: state.matchReports ?? [],
    proposals: state.proposals ?? [],
    roundResults: state.roundResults ?? [],
    lastWorldDay: state.lastWorldDay ?? 0,
    reserveClubIds: state.reserveClubIds ?? [],
    transferDeals: state.transferDeals ?? [],
    leagueId: state.leagueId ?? "archipelago-premier",
    leagueName: state.leagueName ?? "Archipelago Premier",
    staff: hydrateStaff(state),
    staffMarket: state.staffMarket ?? seedStaffMarket(state.saveId, state.day, (state.staff ?? []).map((s) => s.name)),
    dismissedAdvice: state.dismissedAdvice ?? [],
    players: hydrateShirts(hydratePlayers(state)),
    competitions: refreshGeneratedCupNames(
      (state.competitions ?? []).map((c) => ({
        ...c,
        id: migrateCupCompetitionId(c.id, state.leagueId) ?? c.id,
      })),
      state.saveId,
    ),
    guestClubIds: state.guestClubIds ?? [],
    fixtures: (state.fixtures ?? []).map((f) => ({
      ...f,
      competitionId: migrateCupCompetitionId(f.competitionId ?? LEAGUE_COMPETITION_ID, state.leagueId) ?? LEAGUE_COMPETITION_ID,
      scheduledDay: f.scheduledDay ?? f.matchday * 7,
    })),
  };
  let normalized = hydrateMatchHistory(base);
  if (!normalized.competitions?.length && normalized.leagueId) {
    const leagueClubIds = normalized.clubs
      .filter((c) => !(normalized.guestClubIds ?? []).includes(c.id))
      .map((c) => c.id);
    const cups = buildSeasonCompetitions(
      normalized.leagueId,
      normalized.season,
      leagueClubIds,
      normalized.reserveClubIds ?? [],
      normalized.saveId,
    );
    const haveCup = normalized.fixtures.some((f) => !isLeagueFixture(f));
    if (!haveCup) {
      normalized = {
        ...normalized,
        fixtures: [...normalized.fixtures, ...cups.fixtures],
        competitions: cups.competitions,
        guestClubIds: [...new Set([...(normalized.guestClubIds ?? []), ...cups.foreignClubIds])],
        clubs: [...normalized.clubs, ...cups.clubs.filter((c) => !normalized.clubs.some((x) => x.id === c.id))],
        players: [
          ...normalized.players,
          ...cups.players.filter((p) => !normalized.players.some((x) => x.id === p.id)),
        ],
      };
    }
  }
  return normalized;
}

export function prependNews(existing: NewsItem[], item: NewsItem, cap = 40): NewsItem[] {
  const taken = new Set(existing.map((n) => n.id));
  let id = item.id.trim() || `news-${item.day}`;
  const base = id;
  let n = 2;
  while (taken.has(id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  return [{ ...item, id }, ...existing].slice(0, cap);
}

export function pushLedger(
  state: GameState,
  kind: LedgerKind,
  amount: number,
  note: string,
): LedgerEntry[] {
  const entry: LedgerEntry = {
    id: `${state.saveId}-led-${state.day}-${kind}-${Date.now()}`,
    day: state.day,
    kind,
    amount,
    note,
  };
  return [entry, ...(state.ledger ?? [])].slice(0, 80);
}

export function settleMerch(state: GameState, opts: { multiplier: number; note: string }): GameState {
  const { players, total } = applyMerchSales(state, opts.multiplier);
  if (!total) return { ...state, players };
  const clubs = state.clubs.map((c) =>
    c.id === state.userClubId ? { ...c, balance: c.balance + total } : c,
  );
  const next = { ...state, players, clubs };
  return { ...next, ledger: pushLedger(next, "merch", total, opts.note) };
}

export function userWageBill(state: GameState): number {
  return (
    state.players.filter((p) => p.clubId === state.userClubId).reduce((sum, p) => sum + p.wage, 0) + staffWageBill(state)
  );
}

export function activeSponsors(state: GameState): SponsorshipDeal[] {
  return (state.sponsorships ?? []).filter((s) => s.clubId === state.userClubId && s.isActive);
}

export function weeklySponsorIncome(state: GameState): number {
  return activeSponsors(state).reduce((sum, s) => sum + s.weeklyIncome, 0);
}

export { CORE_NUTRITION_PLANS, NUTRITION_PLANS, liveDietMarket, nutritionMeta } from "./dietGen";

const SPONSOR_MARKET_CAP = 8;
const DIET_MARKET_CAP = 4;

export function liveSponsorMarket(state: GameState): MarketSponsor[] {
  return (state.sponsorMarket ?? []).filter((s) => s.expiresOnDay >= state.day);
}

export function findSponsorOffer(state: GameState, key: string): MarketSponsor | SponsorOffer | undefined {
  return findGeneratedSponsor(state, key);
}

export function seedDeskMarkets(saveId: string, day = 1): {
  sponsorMarket: MarketSponsor[];
  dietMarket: MarketDiet[];
  sponsorCatalog: SponsorOffer[];
  dietCatalog: DietOffer[];
  promoCatalog: ReturnType<typeof generatePromoCatalog>;
} {
  const rng = mulberry32(hashString(`${saveId}:desk-seed`));
  const sponsorCatalog = generateSponsorCatalog(saveId);
  const promoCatalog = generatePromoCatalog(saveId);
  const dietCatalog = generateDietCatalog(saveId);
  const starter = sponsorCatalog.slice(0, 5).map((o, i) => ({
    ...o,
    weeklyIncome: Math.round(o.weeklyIncome * (0.92 + rng() * 0.16)),
    expiresOnDay: day + 16 + i * 2,
  }));
  const dietMarket = dietCatalog.slice(0, 2).map((d, i) => ({
    ...d,
    expiresOnDay: day + 12 + i * 3,
  }));
  return { sponsorMarket: starter, dietMarket, sponsorCatalog, dietCatalog, promoCatalog };
}

export function spawnDeskMarkets(state: GameState, day = state.day): GameState {
  const rng = mulberry32(hashString(`${state.saveId}:desk-spawn:${day}`));
  const takenNames = new Set(activeSponsors(state).map((s) => s.name));
  const pendingSponsor = new Set(
    (state.proposals ?? []).filter((p) => p.kind === "sponsor" && (p.status === "pending" || p.status === "counter")).map((p) => p.offerKey),
  );
  const currentDiet = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!).nutritionPlan;
  const pendingDiet = (state.proposals ?? []).find(
    (p) => p.kind === "nutrition" && (p.status === "pending" || p.status === "counter"),
  )?.nutritionPlan;

  let sponsorMarket = (state.sponsorMarket ?? []).filter(
    (s) => s.expiresOnDay >= day || pendingSponsor.has(s.key),
  );
  let dietCatalog = [...liveDietCatalog(state)];
  let dietMarket = (state.dietMarket ?? [])
    .filter((d) => d.expiresOnDay >= day || d.id === currentDiet || d.id === pendingDiet)
    .map((d) => ({ ...nutritionMeta(d.id, { dietCatalog, dietMarket: state.dietMarket }), expiresOnDay: d.expiresOnDay }));
  let sponsorCatalog = [...liveSponsorCatalog(state)];

  const openSponsorKeys = new Set(sponsorMarket.map((s) => s.key));
  const pool = sponsorCatalog.filter((o) => !openSponsorKeys.has(o.key) && !takenNames.has(o.name));
  const sponsorNeed = Math.max(0, 5 - sponsorMarket.length);
  const sponsorExtra = sponsorMarket.length < SPONSOR_MARKET_CAP ? randInt(rng, 1, 2) : 0;
  let sponsorCount = Math.min(SPONSOR_MARKET_CAP - sponsorMarket.length, sponsorNeed || sponsorExtra);
  const spawnedSponsors: MarketSponsor[] = [];
  const used = new Set<string>();
  for (let i = 0; i < sponsorCount; i += 1) {
    const pickPool = pool.filter((o) => !used.has(o.key));
    let template = pickPool.length ? pick(rng, pickPool) : undefined;
    if (!template) {
      const taken = new Set([...takenNames, ...sponsorCatalog.map((s) => s.name), ...spawnedSponsors.map((s) => s.name)]);
      template = generateSponsorOffer(rng, state.saveId, `spawn-${day}-${i}`, taken);
      sponsorCatalog = [...sponsorCatalog, template];
    }
    used.add(template.key);
    spawnedSponsors.push({
      ...template,
      weeklyIncome: Math.round(template.weeklyIncome * (0.85 + rng() * 0.3)),
      expiresOnDay: day + randInt(rng, 10, 18),
    });
  }
  sponsorMarket = [...sponsorMarket, ...spawnedSponsors].slice(0, SPONSOR_MARKET_CAP);

  const spawnedDiets: MarketDiet[] = [];
  if (hiredOf(state, "nutrition")) {
    const openDiet = new Set(dietMarket.map((d) => d.id));
    const dietPool = dietCatalog.filter((d) => !openDiet.has(d.id));
    const visitingLive = dietMarket.filter((d) => d.id !== currentDiet && d.id !== pendingDiet);
    const dietNeed = Math.max(0, 2 - visitingLive.length);
    const dietExtra = dietMarket.length < DIET_MARKET_CAP ? 1 : 0;
    const dietCount = Math.min(DIET_MARKET_CAP - dietMarket.length, dietNeed || dietExtra);
    for (let i = 0; i < dietCount; i += 1) {
      const left = dietPool.filter((d) => !spawnedDiets.some((s) => s.id === d.id));
      let template = left.length ? pick(rng, left) : undefined;
      if (!template) {
        const taken = new Set([...dietCatalog, ...spawnedDiets].map((d) => d.label));
        template = generateDietOffer(rng, state.saveId, `spawn-${day}-${i}`, taken);
        dietCatalog = [...dietCatalog, template];
      }
      spawnedDiets.push({ ...template, expiresOnDay: day + randInt(rng, 9, 16) });
    }
    dietMarket = [...dietMarket, ...spawnedDiets].slice(0, DIET_MARKET_CAP + 2);
  }

  if (!spawnedSponsors.length && !spawnedDiets.length) {
    return { ...state, sponsorMarket, dietMarket, sponsorCatalog, dietCatalog };
  }

  const catalogView = { dietCatalog, dietMarket };
  return {
    ...state,
    sponsorMarket,
    dietMarket,
    sponsorCatalog,
    dietCatalog,
    news: prependNews(state.news, {
        id: `${state.saveId}-desk-${day}`,
        day,
        title: spawnedSponsors.length && spawnedDiets.length ? "New names on the desk" : spawnedSponsors.length ? "Brands in the book" : "Kitchen consultant in town",
        body: spawnedSponsors.length && spawnedDiets.length
          ? `${spawnedSponsors.map((s) => s.name).join(", ")} want commercial talks. ${spawnedDiets.map((d) => nutritionMeta(d.id, catalogView).label).join(", ")} is on offer.`
          : spawnedSponsors.length
            ? `${spawnedSponsors.map((s) => s.name).join(", ")} ${spawnedSponsors.length === 1 ? "is" : "are"} taking meetings this week.`
            : `${spawnedDiets.map((d) => nutritionMeta(d.id, catalogView).label).join(", ")} just opened a consult window.`,
      }),
  };
}


export function stadiumUpgradeCost(club: Club): number {
  const c = clubDefaults(club);
  return Math.round(c.stadiumCapacity * 42 + c.trainingGroundLevel * 80000);
}

export function upgradeStadium(state: GameState, costOverride?: number): GameState {
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  if (!canDoGroundWorks(state)) {
    throw new Error("Stand expansion only in summer, winter break, or after the season");
  }
  if (!canExpandStadium(state, club)) {
    throw new Error("Stands are at the capacity ceiling for this club's reputation");
  }
  const cost = costOverride ?? stadiumUpgradeCost(club);
  if (club.balance < cost) throw new Error("Not enough balance to expand the ground");
  const nextCap = club.stadiumCapacity + STADIUM_EXPAND_SEATS;
  return {
    ...state,
    clubs: state.clubs.map((c) =>
      c.id === club.id
        ? clubDefaults({
            ...c,
            stadiumCapacity: nextCap,
            balance: c.balance - cost,
            reputation: c.reputation + 1,
          })
        : c,
    ),
    news: prependNews(state.news, {
        id: `${state.saveId}-std-${state.day}`,
        day: state.day,
        title: "Stands expanded",
        body: `${club.name} added ${STADIUM_EXPAND_SEATS.toLocaleString()} seats. Capacity is now ${nextCap.toLocaleString()}.`,
      }),
    ledger: pushLedger(state, "stadium", -cost, `Stadium expansion +${STADIUM_EXPAND_SEATS}`),
  };
}

export function setTicketPrice(state: GameState, price: number): GameState {
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  if (!canDoGroundWorks(state)) {
    throw new Error("Ticket prices only change in summer, winter break, or after the season");
  }
  const wanted = clamp(Math.round(price), 10, 200);
  const next = clamp(wanted, club.ticketPrice - 15, club.ticketPrice + 15);
  return {
    ...state,
    clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, ticketPrice: next } : c)),
  };
}

export function upgradeTrainingGround(state: GameState, costOverride?: number): GameState {
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  if ((club.trainingGroundLevel ?? 1) >= MAX_TRAINING_LEVEL) throw new Error("Training ground is already maxed");
  if (!canDoGroundWorks(state)) {
    throw new Error("Training upgrades only in summer, winter break, or after the season");
  }
  const cost = costOverride ?? 150000 * (club.trainingGroundLevel ?? 1);
  if (club.balance < cost) throw new Error("Not enough balance for training ground");
  return {
    ...state,
    clubs: state.clubs.map((c) =>
      c.id === club.id
        ? clubDefaults({
            ...c,
            trainingGroundLevel: (club.trainingGroundLevel ?? 1) + 1,
            balance: c.balance - cost,
          })
        : c,
    ),
    news: prependNews(state.news, {
        id: `${state.saveId}-tg-${state.day}`,
        day: state.day,
        title: "Training ground upgraded",
        body: `${club.name} training facilities are now level ${(club.trainingGroundLevel ?? 1) + 1}.`,
      }),
    ledger: pushLedger(state, "stadium", -cost, "Training ground upgrade"),
  };
}

export function signSponsorship(state: GameState, offerKey: string, weeklyIncome?: number, slot?: SponsorSlot): GameState {
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  const offer = findSponsorOffer(state, offerKey);
  if (!offer) throw new Error("Unknown sponsor");
  if (club.reputation < offer.minRep - 12) throw new Error("Reputation too low for this sponsor");
  const already = activeSponsors(state).some((s) => s.name === offer.name);
  if (already) throw new Error("That deal is already running");
  const wanted = slot ?? offerSlot(offer);
  if (slotIsFull(state, wanted)) {
    throw new Error(`Commercial director: the ${SPONSOR_SLOT_LABEL[wanted]} is already sold.`);
  }
  if (sectorIsFull(state, offer.sector)) {
    throw new Error(`Commercial director: ${offer.sector} is full (one live partner per sector).`);
  }
  if (inventoryUsed(state) >= sponsorInventoryMax()) {
    throw new Error(`Commercial director: ${sponsorInventoryMax()} inventory slots are full.`);
  }
  const place = wanted;
  const weekly = weeklyIncome ?? listedWeeklyForSlot(offer, place);
  const objRng = mulberry32(hashString(`${state.saveId}:obj:${offer.key}:${state.day}`));
  const deal: SponsorshipDeal = {
    id: `${state.saveId}-${offer.key}-${state.day}`,
    clubId: state.userClubId,
    name: offer.name,
    weeklyIncome: weekly,
    remainingDays: offer.days,
    isActive: true,
    slot: place,
    sector: offer.sector,
    objectives: generateSponsorObjectives(objRng, weekly),
  };
  return {
    ...state,
    sponsorMarket: (state.sponsorMarket ?? []).filter((s) => s.key !== offerKey),
    sponsorships: [deal, ...(state.sponsorships ?? [])],
    news: prependNews(state.news, {
        id: `${state.saveId}-sp-${offer.key}-${state.day}`,
        day: state.day,
        title: `${offer.name} on the ${SPONSOR_SLOT_LABEL[place]}`,
        body: `${club.name} signed ${offer.name} for the ${SPONSOR_SLOT_LABEL[place]} · ${offer.days} days (${weekly.toLocaleString()}/week).`,
      }),
  };
}

export function startMarketing(state: GameState, campaignId: string, boostOverride?: number, costOverride?: number): GameState {
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  const campaign = findCampaign(state, campaignId);
  if (!campaign) throw new Error("Unknown campaign");
  const cost = costOverride ?? campaign.cost;
  const boost = boostOverride ?? campaign.boostPct;
  if (club.balance < cost) throw new Error("Not enough balance for this campaign");
  if ((club.marketingBoostDays ?? 0) > 0) throw new Error("Promo director: one campaign at a time.");
  return {
    ...state,
    clubs: state.clubs.map((c) =>
      c.id === club.id
        ? clubDefaults({
            ...c,
            balance: c.balance - cost,
            reputation: c.reputation + campaign.rep,
            marketingBoostDays: Math.max(c.marketingBoostDays ?? 0, campaign.days),
            marketingBoostPct: Math.max(c.marketingBoostPct ?? 0, boost),
          })
        : c,
    ),
    news: prependNews(state.news, {
        id: `${state.saveId}-mkt-${campaign.id}-${state.day}`,
        day: state.day,
        title: campaign.name,
        body: `${club.name} launched ${campaign.name} for ${campaign.days} days (+${boost}% attendance).`,
      }),
    ledger: pushLedger(state, "marketing", -cost, campaign.name),
  };
}

export function setNutritionPlan(state: GameState, plan: NutritionPlan): GameState {
  const club = state.clubs.find((c) => c.id === state.userClubId)!;
  const meta = nutritionMeta(plan, state);
  return {
    ...state,
    clubs: state.clubs.map((c) => (c.id === club.id ? clubDefaults({ ...c, nutritionPlan: plan }) : c)),
    news: prependNews(state.news, {
        id: `${state.saveId}-nut-${plan}-${state.day}`,
        day: state.day,
        title: "Kitchen plan updated",
        body: `${club.name} switched to ${meta.label} (${meta.weeklyCost ? `${meta.weeklyCost.toLocaleString()}/week` : "no extra cost"}).`,
      }),
  };
}

export function settlePlayerMove(
  state: GameState,
  playerId: string,
  toClubId: string,
  fee: number,
  opts: {
    ledgerKind: LedgerKind;
    newsTitle: string;
    newsBody: string;
    patch?: Partial<Player>;
    moraleDelta?: number;
  },
): GameState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new Error("Player not found");
  const fromClubId = player.clubId;
  const payer = toClubId === fromClubId ? null : toClubId;
  const payee = fromClubId !== "free-agent" && fromClubId !== toClubId ? fromClubId : null;
  const payerClub = payer ? clubDefaults(state.clubs.find((c) => c.id === payer)!) : null;
  if (payerClub && fee > 0 && payerClub.balance < fee) {
    throw new Error("Not enough balance to complete the transfer");
  }

  let players = state.players.map((p) => {
    if (p.id !== playerId) return p;
    return {
      ...p,
      morale: clamp(p.morale + (opts.moraleDelta ?? 0), 20, 100),
      ...opts.patch,
      clubId: toClubId,
      isStarter: false,
    };
  });
  if (toClubId !== fromClubId) {
    players = assignShirtOnJoin(players, playerId, toClubId);
  }
  const dest = state.clubs.find((c) => c.id === toClubId);
  if (dest) players = applyFormation(players, dest.id, dest.formation);
  const origin = state.clubs.find((c) => c.id === fromClubId);
  if (origin && origin.id !== toClubId) {
    players = applyFormation(players, origin.id, origin.formation);
  }

  return {
    ...state,
    players,
    clubs: state.clubs.map((c) => {
      if (payer && c.id === payer) return { ...c, balance: c.balance - fee };
      if (payee && c.id === payee) return { ...c, balance: c.balance + fee };
      return c;
    }),
    news: prependNews(state.news, {
        id: `${state.saveId}-mv-${state.day}-${playerId}`,
        day: state.day,
        title: opts.newsTitle,
        body: opts.newsBody,
      }),
    ledger: fee
      ? pushLedger(state, opts.ledgerKind, payer === state.userClubId ? -fee : fee, opts.newsBody)
      : state.ledger,
  };
}

export function buyPlayer(state: GameState, playerId: string, feeOverride?: number): GameState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new Error("Player not found");
  if (player.clubId === state.userClubId) throw new Error("Already at your club");
  const squad = state.players.filter((p) => p.clubId === state.userClubId).length;
  if (squad >= SQUAD_MAX) throw new Error(`Sporting director: squad cap is ${SQUAD_MAX}.`);
  const buyer = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  const seller = state.clubs.find((c) => c.id === player.clubId);
  const fee =
    feeOverride ?? (player.clubId === "free-agent" ? Math.round(player.value * 0.65) : Math.round(player.value * 1.05));
  return settlePlayerMove(state, playerId, state.userClubId, fee, {
    ledgerKind: "transfer_in",
    newsTitle: `${player.name} signs`,
    newsBody: `${buyer.name} signed ${player.name} from ${seller?.name ?? "free agency"} for ${fee.toLocaleString()}.`,
    moraleDelta: 6,
    patch: { loanedFromClubId: undefined, loanUntilDay: undefined, ...newSigningContract(player, state.season) },
  });
}

export function sellPlayer(state: GameState, playerId: string): GameState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.clubId !== state.userClubId) throw new Error("Not your player");
  const userStarters = state.players.filter((p) => p.clubId === state.userClubId && !p.injuredDays).length;
  if (userStarters <= 14) throw new Error("Keep at least 14 fit players");
  const fee = Math.round(player.value * 0.85);
  const buyers = state.clubs.filter((c) => c.id !== state.userClubId);
  const buyer = buyers.sort((a, b) => b.reputation - a.reputation)[0];
  if (!buyer) throw new Error("No buyer found");

  let players = state.players.map((p) =>
    p.id === playerId ? { ...p, clubId: buyer.id, isStarter: false } : p,
  );
  players = assignShirtOnJoin(players, playerId, buyer.id);
  const userClub = state.clubs.find((c) => c.id === state.userClubId)!;
  players = applyFormation(players, state.userClubId, userClub.formation);
  players = applyFormation(players, buyer.id, buyer.formation);

  return {
    ...state,
    players,
    clubs: state.clubs.map((c) => {
      if (c.id === state.userClubId) return { ...c, balance: c.balance + fee };
      if (c.id === buyer.id) return { ...c, balance: c.balance - fee };
      return c;
    }),
    news: prependNews(state.news, {
        id: `${state.saveId}-sl-${state.day}-${playerId}`,
        day: state.day,
        title: `${player.name} sold`,
        body: `${player.name} joined ${buyer.name} for ${fee.toLocaleString()}.`,
      }),
    ledger: pushLedger(state, "transfer_out", fee, `${player.name} sold to ${buyer.shortName}`),
  };
}

export function releasePlayer(state: GameState, playerId: string): GameState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.clubId !== state.userClubId) throw new Error("Not your player");
  const squad = state.players.filter((p) => p.clubId === state.userClubId);
  if (squad.length <= 16) throw new Error("Keep at least 16 players on the books");
  const fit = squad.filter((p) => p.injuredDays <= 0 && p.id !== playerId).length;
  if (fit < 14) throw new Error("Keep at least 14 fit players");
  if (player.position === "GK") {
    const otherGk = squad.filter((p) => p.id !== playerId && p.position === "GK").length;
    if (otherGk < 1) throw new Error("You need another goalkeeper first");
  }
  const payout = releaseSettlement(player, state);
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  if (club.balance < payout) throw new Error("Not enough balance to pay the release settlement");

  let players = state.players.map((p) =>
    p.id === playerId
      ? { ...p, clubId: "free-agent", isStarter: false, listedForSale: false, listedAsking: undefined, shirtNumber: 0, contractYears: 0, contractEndSeason: state.season, contractEndDay: state.day, morale: clamp(p.morale - 12, 20, 100) }
      : p,
  );
  players = applyFormation(players, state.userClubId, club.formation);

  return {
    ...state,
    players,
    clubs: state.clubs.map((c) =>
      c.id === state.userClubId ? { ...c, balance: c.balance - payout } : c,
    ),
    news: prependNews(state.news, {
        id: `${state.saveId}-rel-${state.day}-${playerId}`,
        day: state.day,
        title: `${player.name} released`,
        body: `${club.name} cut ${player.name}. Settlement ${payout.toLocaleString()}. He joins the free-agent pool.`,
      }),
    ledger: pushLedger(state, "release", -payout, `${player.name} release settlement`),
  };
}

export function listPlayerForSale(state: GameState, playerId: string, asking?: number): GameState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.clubId !== state.userClubId) throw new Error("Not your player");
  if (player.loanedFromClubId) throw new Error("Cannot list a loanee");
  if (player.listedForSale) return state;
  if (listedPlayers(state).length >= MARKETING_LISTING_MAX) {
    throw new Error(`Promo director: max ${MARKETING_LISTING_MAX} players on the market.`);
  }
  const fee = Math.max(0, Math.round(asking ?? player.value * 1.05));
  return {
    ...state,
    players: state.players.map((p) =>
      p.id === playerId ? { ...p, listedForSale: true, listedAsking: fee } : p,
    ),
    news: prependNews(state.news, {
      id: `${state.saveId}-list-${state.day}-${playerId}`,
      day: state.day,
      title: `${player.name} available`,
      body: `Marketing are shopping ${player.name} at ${fee.toLocaleString()}. Other clubs can bid while the window is open.`,
    }),
  };
}

export function unlistPlayer(state: GameState, playerId: string): GameState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.clubId !== state.userClubId) throw new Error("Not your player");
  if (!player.listedForSale) return state;
  return {
    ...state,
    players: state.players.map((p) =>
      p.id === playerId ? { ...p, listedForSale: false, listedAsking: undefined } : p,
    ),
  };
}

export function transferList(state: GameState, position?: string) {
  return state.players
    .filter((p) => p.clubId !== state.userClubId && (!position || p.position === position))
    .slice()
    .sort((a, b) => overall(b) - overall(a));
}

export function gateFill(club: Club, totalGoals: number): number {
  const c = clubDefaults(club);
  const boost = (c.marketingBoostDays ?? 0) > 0 ? 1 + (c.marketingBoostPct ?? 0) / 100 : 1;
  const fair = fairTicketPrice(c.reputation);
  const priceDrag = clamp(1 - (c.ticketPrice - fair) / 90, 0.55, 1.18);
  return Math.min(0.98, (0.55 + c.reputation / 250 + totalGoals * 0.02) * boost * priceDrag);
}


export {
  canDoGroundWorks,
  canExpandStadium,
  fairTicketPrice,
  MAX_TRAINING_LEVEL,
  STADIUM_EXPAND_SEATS,
  stadiumCapacityCap,
} from "./stadiumPolicy";
