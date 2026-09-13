import { simulateAiClubManagement } from "./clubGrowth";
import {
  findSponsorOffer,
  activeSponsors,
  clubDefaults,
  liveDietMarket,
  liveSponsorMarket,
  nutritionMeta,
  prependNews,
  setNutritionPlan,
  signSponsorship,
  spawnDeskMarkets,
  stadiumUpgradeCost,
  startMarketing,
  upgradeStadium,
  upgradeTrainingGround,
} from "./clubOps";
import { canDoGroundWorks, canExpandStadium, MAX_TRAINING_LEVEL } from "./stadiumPolicy";
import { cheapestPromo, findCampaign, livePromoCatalog, liveSponsorCatalog } from "./commercialGen";
import { applyFormation } from "./tactics";
import { isTransferWindowOpen, processTransferDay } from "./transfers";
import { assignShirtOnJoin } from "./shirtNumbers";
import { SPONSOR_ACTIVE_MAX, adviseProposal, assistantRiskReport, dismissRejectedProposal } from "./staff";
import {
  firstOpenSlot,
  listedWeeklyForSlot,
  offerSlot,
  sectorIsFull,
  SPONSOR_SLOT_LABEL,
  slotIsFull,
} from "./sponsorInventory";
import { clamp, hashString, mulberry32, pick, randInt } from "./rng";
import type { ClubProposal, GameState, NutritionPlan, ProposalKind, SponsorSlot } from "./types";

export function pendingProposals(state: GameState): ClubProposal[] {
  return (state.proposals ?? []).filter((p) => p.status === "pending" || p.status === "counter");
}

function hasOpen(state: GameState, kind: ProposalKind): boolean {
  return pendingProposals(state).some((p) => p.kind === kind);
}

function pushProposal(state: GameState, proposal: ClubProposal, title: string, body: string): GameState {
  return {
    ...state,
    proposals: [proposal, ...(state.proposals ?? [])].slice(0, 40),
    news: prependNews(state.news, { id: proposal.id, day: state.day, title, body }),
  };
}

export function proposeSponsorship(state: GameState, offerKey: string, weeklyAsk?: number, slot?: SponsorSlot): GameState {
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  const offer = findSponsorOffer(state, offerKey);
  if (!offer) throw new Error("Unknown sponsor");
  if (club.reputation < offer.minRep - 12) throw new Error("Reputation is too far below this brand");
  if (activeSponsors(state).some((s) => s.name === offer.name)) throw new Error("That deal is already running");
  if (sectorIsFull(state, offer.sector)) {
    throw new Error(`Commercial director: ${offer.sector} is full (one live partner per sector).`);
  }
  const place = firstOpenSlot(state, slot ?? offerSlot(offer));
  if (!place) {
    throw new Error(`Commercial director: ${SPONSOR_ACTIVE_MAX} inventory slots are full.`);
  }
  if (slot && slotIsFull(state, slot)) {
    throw new Error(`Commercial director: the ${SPONSOR_SLOT_LABEL[slot]} is already sold.`);
  }
  if (hasOpen(state, "sponsor")) throw new Error("A sponsorship proposal is already on the table");
  const ask = weeklyAsk ?? listedWeeklyForSlot(offer, place);
  const wait = 1 + (ask > listedWeeklyForSlot(offer, place) ? 1 : 0) + (club.reputation < offer.minRep ? 1 : 0);
  const proposal: ClubProposal = {
    id: `${state.saveId}-pr-sp-${state.day}-${offerKey}`,
    kind: "sponsor",
    status: "pending",
    submittedDay: state.day,
    resolveOnDay: state.day + wait,
    title: `${offer.name} · ${SPONSOR_SLOT_LABEL[place]}`,
    note: `Asked ${ask.toLocaleString()}/wk for the ${SPONSOR_SLOT_LABEL[place]} (${offer.days} days).`,
    offerKey,
    weeklyIncome: ask,
    durationDays: offer.days,
    sponsorSlot: place,
    sponsorSector: offer.sector,
  };
  return pushProposal(
    state,
    proposal,
    `Proposal sent: ${offer.name}`,
    `Commercials tabled ${ask.toLocaleString()}/wk. Expect a reply around day ${proposal.resolveOnDay}.`,
  );
}

export function proposeStadium(state: GameState): GameState {
  if (hasOpen(state, "stadium")) throw new Error("Stadium proposal already with the board");
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  if (!canDoGroundWorks(state)) {
    throw new Error("Stand expansion only in summer, winter break, or after the season");
  }
  if (!canExpandStadium(state, club)) {
    throw new Error("Stands are at the capacity ceiling for this club's reputation");
  }
  const cost = stadiumUpgradeCost(club);
  if (club.balance < cost * 0.6) throw new Error("Board will not even table this — cash is too thin");
  const proposal: ClubProposal = {
    id: `${state.saveId}-pr-std-${state.day}`,
    kind: "stadium",
    status: "pending",
    submittedDay: state.day,
    resolveOnDay: state.day + 2,
    title: "Stand expansion",
    note: `Request +2,000 seats for ${cost.toLocaleString()}.`,
    cost,
  };
  return pushProposal(state, proposal, "Board: stadium paper filed", `Vote expected day ${proposal.resolveOnDay}.`);
}

export function proposeTraining(state: GameState): GameState {
  if (hasOpen(state, "training")) throw new Error("Training-ground proposal already pending");
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  if ((club.trainingGroundLevel ?? 1) >= MAX_TRAINING_LEVEL) throw new Error("Training ground is already maxed");
  if (!canDoGroundWorks(state)) {
    throw new Error("Training upgrades only in summer, winter break, or after the season");
  }
  const cost = 150000 * (club.trainingGroundLevel ?? 1);
  const proposal: ClubProposal = {
    id: `${state.saveId}-pr-tg-${state.day}`,
    kind: "training",
    status: "pending",
    submittedDay: state.day,
    resolveOnDay: state.day + 2,
    title: "Training ground upgrade",
    note: `Level ${(club.trainingGroundLevel ?? 1) + 1} for ${cost.toLocaleString()}.`,
    cost,
  };
  return pushProposal(state, proposal, "Board: training paper filed", `Decision due day ${proposal.resolveOnDay}.`);
}

export function proposeMarketing(state: GameState, campaignId: string): GameState {
  if (hasOpen(state, "marketing")) throw new Error("A campaign pitch is already out");
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  const campaign = findCampaign(state, campaignId);
  if (!campaign) throw new Error("Unknown campaign");
  if (club.balance < campaign.cost) throw new Error("Not enough balance to pitch this campaign");
  if ((club.marketingBoostDays ?? 0) > 0) throw new Error("Promo director: one campaign at a time.");
  const proposal: ClubProposal = {
    id: `${state.saveId}-pr-mkt-${state.day}-${campaignId}`,
    kind: "marketing",
    status: "pending",
    submittedDay: state.day,
    resolveOnDay: state.day + 2,
    title: campaign.name,
    note: `Agency pitch · ${campaign.cost.toLocaleString()} · +${campaign.boostPct}%`,
    campaignId,
    cost: campaign.cost,
    boostPct: campaign.boostPct,
  };
  return pushProposal(state, proposal, `Agency briefing: ${campaign.name}`, `They come back day ${proposal.resolveOnDay}.`);
}

export function proposeNutrition(state: GameState, plan: NutritionPlan): GameState {
  if (hasOpen(state, "nutrition")) throw new Error("Kitchen change already with medical");
  if (!liveDietMarket(state).some((d) => d.id === plan)) throw new Error("That kitchen is not consulting this week");
  const meta = nutritionMeta(plan, state);
  const proposal: ClubProposal = {
    id: `${state.saveId}-pr-nut-${state.day}-${plan}`,
    kind: "nutrition",
    status: "pending",
    submittedDay: state.day,
    resolveOnDay: state.day + 2,
    title: meta.label,
    note: `Switch kitchen to ${meta.label}.`,
    nutritionPlan: plan,
    cost: meta.weeklyCost,
  };
  return pushProposal(state, proposal, "Medical: diet consult", `Staff reply day ${proposal.resolveOnDay}.`);
}

function applySponsorDeal(state: GameState, weekly: number, offerKey: string, slot?: SponsorSlot): GameState {
  return signSponsorship(state, offerKey, weekly, slot);
}

export function incomingOffers(state: GameState, kind?: ProposalKind): ClubProposal[] {
  return pendingProposals(state).filter((p) => p.incoming && (!kind || p.kind === kind));
}

export function offerIncomingSponsorship(state: GameState, offerKey: string, weeklyAsk?: number, daysOpen = 12, slot?: SponsorSlot): GameState {
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  const offer = findSponsorOffer(state, offerKey);
  if (!offer) throw new Error("Unknown sponsor");
  if (activeSponsors(state).some((s) => s.name === offer.name)) throw new Error("That deal is already running");
  if (sectorIsFull(state, offer.sector)) {
    throw new Error(`Commercial director: ${offer.sector} is full (one live partner per sector).`);
  }
  const place = firstOpenSlot(state, slot ?? offerSlot(offer));
  if (!place) {
    throw new Error(`Commercial director: ${SPONSOR_ACTIVE_MAX} inventory slots are full.`);
  }
  if (hasOpen(state, "sponsor")) throw new Error("A sponsorship file is already on the table");
  const weekly = weeklyAsk ?? listedWeeklyForSlot(offer, place);
  const proposal: ClubProposal = {
    id: `${state.saveId}-in-sp-${state.day}-${offerKey}`,
    kind: "sponsor",
    status: "pending",
    incoming: true,
    submittedDay: state.day,
    resolveOnDay: state.day + daysOpen,
    title: `${offer.name} want the ${SPONSOR_SLOT_LABEL[place]}`,
    note: `They table ${weekly.toLocaleString()}/wk on the ${SPONSOR_SLOT_LABEL[place]} for ${offer.days} days.`,
    offerKey,
    weeklyIncome: weekly,
    durationDays: offer.days,
    sponsorSlot: place,
    sponsorSector: offer.sector,
  };
  return pushProposal(
    state,
    proposal,
    `${offer.name} called`,
    `${club.shortName}: ${weekly.toLocaleString()}/wk on the table until day ${proposal.resolveOnDay}.`,
  );
}

export function offerIncomingMarketing(
  state: GameState,
  campaignId: string,
  costOverride?: number,
  boostOverride?: number,
  daysOpen = 10,
): GameState {
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  const campaign = findCampaign(state, campaignId);
  if (!campaign) throw new Error("Unknown campaign");
  if (hasOpen(state, "marketing")) throw new Error("An agency pitch is already on the table");
  if ((club.marketingBoostDays ?? 0) > 0) throw new Error("Promo director: one campaign at a time.");
  const cost = costOverride ?? campaign.cost;
  const boost = boostOverride ?? campaign.boostPct;
  const proposal: ClubProposal = {
    id: `${state.saveId}-in-mkt-${state.day}-${campaignId}`,
    kind: "marketing",
    status: "pending",
    incoming: true,
    submittedDay: state.day,
    resolveOnDay: state.day + daysOpen,
    title: `${campaign.name} pitch`,
    note: `Agency offers the slot at ${cost.toLocaleString()} · +${boost}% fill for ${campaign.days} days.`,
    campaignId,
    cost,
    boostPct: boost,
  };
  return pushProposal(
    state,
    proposal,
    `Agency inbound: ${campaign.name}`,
    `${club.shortName}: accept, reject, or re-cut the fee before day ${proposal.resolveOnDay}.`,
  );
}

export function spawnIncomingCommercials(state: GameState, day = state.day): GameState {
  const rng = mulberry32(hashString(`${state.saveId}:in-comm:${day}`));
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  let next = { ...state, day };

  if (!hasOpen(next, "sponsor") && activeSponsors(next).length < SPONSOR_ACTIVE_MAX) {
    const taken = new Set(activeSponsors(next).map((s) => s.name));
    const pool = liveSponsorMarket(next).filter(
      (s) => !taken.has(s.name) && !sectorIsFull(next, s.sector) && club.reputation >= s.minRep - 16,
    );
    const fallback = liveSponsorCatalog(next).filter((s) => !taken.has(s.name) && !sectorIsFull(next, s.sector) && club.reputation >= s.minRep - 16);
    const pickFrom = pool.length ? pool : fallback;
    if (pickFrom.length) {
      const brand = pick(rng, pickFrom);
      const weekly = Math.round(brand.weeklyIncome * (0.88 + rng() * 0.24));
      next = offerIncomingSponsorship(next, brand.key, weekly, randInt(rng, 8, 14));
    }
  }

  if (!hasOpen(next, "marketing") && (club.marketingBoostDays ?? 0) <= 0) {
    const ads = livePromoCatalog(next);
    const campaign = ads.length ? pick(rng, ads) : cheapestPromo(next);
    if (club.balance >= campaign.cost * 0.45) {
      const cost = Math.round(campaign.cost * (0.88 + rng() * 0.28));
      const boost = campaign.boostPct + randInt(rng, -2, 4);
      next = offerIncomingMarketing(next, campaign.id, cost, boost, randInt(rng, 7, 12));
    }
  }

  return next;
}

export function primeCommercialInbox(state: GameState): GameState {
  let next = state;
  const brands = liveSponsorMarket(next).filter((s) => !sectorIsFull(next, s.sector));
  if (brands.length && !hasOpen(next, "sponsor") && activeSponsors(next).length < SPONSOR_ACTIVE_MAX) {
    const brand = brands[1] ?? brands[0]!;
    next = offerIncomingSponsorship(next, brand.key, brand.weeklyIncome, 12);
  }
  const club = clubDefaults(next.clubs.find((c) => c.id === next.userClubId)!);
  const ads = livePromoCatalog(next);
  const cheap = ads[0] ?? cheapestPromo(next);
  if (!hasOpen(next, "marketing") && (club.marketingBoostDays ?? 0) <= 0 && club.balance >= cheap.cost * 0.5) {
    const campaign = cheap;
    next = offerIncomingMarketing(next, campaign.id, campaign.cost, campaign.boostPct, 10);
  }
  return next;
}

function applyIncomingOrCounter(state: GameState, proposal: ClubProposal): GameState {
  if (proposal.kind === "sponsor" && proposal.offerKey) {
    const weekly =
      proposal.status === "counter" ? (proposal.counterWeekly ?? proposal.weeklyIncome ?? 0) : (proposal.weeklyIncome ?? 0);
    return applySponsorDeal(state, weekly, proposal.offerKey, proposal.sponsorSlot);
  }
  if (proposal.kind === "stadium") {
    return upgradeStadium(state, proposal.status === "counter" ? proposal.counterCost ?? proposal.cost : proposal.cost);
  }
  if (proposal.kind === "training") {
    return upgradeTrainingGround(state, proposal.status === "counter" ? proposal.counterCost ?? proposal.cost : proposal.cost);
  }
  if (proposal.kind === "marketing" && proposal.campaignId) {
    const cost = proposal.status === "counter" ? (proposal.counterCost ?? proposal.cost) : proposal.cost;
    return startMarketing(state, proposal.campaignId, proposal.boostPct, cost);
  }
  if (proposal.kind === "nutrition" && proposal.nutritionPlan) {
    return setNutritionPlan(state, proposal.nutritionPlan);
  }
  throw new Error("Nothing to apply");
}

export function acceptProposal(state: GameState, proposalId: string): GameState {
  const proposal = (state.proposals ?? []).find((p) => p.id === proposalId);
  if (!proposal) throw new Error("Proposal not found");
  const incomingPending = Boolean(proposal.incoming && proposal.status === "pending");
  if (!incomingPending && proposal.status !== "counter") throw new Error("Nothing to accept");
  const next = applyIncomingOrCounter(state, proposal);
  const label = incomingPending ? "You took the inbound offer." : "You took the counter-offer.";
  return {
    ...next,
    proposals: (next.proposals ?? []).map((p) =>
      p.id === proposalId ? { ...p, status: "approved" as const, note: `${p.note} · Accepted.` } : p,
    ),
    news: prependNews(next.news, {
        id: `${state.saveId}-acc-${proposalId}`,
        day: state.day,
        title: `Accepted: ${proposal.title}`,
        body: label,
      }),
  };
}

export function acceptCounter(state: GameState, proposalId: string): GameState {
  return acceptProposal(state, proposalId);
}

export function renegotiateProposal(
  state: GameState,
  proposalId: string,
  ask: { weeklyIncome?: number; cost?: number },
): GameState {
  const proposal = (state.proposals ?? []).find((p) => p.id === proposalId);
  if (!proposal) throw new Error("Proposal not found");
  if (proposal.status !== "pending" && proposal.status !== "counter") throw new Error("Nothing to re-cut");
  if (!proposal.incoming) throw new Error("Wait for their reply before re-cutting");
  if (proposal.kind !== "sponsor" && proposal.kind !== "marketing") {
    throw new Error("That file is not a commercial negotiation");
  }

  const rng = mulberry32(hashString(`${state.saveId}:reneg:${proposal.id}:${state.day}:${ask.weeklyIncome ?? 0}:${ask.cost ?? 0}`));
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);

  if (proposal.kind === "sponsor" && proposal.offerKey) {
    const offer = findSponsorOffer(state, proposal.offerKey);
    if (!offer) throw new Error("Unknown sponsor");
    const listed = offer.weeklyIncome;
    const their = proposal.status === "counter" ? (proposal.counterWeekly ?? proposal.weeklyIncome ?? listed) : (proposal.weeklyIncome ?? listed);
    const want = Math.round(ask.weeklyIncome ?? their);
    if (want <= their) return acceptProposal(state, proposalId);
    const greed = want / Math.max(1, listed);
    const chance = clamp(0.52 + (club.reputation - offer.minRep) / 90 - (greed - 1) * 0.85, 0.08, 0.88);
    const roll = rng();
    if (roll < chance) {
      const signed = applySponsorDeal(state, want, proposal.offerKey, proposal.sponsorSlot);
      return {
        ...signed,
        proposals: (signed.proposals ?? []).map((p) =>
          p.id === proposalId
            ? { ...p, status: "approved" as const, weeklyIncome: want, note: `${p.note} · They met ${want.toLocaleString()}/wk.` }
            : p,
        ),
        news: prependNews(signed.news, {
            id: `${state.saveId}-reneg-ok-${proposalId}`,
            day: state.day,
            title: `${offer.name} met your number`,
            body: `Re-cut agreed at ${want.toLocaleString()}/wk.`,
          }),
      };
    }
    if (roll < chance + 0.36) {
      const counterWeekly = Math.round((their + want) / 2);
      return {
        ...state,
        proposals: (state.proposals ?? []).map((p) =>
          p.id === proposalId
            ? {
                ...p,
                status: "counter" as const,
                counterWeekly,
                note: `${offer.name} will not go to ${want.toLocaleString()}/wk. They sit at ${counterWeekly.toLocaleString()}/wk.`,
              }
            : p,
        ),
        news: prependNews(state.news, {
            id: `${state.saveId}-reneg-cnt-${proposalId}`,
            day: state.day,
            title: `${offer.name} counter`,
            body: `They come back at ${counterWeekly.toLocaleString()}/wk.`,
          }),
      };
    }
    return declineProposal({
      ...state,
      proposals: (state.proposals ?? []).map((p) =>
        p.id === proposalId ? { ...p, note: `${p.note} · They walked from ${want.toLocaleString()}/wk.` } : p,
      ),
    }, proposalId);
  }

  if (!proposal.campaignId) throw new Error("Unknown campaign");
  const campaign = findCampaign(state, proposal.campaignId);
  if (!campaign) throw new Error("Unknown campaign");
  const their = proposal.status === "counter" ? (proposal.counterCost ?? proposal.cost ?? campaign.cost) : (proposal.cost ?? campaign.cost);
  const want = Math.round(ask.cost ?? their);
  if (want >= their) return acceptProposal(state, proposalId);
  const cheap = want / Math.max(1, campaign.cost);
  const chance = clamp(0.48 - (1 - cheap) * 0.95, 0.08, 0.82);
  const roll = rng();
  if (roll < chance) {
    const live = startMarketing(state, campaign.id, proposal.boostPct, want);
    return {
      ...live,
      proposals: (live.proposals ?? []).map((p) =>
        p.id === proposalId
          ? { ...p, status: "approved" as const, cost: want, note: `${p.note} · Agency took ${want.toLocaleString()}.` }
          : p,
      ),
      news: prependNews(live.news, {
          id: `${state.saveId}-reneg-ok-${proposalId}`,
          day: state.day,
          title: `${campaign.name} re-cut`,
          body: `They run the slot at ${want.toLocaleString()}.`,
        }),
    };
  }
  if (roll < chance + 0.34) {
    const counterCost = Math.round((their + want) / 2);
    return {
      ...state,
      proposals: (state.proposals ?? []).map((p) =>
        p.id === proposalId
          ? {
              ...p,
              status: "counter" as const,
              counterCost,
              note: `Agency will not drop to ${want.toLocaleString()}. Floor ${counterCost.toLocaleString()}.`,
            }
          : p,
      ),
      news: prependNews(state.news, {
          id: `${state.saveId}-reneg-cnt-${proposalId}`,
          day: state.day,
          title: `${campaign.name} counter`,
          body: `They sit at ${counterCost.toLocaleString()}.`,
        }),
    };
  }
  return declineProposal({
    ...state,
    proposals: (state.proposals ?? []).map((p) =>
      p.id === proposalId ? { ...p, note: `${p.note} · Agency walked from ${want.toLocaleString()}.` } : p,
    ),
  }, proposalId);
}

export function declineProposal(state: GameState, proposalId: string): GameState {
  const proposal = (state.proposals ?? []).find((p) => p.id === proposalId);
  if (!proposal) throw new Error("Proposal not found");
  if (proposal.status !== "pending" && proposal.status !== "counter") throw new Error("Nothing to decline");
  return {
    ...state,
    proposals: (state.proposals ?? []).map((p) =>
      p.id === proposalId ? { ...p, status: "rejected" as const, note: `${p.note} · Walked away.` } : p,
    ),
    news: prependNews(state.news, {
        id: `${state.saveId}-dec-${proposalId}`,
        day: state.day,
        title: `Withdrawn: ${proposal.title}`,
        body: "Talks ended without a deal.",
      }),
  };
}

function resolveOne(state: GameState, proposal: ClubProposal, rng: () => number): GameState {
  const club = clubDefaults(state.clubs.find((c) => c.id === state.userClubId)!);
  let status: ClubProposal["status"] = "approved";
  let note = proposal.note;
  let next = state;
  let counterWeekly = proposal.counterWeekly;
  let counterCost = proposal.counterCost;
  let boostPct = proposal.boostPct;

  if (proposal.kind === "stadium" || proposal.kind === "training" || proposal.kind === "nutrition") {
    const paper = adviseProposal(state, proposal);
    const report = assistantRiskReport(state, paper);
    if (report.verdict === "veto") {
      const rejected = {
        ...state,
        proposals: (state.proposals ?? []).map((p) =>
          p.id === proposal.id ? { ...p, status: "rejected" as const, note: "Department meeting vetoed the paper." } : p,
        ),
        news: prependNews(state.news, {
          id: `${state.saveId}-rsv-${proposal.id}`,
          day: state.day,
          title: `Rejected: ${proposal.title}`,
          body: "Related desks sat. A veto killed the paper.",
        }),
      };
      return dismissRejectedProposal(rejected, proposal);
    }
  }

  if (proposal.kind === "sponsor" && proposal.offerKey) {
    const offer = findSponsorOffer(state, proposal.offerKey);
    if (!offer) {
      status = "rejected";
      note = "That brand is no longer taking meetings.";
    } else {
    const greed = (proposal.weeklyIncome ?? offer.weeklyIncome) / offer.weeklyIncome;
    const chance = clamp(0.4 + (club.reputation - offer.minRep) / 70 - (greed - 1) * 0.55, 0.08, 0.9);
    const roll = rng();
    if (roll < chance) {
      next = applySponsorDeal(next, proposal.weeklyIncome ?? offer.weeklyIncome, proposal.offerKey, proposal.sponsorSlot);
      note = `${offer.name} approved at ${(proposal.weeklyIncome ?? offer.weeklyIncome).toLocaleString()}/wk.`;
    } else if (roll < chance + 0.38) {
      status = "counter";
      counterWeekly = Math.round(offer.weeklyIncome * (0.8 + rng() * 0.12));
      note = `${offer.name} counters at ${counterWeekly.toLocaleString()}/wk.`;
    } else {
      status = "rejected";
      note = `${offer.name} walked. They want a bigger club or a smaller ask.`;
    }
    }
  } else if (proposal.kind === "stadium") {
    const cost = proposal.cost ?? stadiumUpgradeCost(club);
    const strain = cost / Math.max(1, club.balance);
    const chance = clamp(0.7 - strain * 0.55, 0.15, 0.88);
    const roll = rng();
    if (roll < chance) {
      next = upgradeStadium(next, cost);
      note = "Board approved the expansion.";
    } else if (roll < chance + 0.35) {
      status = "counter";
      counterCost = Math.round(cost * 1.12);
      note = `Board okays it if you cover overruns (${counterCost.toLocaleString()}).`;
    } else {
      status = "rejected";
      note = "Board blocked the expansion this window.";
    }
  } else if (proposal.kind === "training") {
    const cost = proposal.cost ?? 150000 * (club.trainingGroundLevel ?? 1);
    const chance = clamp(0.65 - cost / Math.max(1, club.balance) * 0.5, 0.18, 0.85);
    const roll = rng();
    if (roll < chance) {
      next = upgradeTrainingGround(next, cost);
      note = "Training upgrade approved.";
    } else if (roll < chance + 0.3) {
      status = "counter";
      counterCost = Math.round(cost * 1.1);
      note = `Contractors want ${counterCost.toLocaleString()} or no dig.`;
    } else {
      status = "rejected";
      note = "Board delayed the training project.";
    }
  } else if (proposal.kind === "marketing" && proposal.campaignId) {
    const campaign = findCampaign(next, proposal.campaignId)!;
    const roll = rng();
    if (roll < 0.7) {
      boostPct = campaign.boostPct + randInt(rng, -3, 4);
      next = startMarketing(next, proposal.campaignId, boostPct, campaign.cost);
      note = `Campaign live. Agency delivered +${boostPct}% fill.`;
    } else if (roll < 0.88) {
      status = "counter";
      counterCost = Math.round(campaign.cost * 1.15);
      boostPct = campaign.boostPct + 3;
      note = `Agency can hit +${boostPct}% if you pay ${counterCost.toLocaleString()}.`;
    } else {
      status = "rejected";
      note = "Broadcaster slot fell through. Pitch again later.";
    }
  } else if (proposal.kind === "nutrition" && proposal.nutritionPlan) {
    const meta = nutritionMeta(proposal.nutritionPlan, next);
    const roll = rng();
    if (roll < 0.82) {
      next = setNutritionPlan(next, proposal.nutritionPlan);
      const delta = proposal.nutritionPlan === "standard" ? -1 : 2;
      next = {
        ...next,
        players: next.players.map((p) =>
          p.clubId === next.userClubId ? { ...p, morale: clamp(p.morale + delta, 20, 100) } : p,
        ),
      };
      note = `Kitchen switched to ${meta.label}. Dressing room ${delta >= 0 ? "likes" : "shrugs at"} it.`;
    } else {
      status = "rejected";
      note = "Medical staff want more data before changing the menu.";
    }
  }

  const packed = {
    ...next,
    proposals: (next.proposals ?? []).map((p) =>
      p.id === proposal.id ? { ...p, status, note, counterWeekly, counterCost, boostPct } : p,
    ),
    news: prependNews(next.news, {
        id: `${state.saveId}-rsv-${proposal.id}`,
        day: state.day,
        title: `${status === "approved" ? "Approved" : status === "counter" ? "Counter-offer" : "Rejected"}: ${proposal.title}`,
        body: note,
      }),
  };
  if (status === "rejected") return dismissRejectedProposal(packed, proposal);
  return packed;
}

export function resolveDueProposals(state: GameState, day: number): GameState {
  const due = (state.proposals ?? []).filter((p) => p.status === "pending" && p.resolveOnDay <= day);
  let next = state;
  for (const proposal of due) {
    if (proposal.incoming) {
      next = {
        ...next,
        proposals: (next.proposals ?? []).map((p) =>
          p.id === proposal.id
            ? { ...p, status: "rejected" as const, note: `${p.note} · Offer lapsed.` }
            : p,
        ),
        news: prependNews(next.news, {
            id: `${state.saveId}-lapse-${proposal.id}`,
            day,
            title: `Lapsed: ${proposal.title}`,
            body: "They moved on — you left the inbound file too long.",
          }),
      };
      continue;
    }
    const rng = mulberry32(hashString(`${state.saveId}:prop:${proposal.id}:${day}`));
    next = resolveOne({ ...next, day }, proposal, rng);
  }
  return next;
}

export function simulateWorldDay(state: GameState, day: number): GameState {
  let next = resolveDueProposals(state, day);
  if ((next.lastWorldDay ?? 0) >= day) return { ...next, lastWorldDay: day };

  const rng = mulberry32(hashString(`${next.saveId}:world:${day}`));
  let news = next.news;
  let players = next.players;
  let clubs = next.clubs;

  if (rng() < 0.2) {
    const pool = players.filter((p) => p.clubId !== next.userClubId && p.clubId !== "free-agent" && p.injuredDays <= 0);
    if (pool.length) {
      const victim = pick(rng, pool);
      const days = randInt(rng, 5, 18);
      const club = clubs.find((c) => c.id === victim.clubId);
      players = players.map((p) => (p.id === victim.id ? { ...p, injuredDays: days } : p));
      news = prependNews(news, {
          id: `${next.saveId}-world-${day}-inj`,
          day,
          title: `${club?.shortName ?? "Rival"} injury`,
          body: `${victim.name} is out for ${days} days (${victim.position}).`,
        });
    }
  }

  if (isTransferWindowOpen({ ...next, day }) && rng() < 0.12) {
    const sellers = clubs.filter((c) => c.id !== next.userClubId);
    const from = pick(rng, sellers);
    const to = pick(rng, sellers.filter((c) => c.id !== from.id));
    const movable = players.filter((p) => p.clubId === from.id && !p.isStarter && p.injuredDays <= 0);
    if (to && movable.length) {
      const pawn = pick(rng, movable);
      const fee = Math.round(pawn.value * (0.7 + rng() * 0.3));
      players = players.map((p) => (p.id === pawn.id ? { ...p, clubId: to.id, isStarter: false } : p));
      players = assignShirtOnJoin(players, pawn.id, to.id);
      players = applyFormation(players, from.id, from.formation);
      players = applyFormation(players, to.id, to.formation);
      clubs = clubs.map((c) => {
        if (c.id === from.id) return { ...c, balance: c.balance + fee };
        if (c.id === to.id) return { ...c, balance: c.balance - fee };
        return c;
      });
      news = prependNews(news, {
          id: `${next.saveId}-world-${day}-tr`,
          day,
          title: `${pawn.name} to ${to.shortName}`,
          body: `${from.name} sold ${pawn.name} to ${to.name} for ${fee.toLocaleString()}.`,
        });
    }
  }

  if (rng() < 0.4) {
    const rival = pick(rng, clubs.filter((c) => c.id !== next.userClubId));
    const rumor = pick(rng, [
      `${rival.name} are shopping a winger before the next matchday.`,
      `Whispers that ${rival.shortName} want a new commercial partner.`,
      `${rival.name}'s keeper coach is unhappy with shot-stopping.`,
      `Fans at ${rival.name} want a more attacking shape.`,
      `${rival.shortName} training was closed to the press today.`,
    ]);
    news = prependNews(news, {
        id: `${next.saveId}-world-${day}-rum`,
        day,
        title: "Around the league",
        body: rumor,
      });
  }

  const afterMarket = processTransferDay(
    {
      ...next,
      players,
      clubs,
      news: news.slice(0, 40),
      lastWorldDay: day,
    },
    day,
  );
  return simulateAiClubManagement(spawnIncomingCommercials(spawnDeskMarkets(afterMarket, day), day), day);
}
