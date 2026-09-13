import { hashString, mulberry32, pick } from "./rng";
import { displayOvr, overall } from "./ratings";
import {
  fairWeeklyForSlot,
  firstOpenSlot,
  inventoryUsed,
  openSlots,
  sectorIsFull,
  SPONSOR_SLOT_LABEL,
  sponsorInventoryMax,
} from "./sponsorInventory";
import { listedPlayers, MARKETING_LISTING_MAX, remainingContractYears } from "./contracts";
import { merchBoard, merchSeasonTotal } from "./merch";
import { cheapestPromo } from "./commercialGen";
import { kitchenCoversOffer, nutritionMeta, pickKitchenForNeed } from "./dietGen";
import {
  canDoGroundWorks,
  canExpandStadium,
  fairTicketPrice,
  MAX_TRAINING_LEVEL,
  stadiumCapacityCap,
} from "./stadiumPolicy";
import { clubXi, formationSlots, tacticsOf } from "./tactics";
import type {
  AdviceAction,
  AssistantRiskReport,
  AssistantRuling,
  AssistantVerdict,
  ClubProposal,
  DeskUsage,
  Formation,
  GameState,
  Mentality,
  NutritionPlan,
  Player,
  Position,
  Pressing,
  RiskAngle,
  SponsorSlot,
  StaffAdvice,
  StaffCandidate,
  StaffDesk,
  StaffMember,
  Tempo,
  TransferDeal,
  Width,
} from "./types";

export const SPONSOR_ACTIVE_MAX = sponsorInventoryMax();
export const MARKETING_ACTIVE_MAX = 1;
export const TRANSFER_OPEN_MAX = 3;
export const SQUAD_MAX = 28;
export const SUMMER_SIGNING_MAX = 6;
export const WINTER_SIGNING_MAX = 3;

const STAFF_FIRST = [
  "Sari", "Reza", "Maya", "Dedi", "Lina", "Agus", "Budi", "Nina", "Raka", "Tariq",
  "Intan", "Yoga", "Dewi", "Farhan", "Putri", "Gilang", "Ayu", "Hendra", "Citra", "Bayu",
  "Fajar", "Nadia", "Irwan", "Sinta", "Dimas", "Rina", "Eko", "Wulan", "Arief", "Mega",
  "Taufik", "Kirana", "Bagus", "Salma", "Yusuf", "Anisa", "Rendi", "Fitri", "Joko", "Vina",
];
const STAFF_LAST = [
  "Wibowo", "Hartono", "Kusnadi", "Pratama", "Hartati", "Wijaya", "Santoso", "Halim",
  "Putri", "Siregar", "Nasution", "Gunawan", "Mahendra", "Kurniawan", "Tan", "Lim",
  "Saputra", "Utami", "Rahman", "Susanto", "Permata", "Anggraini", "Hakim", "Syahputra",
];

const TITLES: Record<StaffDesk, string> = {
  sponsor: "Commercial director",
  marketing: "Promo director",
  transfer: "Sporting director",
  stadium: "Facilities director",
  nutrition: "Head of medical",
  match: "Match analyst",
  players: "Player consultant",
  finance: "Finance consultant",
  assistant: "Gaffer's assistant",
};

export const STAFF_DESKS: StaffDesk[] = ["assistant", "sponsor", "marketing", "transfer", "stadium", "nutrition", "match", "players", "finance"];
/** Candidates offered per desk each day on the staff market. */
export const STAFF_MARKET_PER_DESK = 10;

const DESK_WAGE: Record<StaffDesk, number> = {
  assistant: 9000,
  finance: 11000,
  sponsor: 10000,
  marketing: 8500,
  transfer: 12000,
  stadium: 8000,
  nutrition: 9500,
  match: 7500,
  players: 10000,
};

function staffWageFor(desk: StaffDesk, rng?: () => number): number {
  const base = DESK_WAGE[desk];
  if (!rng) return base;
  const factor = 0.85 + rng() * 0.3;
  return Math.max(1000, Math.round((base * factor) / 500) * 500);
}

function makeStaffPerson(rng: () => number, saveId: string, desk: StaffDesk, hiredDay: number, tag: string): StaffMember {
  return {
    id: `${saveId}-staff-${desk}-${tag}`,
    desk,
    name: `${pick(rng, STAFF_FIRST)} ${pick(rng, STAFF_LAST)}`,
    title: TITLES[desk],
    wage: staffWageFor(desk, rng),
    hiredDay,
  };
}

function patchStaff(member: StaffMember): StaffMember {
  return {
    ...member,
    title: member.title || TITLES[member.desk],
    wage: member.wage && member.wage > 0 ? member.wage : staffWageFor(member.desk),
    hiredDay: member.hiredDay ?? 1,
  };
}

export function vacantStaff(desk: StaffDesk): StaffMember {
  return { id: `vacant-${desk}`, desk, name: "Vacant", title: TITLES[desk], wage: 0 };
}

export function hiredOf(state: GameState, desk: StaffDesk): StaffMember | undefined {
  return (state.staff ?? []).map(patchStaff).find((s) => s.desk === desk);
}

export function isDeskHired(state: GameState, desk: StaffDesk): boolean {
  return Boolean(hiredOf(state, desk));
}

export function seedStaff(saveId: string): StaffMember[] {
  const rng = mulberry32(hashString(`${saveId}:staff`));
  return STAFF_DESKS.map((desk, i) => makeStaffPerson(rng, saveId, desk, 1, String(i)));
}

export function seedStaffMarket(saveId: string, day: number, takenNames: string[] = []): StaffCandidate[] {
  const rng = mulberry32(hashString(`${saveId}:staff-market:${day}`));
  const taken = new Set(takenNames);
  const market: StaffCandidate[] = [];
  for (const desk of STAFF_DESKS) {
    for (let n = 0; n < STAFF_MARKET_PER_DESK; n += 1) {
      let person = makeStaffPerson(rng, saveId, desk, day, `m${day}-${n}`);
      let guard = 0;
      while (taken.has(person.name) && guard < 24) {
        person = makeStaffPerson(rng, saveId, desk, day, `m${day}-${n}-${guard}`);
        guard += 1;
      }
      taken.add(person.name);
      market.push({
        id: `${saveId}-cand-${desk}-${day}-${n}`,
        desk,
        name: person.name,
        title: person.title,
        wage: person.wage ?? staffWageFor(desk, rng),
      });
    }
  }
  return market;
}

export function refreshStaffMarket(state: GameState): StaffCandidate[] {
  const names = (state.staff ?? []).map((s) => s.name);
  return seedStaffMarket(state.saveId, state.day, names);
}

export function staffWageBill(state: GameState): number {
  return (state.staff ?? []).reduce((sum, s) => sum + (patchStaff(s).wage ?? 0), 0);
}

export function staffOf(state: GameState, desk: StaffDesk): StaffMember {
  return hiredOf(state, desk) ?? vacantStaff(desk);
}

export function hydrateStaff(state: GameState): StaffMember[] {
  const raw = state.staff ?? [];
  if (!raw.length) return seedStaff(state.saveId);
  const have = raw.map(patchStaff);
  if (!have.some((s) => s.desk === "assistant")) {
    const rng = mulberry32(hashString(`${state.saveId}:staff:assistant`));
    have.push(makeStaffPerson(rng, state.saveId, "assistant", state.day, "backfill"));
  }
  return have;
}

function ledgerStaff(state: GameState, amount: number, note: string): GameState {
  const entry = {
    id: `${state.saveId}-led-${state.day}-staff-${Date.now()}`,
    day: state.day,
    kind: "staff" as const,
    amount,
    note,
  };
  return { ...state, ledger: [entry, ...(state.ledger ?? [])].slice(0, 80) };
}

export function fireStaff(state: GameState, desk: StaffDesk): GameState {
  if (desk === "assistant") throw new Error("Replace the assistant from the market. Do not leave the office empty.");
  const incumbent = hiredOf(state, desk);
  if (!incumbent) throw new Error("That desk is already vacant");
  const club = state.clubs.find((c) => c.id === state.userClubId);
  if (!club) throw new Error("Club missing");
  const settlement = (incumbent.wage ?? 0) * 2;
  if (club.balance < settlement) throw new Error("Cannot cover the settlement");
  const next: GameState = {
    ...state,
    staff: (state.staff ?? []).filter((s) => s.desk !== desk),
    clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, balance: c.balance - settlement } : c)),
  };
  return ledgerStaff(next, -settlement, `Released ${incumbent.name}`);
}

export function hireStaff(state: GameState, candidateId: string): GameState {
  const market = state.staffMarket ?? [];
  const cand = market.find((c) => c.id === candidateId);
  if (!cand) throw new Error("Candidate not found");
  const club = state.clubs.find((c) => c.id === state.userClubId);
  if (!club) throw new Error("Club missing");
  const incumbent = hiredOf(state, cand.desk);
  const settlement = incumbent ? (incumbent.wage ?? 0) * 2 : 0;
  if (club.balance < settlement + cand.wage) throw new Error("Cannot cover this hire");
  const member: StaffMember = {
    id: `${state.saveId}-staff-${cand.desk}-${state.day}`,
    desk: cand.desk,
    name: cand.name,
    title: cand.title,
    wage: cand.wage,
    hiredDay: state.day,
  };
  let next: GameState = {
    ...state,
    staff: (state.staff ?? []).filter((s) => s.desk !== cand.desk).concat(member),
    staffMarket: market.filter((c) => c.id !== candidateId),
    clubs: state.clubs.map((c) =>
      c.id === state.userClubId ? { ...c, balance: c.balance - settlement } : c,
    ),
  };
  if (settlement) next = ledgerStaff(next, -settlement, `Released ${incumbent!.name}`);
  return next;
}

export function openTransferDeals(state: GameState): TransferDeal[] {
  return (state.transferDeals ?? []).filter((d) => d.status === "open" || d.status === "counter");
}

export function userSquadSize(state: GameState): number {
  return state.players.filter((p) => p.clubId === state.userClubId).length;
}

export function windowSigningMax(state: GameState): number {
  const day = state.day;
  if (day >= 168 && day <= 196) return WINTER_SIGNING_MAX;
  return SUMMER_SIGNING_MAX;
}

export function windowSigningsUsed(state: GameState): number {
  const day = state.day;
  const summer = day <= 28;
  const winter = day >= 168 && day <= 196;
  if (!summer && !winter) return 0;
  const start = winter ? 168 : 1;
  const end = winter ? 196 : 28;
  return (state.transferDeals ?? []).filter(
    (d) =>
      d.status === "accepted" &&
      d.toClubId === state.userClubId &&
      d.submittedDay >= start &&
      d.submittedDay <= end &&
      (d.kind === "buy" || d.kind === "loan" || d.kind === "trade"),
  ).length;
}

export function deskUsage(state: GameState, desk: StaffDesk): DeskUsage {
  if (desk === "sponsor") {
    return { desk, used: inventoryUsed(state), max: SPONSOR_ACTIVE_MAX, label: "Inventory" };
  }
  if (desk === "marketing") {
    const listed = listedPlayers(state).length;
    if (listed > 0) {
      return { desk, used: listed, max: MARKETING_LISTING_MAX, label: "For sale" };
    }
    const club = state.clubs.find((c) => c.id === state.userClubId);
    const live = (club?.marketingBoostDays ?? 0) > 0 ? 1 : 0;
    return { desk, used: live, max: MARKETING_ACTIVE_MAX, label: "Live campaigns" };
  }
  if (desk === "transfer") {
    return { desk, used: openTransferDeals(state).length, max: TRANSFER_OPEN_MAX, label: "Open files" };
  }
  if (desk === "players") {
    return { desk, used: userSquadSize(state), max: SQUAD_MAX, label: "Registered" };
  }
  if (desk === "nutrition") {
    const pending = (state.proposals ?? []).filter(
      (p) => p.kind === "nutrition" && (p.status === "pending" || p.status === "counter"),
    ).length;
    return { desk, used: pending, max: 1, label: "Kitchen files" };
  }
  if (desk === "match") {
    return { desk, used: 0, max: 3, label: "Subs" };
  }
  if (desk === "finance") {
    const weeks = financeRunwayWeeks(state);
    return { desk, used: Math.min(8, weeks), max: 8, label: "Cash weeks" };
  }
  if (desk === "assistant") {
    return { desk, used: 1, max: 1, label: "Brief" };
  }
  const pending = (state.proposals ?? []).filter(
    (p) => (p.kind === "stadium" || p.kind === "training") && (p.status === "pending" || p.status === "counter"),
  ).length;
  return { desk, used: pending, max: 1, label: "Works files" };
}

function advice(
  state: GameState,
  desk: StaffDesk,
  action: AdviceAction,
  summary: string,
  detail: string,
  extra: Partial<StaffAdvice> = {},
): StaffAdvice {
  const s = staffOf(state, desk);
  return { desk, staffName: s.name, staffTitle: s.title, action, summary, detail, ...extra };
}

export function adviseProposal(state: GameState, proposal: ClubProposal): StaffAdvice {
  const desk: StaffDesk =
    proposal.kind === "sponsor"
      ? "sponsor"
      : proposal.kind === "marketing"
        ? "marketing"
        : proposal.kind === "nutrition"
          ? "nutrition"
          : "stadium";

  const file = { suggestedProposalId: proposal.id };
  if (!hiredOf(state, desk)) {
    return advice(state, desk, "hold", "Desk is vacant.", "Hire a department head on Staff before they can file advice.", {
      ...file,
      summaryKey: "advice.staff.vacant",
      detailKey: "advice.staff.vacantDetail",
    });
  }

  if (proposal.kind === "sponsor") {
    const usage = deskUsage(state, "sponsor");
    const weekly =
      proposal.status === "counter" ? (proposal.counterWeekly ?? proposal.weeklyIncome ?? 0) : (proposal.weeklyIncome ?? 0);
    const club = state.clubs.find((c) => c.id === state.userClubId);
    const slot: SponsorSlot = proposal.sponsorSlot ?? firstOpenSlot(state) ?? "shirt";
    const fair = fairWeeklyForSlot(club?.reputation ?? 50, slot);
    const label = SPONSOR_SLOT_LABEL[slot];
    if (usage.used >= usage.max && proposal.incoming) {
      return advice(state, desk, "reject", "Inventory is full.", `Cap is ${usage.max} live partners. Walk this one.`, {
        ...file,
        summaryKey: "advice.sponsor.full",
        detailKey: "advice.sponsor.fullDetail",
        copyVars: { max: usage.max },
      });
    }
    const sector = proposal.sponsorSector;
    if (sector && sectorIsFull(state, sector) && proposal.incoming) {
      return advice(state, desk, "reject", `${sector} is full.`, "One live partner per sector. Walk this one.", {
        ...file,
        summaryKey: "advice.sponsor.sectorFull",
        detailKey: "advice.sponsor.sectorFullDetail",
        copyVars: { sector },
      });
    }
    if (proposal.incoming) {
      if (weekly >= fair * 0.92) {
        return advice(state, desk, "approve", `Take the ${label}.`, `${weekly.toLocaleString()}/wk is a solid fee for the ${label}.`, {
          ...file,
          suggestedSlot: slot,
          summaryKey: "advice.sponsor.take",
          detailKey: "advice.sponsor.takeDetail",
          copyVars: { weekly },
        });
      }
      if (weekly >= fair * 0.72) {
        return advice(state, desk, "renegotiate", "Re-cut toward a fair fee.", `They sit at ${weekly.toLocaleString()}/wk on the ${label}. Push ${fair.toLocaleString()}.`, {
          ...file,
          suggestedWeekly: fair,
          suggestedSlot: slot,
          summaryKey: "advice.sponsor.recut",
          detailKey: "advice.sponsor.recutDetail",
          copyVars: { weekly, fair },
        });
      }
      return advice(state, desk, "reject", "Too thin.", `${weekly.toLocaleString()}/wk is well under a fair ${fair.toLocaleString()} for the ${label}.`, {
        ...file,
        suggestedSlot: slot,
        summaryKey: "advice.sponsor.thin",
        detailKey: "advice.sponsor.thinDetail",
        copyVars: { weekly, fair },
      });
    }
    return advice(state, desk, "hold", "Wait on their reply.", "Your pitch is out. One commercial file at a time.", {
      ...file,
      summaryKey: "advice.sponsor.wait",
      detailKey: "advice.sponsor.waitDetail",
    });
  }

  if (proposal.kind === "marketing") {
    const usage = deskUsage(state, "marketing");
    const cost = proposal.status === "counter" ? (proposal.counterCost ?? proposal.cost ?? 0) : (proposal.cost ?? 0);
    const club = state.clubs.find((c) => c.id === state.userClubId);
    const balance = club?.balance ?? 0;
    if (usage.used >= usage.max) {
      return advice(state, desk, "reject", "A campaign is already live.", "One promo at a time.", {
        ...file,
        summaryKey: "advice.promo.live",
        detailKey: "advice.promo.liveDetail",
      });
    }
    if (proposal.incoming) {
      if (cost <= Math.max(1, balance) * 0.12) {
        return advice(state, desk, "approve", "Fee is fair.", `${cost.toLocaleString()} fits the books.`, {
          ...file,
          suggestedCost: cost,
          summaryKey: "advice.promo.fair",
          detailKey: "advice.promo.fairDetail",
          copyVars: { cost },
        });
      }
      if (cost <= Math.max(1, balance) * 0.22) {
        const want = Math.round(cost * 0.82);
        return advice(state, desk, "renegotiate", "Shave the fee.", `They want ${cost.toLocaleString()}. Floor ${want.toLocaleString()}.`, {
          ...file,
          suggestedCost: want,
          summaryKey: "advice.promo.shave",
          detailKey: "advice.promo.shaveDetail",
          copyVars: { cost, want },
        });
      }
      return advice(state, desk, "reject", "Agency is greedy.", `${cost.toLocaleString()} is too rich right now.`, {
        ...file,
        summaryKey: "advice.promo.greedy",
        detailKey: "advice.promo.greedyDetail",
        copyVars: { cost },
      });
    }
    return advice(state, desk, "hold", "Pitch is in.", "Wait for the agency.", {
      ...file,
      summaryKey: "advice.promo.wait",
      detailKey: "advice.promo.waitDetail",
    });
  }

  if (proposal.kind === "nutrition") {
    const kitchenCost = proposal.cost ?? 0;
    return advice(
      state,
      desk,
      proposal.incoming ? "approve" : "hold",
      proposal.incoming ? "Medical are happy to trial it." : "Kitchen file is with the staff.",
      proposal.note,
      { ...file, suggestedCost: kitchenCost || undefined, suggestedNutritionPlan: proposal.nutritionPlan },
    );
  }

  const club = state.clubs.find((c) => c.id === state.userClubId);
  const worksCost = proposal.cost ?? 0;
  if (worksCost > (club?.balance ?? 0) * 0.35) {
    return advice(state, desk, "renegotiate", "Too much cash up front.", "Counter or wait for a cheaper quote.", {
      ...file,
      suggestedCost: Math.round(worksCost * 0.85),
    });
  }
  return advice(state, desk, proposal.status === "counter" || proposal.incoming ? "approve" : "hold", "Ground work looks sound.", proposal.note, {
    ...file,
    suggestedCost: worksCost || undefined,
  });
}

export function adviseTransferDeal(state: GameState, deal: TransferDeal): StaffAdvice {
  const desk: StaffDesk = deal.incoming ? "players" : "transfer";
  if (deal.resolveOnDay != null && deal.resolveOnDay > state.day && deal.queued) {
    return advice(
      state,
      desk,
      "hold",
      deal.queued === "their_reply" ? "Waiting on their reply." : "Waiting on the department meeting.",
      `No decision until day ${deal.resolveOnDay}. Advance the calendar.`,
      {
        suggestedPlayerId: deal.playerId,
        summaryKey: "advice.xfer.waitTable",
        detailKey: "advice.xfer.waitTableDetail",
        copyVars: { day: deal.resolveOnDay },
      },
    );
  }
  if (!hiredOf(state, desk)) {
    return advice(state, desk, "hold", "Desk is vacant.", "Hire a department head on Staff before they can file advice.", {
      suggestedPlayerId: deal.playerId,
      summaryKey: "advice.staff.vacant",
      detailKey: "advice.staff.vacantDetail",
    });
  }
  const player = state.players.find((p) => p.id === deal.playerId);
  const asking =
    deal.kind === "loan"
      ? Math.max(5000, Math.round((player?.value ?? deal.askingFee) * 0.1))
      : Math.round((player?.value ?? deal.askingFee) * (player?.clubId === "free-agent" ? 0.65 : 1.05));
  if (deal.incoming && player) {
    const ratio = asking <= 0 ? 1 : deal.fee / asking;
    const score = sellScore(state, player);
    const want = score >= 20 ? Math.round(asking * 0.95) : Math.round(asking * (player.isStarter ? 1.18 : 1.05));
    if (score >= 20 && ratio >= 0.9) {
      return advice(state, "players", "approve", `Let ${player.name} go.`, `Consultant wants this sale. ${deal.fee.toLocaleString()} vs ask ${asking.toLocaleString()} (OVR ${displayOvr(player)}).`, {
        suggestedPlayerId: player.id,
        suggestedFee: deal.fee,
      });
    }
    if (ratio >= 0.82) {
      return advice(state, "players", "renegotiate", `Counter at ${want.toLocaleString()}.`, player.isStarter
        ? `${player.name} is still useful. Do not gift him.`
        : `The fee is close. Push them to ${want.toLocaleString()}.`, {
        suggestedPlayerId: player.id,
        suggestedFee: want,
      });
    }
    return advice(state, "players", "reject", `Reject ${player.name}.`, score < 0
      ? "Keep him — first-team quality or still growing."
      : `Lowball ${deal.fee.toLocaleString()} vs ${asking.toLocaleString()}.`, {
      suggestedPlayerId: player.id,
    });
  }

  if (deal.status === "counter") {
    if (deal.askingFee <= deal.fee * 1.08) {
      return advice(state, "transfer", "approve", "Take their counter.", `They want ${deal.askingFee.toLocaleString()}. Close enough.`);
    }
    return advice(state, "transfer", "renegotiate", "Meet in the middle.", `Their number ${deal.askingFee.toLocaleString()} is still high.`, {
      suggestedFee: Math.round((deal.fee + deal.askingFee) / 2),
    });
  }
  return advice(state, "transfer", "hold", "Bid is out.", "Wait. Do not open more files than the cap allows.");
}

function userSquad(state: GameState): Player[] {
  return state.players.filter((p) => p.clubId === state.userClubId);
}

function slotNeeds(state: GameState): Record<Position, number> {
  const club = state.clubs.find((c) => c.id === state.userClubId);
  const needs: Record<Position, number> = { GK: 0, DF: 0, MF: 0, FW: 0 };
  for (const slot of formationSlots(club?.formation ?? "4-3-3")) {
    needs[slot.position] += 1;
  }
  return needs;
}

function coverNeed(pos: Position, slots: number): number {
  if (pos === "GK") return Math.max(2, slots + 1);
  return slots + 2;
}

export function sellScore(state: GameState, player: Player): number {
  if (player.clubId !== state.userClubId) return 0;
  const squad = userSquad(state);
  const slots = slotNeeds(state);
  const cover = squad.filter((p) => p.position === player.position).length;
  let score = 0;
  if (player.isStarter) score -= 35;
  if (player.injuredDays > 5) score += 8;
  if (player.age >= 32) score += 22;
  if (player.age <= 23 && player.potential >= overall(player) + 2) score -= 28;
  if (cover > coverNeed(player.position, slots[player.position])) score += 28;
  const posAvg =
    squad.filter((p) => p.position === player.position).reduce((s, p) => s + overall(p), 0) /
    Math.max(1, squad.filter((p) => p.position === player.position).length);
  if (overall(player) <= posAvg - 2) score += 14;
  if (userSquadSize(state) > SQUAD_MAX - 2) score += 10;
  return score;
}

export function adviseXiChange(state: GameState): StaffAdvice | null {
  const squad = userSquad(state);
  const xi = squad.filter((p) => p.isStarter);
  const bench = squad.filter((p) => !p.isStarter);
  const pickOn = (want: Position) =>
    bench
      .filter((p) => p.injuredDays <= 0 && p.position === want)
      .sort((a, b) => overall(b) - overall(a))[0] ??
    bench.filter((p) => p.injuredDays <= 0).sort((a, b) => overall(b) - overall(a))[0];

  const injured = xi.find((p) => p.injuredDays > 0);
  if (injured) {
    const on = pickOn(injured.position);
    if (on) {
      return advice(state, "players", "start", `Start ${on.name} for ${injured.name}.`, `${injured.name} is out ${injured.injuredDays}d. ${on.name} is the next ${on.position}.`, {
        suggestedOffId: injured.id,
        suggestedOnId: on.id,
        suggestedPlayerId: on.id,
        summaryKey: "advice.players.startInjured",
        detailKey: "advice.players.startInjuredDetail",
        copyVars: { on: on.name, off: injured.name, days: injured.injuredDays, pos: on.position },
      });
    }
  }

  const tired = xi.filter((p) => p.injuredDays <= 0 && p.fitness < 58).sort((a, b) => a.fitness - b.fitness)[0];
  if (tired) {
    const on = bench
      .filter((p) => p.injuredDays <= 0 && p.position === tired.position && p.fitness >= 70)
      .sort((a, b) => overall(b) - overall(a))[0];
    if (on) {
      return advice(state, "players", "start", `Rest ${tired.name}.`, `Fitness ${Math.round(tired.fitness)}. Put ${on.name} in the XI until he recovers.`, {
        suggestedOffId: tired.id,
        suggestedOnId: on.id,
        suggestedPlayerId: on.id,
        summaryKey: "advice.players.rest",
        detailKey: "advice.players.restDetail",
        copyVars: { off: tired.name, on: on.name, fit: Math.round(tired.fitness) },
      });
    }
  }

  const positions: Position[] = ["GK", "DF", "MF", "FW"];
  for (const pos of positions) {
    const worst = xi.filter((p) => p.position === pos && p.injuredDays <= 0).sort((a, b) => overall(a) - overall(b))[0];
    const best = bench.filter((p) => p.position === pos && p.injuredDays <= 0).sort((a, b) => overall(b) - overall(a))[0];
    if (worst && best && overall(best) >= overall(worst) + 2) {
      return advice(state, "players", "start", `Start ${best.name} over ${worst.name}.`, `${best.name} is OVR ${displayOvr(best)} vs ${displayOvr(worst)} on the pitch (${pos}).`, {
        suggestedOffId: worst.id,
        suggestedOnId: best.id,
        suggestedPlayerId: best.id,
        suggestedPosition: pos,
        summaryKey: "advice.players.upgrade",
        detailKey: "advice.players.upgradeDetail",
        copyVars: { on: best.name, off: worst.name, onOvr: displayOvr(best), offOvr: displayOvr(worst), pos },
      });
    }
  }
  return null;
}

export function adviseBuyPosition(state: GameState): StaffAdvice | null {
  const squad = userSquad(state);
  const slots = slotNeeds(state);
  const club = state.clubs.find((c) => c.id === state.userClubId);
  const balance = club?.balance ?? 0;
  const positions: Position[] = ["GK", "DF", "MF", "FW"];
  let needPos: Position = "DF";
  let bestGap = -999;
  for (const pos of positions) {
    const group = squad.filter((p) => p.position === pos);
    const gap = coverNeed(pos, slots[pos]) - group.length;
    const avg = group.length ? group.reduce((s, p) => s + overall(p), 0) / group.length : 0;
    const score = gap * 10 - avg;
    if (score > bestGap) {
      bestGap = score;
      needPos = pos;
    }
  }
  const budget = Math.max(0, Math.min(balance * 0.42, balance - 40_000));
  const oursAvg =
    squad.filter((p) => p.position === needPos).reduce((s, p) => s + overall(p), 0) /
    Math.max(1, squad.filter((p) => p.position === needPos).length);
  const pool = state.players.filter(
    (p) => p.clubId !== state.userClubId && !p.loanedFromClubId && p.position === needPos,
  );
  const affordable = pool.filter((p) => {
    const ask = p.clubId === "free-agent" ? Math.round(p.value * 0.65) : p.value;
    return ask <= Math.max(budget, 1);
  });
  const target =
    affordable.filter((p) => overall(p) >= oursAvg - 2).sort((a, b) => overall(b) - overall(a))[0]
    ?? affordable.sort((a, b) => overall(b) - overall(a))[0]
    ?? pool.sort((a, b) => overall(b) - overall(a))[0];

  const windowOpen = state.day <= 28 || (state.day >= 168 && state.day <= 196);
  if (target) {
    return advice(
      state,
      "players",
      "buy",
      `Buy a ${needPos} — ${target.name} fits.`,
      `${target.name} is OVR ${displayOvr(target)} (${target.clubId === "free-agent" ? "free agent" : "listed"}). ${windowOpen ? "Bid while the window is open." : "Shortlist him for the next window."}`,
      { suggestedPosition: needPos, suggestedBuyPlayerId: target.id, suggestedPlayerId: target.id, summaryKey: "advice.players.buyFit", detailKey: target.clubId === "free-agent" ? (windowOpen ? "advice.players.buyFitFaOpen" : "advice.players.buyFitFaShut") : (windowOpen ? "advice.players.buyFitClubOpen" : "advice.players.buyFitClubShut"), copyVars: { pos: needPos, name: target.name, ovr: displayOvr(target) } },
    );
  }
  return advice(state, "players", "buy", `Recruit a ${needPos}.`, `Coverage or quality is thin at ${needPos}. Hunt that position in the market.`, {
    suggestedPosition: needPos,
    summaryKey: "advice.players.recruit",
    detailKey: "advice.players.recruitDetail",
    copyVars: { pos: needPos },
  });
}

export function adviseSellPlayer(state: GameState): StaffAdvice | null {
  const listed = listedPlayers(state);
  if (listed.length) {
    const p = listed[0]!;
    const years = remainingContractYears(p, state);
    return advice(
      state,
      "marketing",
      "hold",
      `${p.name} is on the market.`,
      `Ask ${p.listedAsking?.toLocaleString() ?? "—"} · ${years ? `${years}y left on contract` : "out of contract"}. Wait for a bid on Transfers. Release is last resort if nobody comes.`,
      {
        suggestedPlayerId: p.id,
        suggestedPosition: p.position,
        summaryKey: "advice.market.listed",
        copyVars: {
          name: p.name,
          ask: p.listedAsking ?? 0,
          n: years,
        },
        detailKey: years ? "advice.market.listedDetail" : "advice.market.listedDetailOut",
      },
    );
  }
  const candidates = userSquad(state)
    .map((p) => ({ p, score: sellScore(state, p) }))
    .filter((x) => x.score >= 18)
    .sort((a, b) => b.score - a.score);
  const hit = candidates[0];
  if (!hit) return null;
  const p = hit.p;
  const years = remainingContractYears(p, state);
  return advice(
    state,
    "marketing",
    "sell",
    `Shop ${p.name} to other clubs.`,
    `${p.position} · OVR ${displayOvr(p)} · age ${p.age} · ${years ? `${years}y contract` : "out of contract"}. Marketing can list him. Release only if no bids come.`,
    { suggestedPlayerId: p.id, suggestedPosition: p.position, suggestedFee: Math.round(p.value * 1.05), summaryKey: "advice.market.shop", detailKey: years ? "advice.market.shopDetail" : "advice.market.shopDetailOut", copyVars: { name: p.name, pos: p.position, ovr: displayOvr(p), age: p.age, n: years } },
  );
}

export function playerConsultantNotes(state: GameState): StaffAdvice[] {
  if (!hiredOf(state, "players")) return [];
  return [adviseXiChange(state), adviseBuyPosition(state)].filter((n): n is StaffAdvice => Boolean(n));
}

function nextUserMatch(state: GameState) {
  return state.fixtures
    .filter(
      (f) =>
        !f.played &&
        (f.homeClubId === state.userClubId || f.awayClubId === state.userClubId),
    )
    .sort((a, b) => a.matchday - b.matchday)[0];
}

function mean(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((s, n) => s + n, 0) / values.length;
}

function healthyCount(squad: Player[], pos: Position): number {
  return squad.filter((p) => p.injuredDays <= 0 && p.position === pos).length;
}

function pickShape(want: Formation, squad: Player[]): Formation {
  const df = healthyCount(squad, "DF");
  const fw = healthyCount(squad, "FW");
  if ((want === "5-3-2" || want === "5-4-1") && df < 4) return "4-1-4-1";
  if ((want === "3-4-3" || want === "3-5-2") && df < 3) return "4-2-3-1";
  if ((want === "3-4-3" || want === "4-3-3") && fw < 2) return "4-2-3-1";
  return want;
}

type MatchPlan = {
  formation: Formation;
  mentality: Mentality;
  pressing: Pressing;
  width: Width;
  tempo: Tempo;
  stance: "contain" | "probe" | "press";
};

function matchPlanFor(state: GameState): { plan: MatchPlan; context: Record<string, string | number> } | null {
  const fx = nextUserMatch(state);
  const club = state.clubs.find((c) => c.id === state.userClubId);
  if (!club) return null;
  const squad = userSquad(state);
  const xi = squad.filter((p) => p.isStarter);
  const fitPool = (xi.length ? xi : squad.filter((p) => p.injuredDays <= 0)).slice(0, 11);
  const fit = Math.round(mean(fitPool.map((p) => p.fitness)));
  const tired = fitPool.filter((p) => p.injuredDays <= 0 && p.fitness < 65).length;
  const userOvr = mean(fitPool.map((p) => overall(p)));

  if (!fx) {
    return {
      plan: {
        formation: pickShape("4-2-3-1", squad),
        mentality: tired >= 3 || fit < 62 ? "defensive" : "balanced",
        pressing: fit < 62 ? "low" : "medium",
        width: "normal",
        tempo: fit < 62 ? "slow" : "normal",
        stance: fit < 62 ? "contain" : "probe",
      },
      context: { fit, tired, opp: "—", venue: "home", oppShape: "—", oppMent: "balanced" },
    };
  }

  const home = fx.homeClubId === state.userClubId;
  const oppId = home ? fx.awayClubId : fx.homeClubId;
  const oppClub = state.clubs.find((c) => c.id === oppId);
  if (!oppClub) return null;
  const oppXi = clubXi(state.players, oppId, oppClub.formation);
  const oppOvr = mean(oppXi.map((p) => overall(p)));
  const gap = userOvr - oppOvr;
  const oppT = tacticsOf(oppClub.tactics);
  const oppMent = oppT.mentality;
  const gassed = tired >= 3 || fit < 62;
  const underdog = gap <= -3.5 || (!home && gap <= -1.2);
  const favourite = gap >= 4 && fit >= 76 && home;
  const oppStorm = oppMent === "attacking" || oppMent === "all-out";
  const oppPark = oppMent === "park-the-bus" || oppMent === "defensive";

  let plan: MatchPlan;
  if (gassed || (underdog && !favourite)) {
    plan = {
      formation: pickShape(oppStorm ? "5-4-1" : "5-3-2", squad),
      mentality: gassed && underdog ? "park-the-bus" : "defensive",
      pressing: "low",
      width: "narrow",
      tempo: "slow",
      stance: "contain",
    };
  } else if (favourite && !oppStorm) {
    plan = {
      formation: pickShape(oppPark ? "4-3-3" : "3-4-3", squad),
      mentality: "attacking",
      pressing: fit >= 82 ? "high" : "medium",
      width: "wide",
      tempo: "fast",
      stance: "press",
    };
  } else if (oppStorm) {
    plan = {
      formation: pickShape("4-1-4-1", squad),
      mentality: "defensive",
      pressing: "medium",
      width: "narrow",
      tempo: "slow",
      stance: "contain",
    };
  } else if (oppPark) {
    plan = {
      formation: pickShape("4-3-3", squad),
      mentality: "attacking",
      pressing: "medium",
      width: "wide",
      tempo: "normal",
      stance: "press",
    };
  } else {
    plan = {
      formation: pickShape(home ? "4-2-3-1" : "4-1-4-1", squad),
      mentality: "balanced",
      pressing: fit >= 78 ? "medium" : "low",
      width: "normal",
      tempo: "normal",
      stance: "probe",
    };
  }

  return {
    plan,
    context: {
      fit,
      tired,
      opp: oppClub.name,
      venue: home ? "home" : "away",
      oppShape: oppClub.formation,
      oppMent,
    },
  };
}

export function matchConsultantNotes(state: GameState): StaffAdvice[] {
  if (!hiredOf(state, "match")) return [];
  const built = matchPlanFor(state);
  if (!built) return [];
  const { plan, context } = built;
  const club = state.clubs.find((c) => c.id === state.userClubId);
  const t = tacticsOf(club?.tactics);
  const already =
    club?.formation === plan.formation &&
    t.mentality === plan.mentality &&
    t.pressing === plan.pressing &&
    t.width === plan.width &&
    t.tempo === plan.tempo;
  const extra = {
    suggestedFormation: plan.formation,
    suggestedMentality: plan.mentality,
    suggestedPressing: plan.pressing,
    suggestedWidth: plan.width,
    suggestedTempo: plan.tempo,
    copyVars: {
      ...context,
      shape: plan.formation,
      mentality: plan.mentality,
      press: plan.pressing,
      width: plan.width,
      tempo: plan.tempo,
    },
  };
  const noOpp = context.opp === "—";
  if (already) {
    return [
      advice(
        state,
        "match",
        "hold",
        noOpp ? "No opponent on the sheet." : `Shape already fits vs ${context.opp}.`,
        noOpp
          ? `Keep ${plan.formation}. XI fitness ${context.fit}. Wait for a fixture.`
          : `${context.venue} vs ${context.opp} (${context.oppShape}). Fitness ${context.fit}, tired ${context.tired}. Leave the board.`,
        {
          ...extra,
          summaryKey: noOpp ? "advice.match.none" : "advice.match.ready",
          detailKey: noOpp ? "advice.match.noneDetail" : "advice.match.readyDetail",
        },
      ),
    ];
  }
  const summary =
    plan.stance === "contain"
      ? `Sit in ${plan.formation} vs ${context.opp}.`
      : plan.stance === "press"
        ? `Go after them in ${plan.formation}.`
        : `Probe in ${plan.formation}.`;
  return [
    advice(
      state,
      "match",
      "shape",
      noOpp ? `Set ${plan.formation} until a fixture lands.` : summary,
      `${context.venue} vs ${context.opp} (${context.oppShape}, ${context.oppMent}). XI fitness ${context.fit}, ${context.tired} tired. ${plan.formation} · ${plan.mentality} · ${plan.pressing} press · ${plan.width} · ${plan.tempo}.`,
      {
        ...extra,
        summaryKey:
          noOpp ? "advice.match.set"
          : plan.stance === "contain" ? "advice.match.contain"
            : plan.stance === "press" ? "advice.match.press"
              : "advice.match.probe",
        detailKey: "advice.match.planDetail",
      },
    ),
  ];
}

function liveDeskFiles(state: GameState, kind: ClubProposal["kind"]): ClubProposal[] {
  return (state.proposals ?? []).filter(
    (p) => p.kind === kind && (p.status === "pending" || p.status === "counter"),
  );
}

export function sponsorConsultantNotes(state: GameState): StaffAdvice[] {
  if (!hiredOf(state, "sponsor")) return [];
  return liveDeskFiles(state, "sponsor").map((p) => adviseProposal(state, p));
}

export function marketingConsultantNotes(state: GameState): StaffAdvice[] {
  if (!hiredOf(state, "marketing")) return [];
  return [adviseSellPlayer(state)].filter((n): n is StaffAdvice => Boolean(n));
}

export function promoConsultantNotes(state: GameState): StaffAdvice[] {
  if (!hiredOf(state, "marketing")) return [];
  const club = state.clubs.find((c) => c.id === state.userClubId);
  if (!club) return [];
  const files = liveDeskFiles(state, "marketing");
  const inbound = files.filter((p) => p.incoming).map((p) => adviseProposal(state, p));
  const outbound = files.filter((p) => !p.incoming);
  const boostDays = club.marketingBoostDays ?? 0;
  const boostPct = club.marketingBoostPct ?? 0;
  const health = financeHealth(state);
  const shop = merchBoard(state);
  const seasonShop = merchSeasonTotal(state);
  const star = shop[0];
  const dead = [...shop]
    .filter((r) => !r.starter && r.wage > 0)
    .sort((a, b) => a.income / Math.max(1, a.wage) - b.income / Math.max(1, b.wage) || b.wage - a.wage)[0];
  const notes: StaffAdvice[] = [...inbound];

  if (star && star.units > 0) {
    notes.push(
      advice(
        state,
        "marketing",
        "hold",
        `Protect ${star.name} (#${star.shirtNumber || "—"}) in the shop.`,
        `${star.units} shirts · ${star.income.toLocaleString()} this season. He moves the replica money. Do not list him for sale.`,
        {
          suggestedPlayerId: star.playerId,
          summaryKey: "advice.promo.starShirt",
          detailKey: "advice.promo.starShirtDetail",
          copyVars: { name: star.name, shirt: star.shirtNumber || "—", units: star.units, income: star.income },
        },
      ),
    );
  } else {
    notes.push(
      advice(
        state,
        "marketing",
        "hold",
        "Shirt shop is still cold.",
        "The shop sells every Advance day. Home gates add extra shirts. Name, number, and XI time decide who sells.",
        { summaryKey: "advice.promo.shopWait", detailKey: "advice.promo.shopWaitDetail" },
      ),
    );
  }

  if (dead && seasonShop.income > 0 && dead.income * 8 < dead.wage && dead.wage >= 8000) {
    notes.push(
      advice(
        state,
        "marketing",
        "sell",
        `Shop ${dead.name} — shirts are dead.`,
        `#${dead.shirtNumber || "—"} sold ${dead.units} (${dead.income.toLocaleString()}) vs wage ${dead.wage.toLocaleString()}/wk. List him on Transfers if the squad can spare him.`,
        {
          suggestedPlayerId: dead.playerId,
          suggestedFee: Math.round(dead.wage * 40),
          summaryKey: "advice.promo.deadShirt",
          detailKey: "advice.promo.deadShirtDetail",
          copyVars: { name: dead.name, shirt: dead.shirtNumber || "—", units: dead.units, income: dead.income, wage: dead.wage },
        },
      ),
    );
  }

  if (boostDays > 0) {
    notes.push(
      advice(
        state,
        "marketing",
        "hold",
        "A campaign is already live.",
        `+${boostPct}% fill for ${boostDays} day(s). Do not pitch a second agency until this one ends.`,
        {
          summaryKey: "advice.promo.liveNow",
          detailKey: "advice.promo.liveNowDetail",
          copyVars: { pct: boostPct, days: boostDays },
        },
      ),
    );
  } else if (outbound.length) {
    notes.push(
      advice(state, "marketing", "hold", "Pitch is in.", "Wait for the agency. One promo file at a time.", {
        suggestedProposalId: outbound[0]!.id,
        summaryKey: "advice.promo.wait",
        detailKey: "advice.promo.waitDetail",
      }),
    );
  } else if (health && (health.grade === "crisis" || health.grade === "tight")) {
    notes.push(
      advice(
        state,
        "marketing",
        "hold",
        "Hold agency spend.",
        `Books are ${health.grade}. Runway ${health.weeks} week(s). Do not pitch radio or TV until cash is healthier.`,
        {
          summaryKey: "advice.promo.holdCash",
          detailKey: "advice.promo.holdCashDetail",
          copyVars: { grade: health.grade, weeks: health.weeks },
        },
      ),
    );
  } else {
    const pitch = cheapestPromo(state);
    notes.push(
      advice(
        state,
        "marketing",
        "promo",
        `Pitch ${pitch.name}.`,
        `Inbox is empty and no campaign is live. ${pitch.name} is ${pitch.cost.toLocaleString()} for +${pitch.boostPct}% fill. File it with the board.`,
        {
          suggestedCampaignId: pitch.id,
          suggestedCost: pitch.cost,
          summaryKey: "advice.promo.pitch",
          detailKey: "advice.promo.pitchDetail",
          copyVars: { name: pitch.name, cost: pitch.cost },
        },
      ),
    );
  }

  return notes.slice(0, 4);
}

export function nutritionConsultantNotes(state: GameState): StaffAdvice[] {
  if (!hiredOf(state, "nutrition")) return [];
  const club = state.clubs.find((c) => c.id === state.userClubId);
  if (!club) return [];
  const pending = liveDeskFiles(state, "nutrition");
  if (pending.length) {
    return [
      advice(state, "nutrition", "hold", "Kitchen file is with medical.", pending[0]!.note || "Wait for the vote. One kitchen paper at a time.", {
        suggestedProposalId: pending[0]!.id,
        summaryKey: "advice.diet.wait",
        detailKey: "advice.diet.waitDetail",
      }),
    ];
  }

  const pulse = squadCondition(state);
  if (!pulse) return [];
  const plan = club.nutritionPlan ?? "standard";
  const want = kitchenForCondition(pulse);
  const current = nutritionMeta(plan, state);
  const picked = pickKitchenForNeed(state, want);
  const vars = {
    fit: pulse.fit,
    sharp: pulse.sharp,
    morale: pulse.morale,
    injured: pulse.injured,
    n: pulse.n,
    age: pulse.age,
    kitchen: picked.label,
    tag: picked.tag,
  };

  if (plan === want || kitchenCoversOffer(current, want)) {
    return [
      advice(
        state,
        "nutrition",
        "hold",
        "Kitchen matches squad condition.",
        `Avg FIT ${pulse.fit} · SHP ${pulse.sharp} · MOR ${pulse.morale} across ${pulse.n} players (${pulse.injured} injured). Keep the live menu.`,
        { suggestedNutritionPlan: plan, summaryKey: "advice.diet.ok", detailKey: "advice.diet.okDetail", copyVars: vars },
      ),
    ];
  }

  if (picked.id !== "standard" && picked.id !== want) {
    return [
      advice(
        state,
        "nutrition",
        "diet",
        `Send ${picked.label} to medical.`,
        `Head of medical tabled ${picked.label} (${picked.tag}). Squad FIT ${pulse.fit} · SHP ${pulse.sharp}. File it this week.`,
        { suggestedNutritionPlan: picked.id, summaryKey: "advice.diet.visit", detailKey: "advice.diet.visitDetail", copyVars: vars },
      ),
    ];
  }

  if (want === "recovery") {
    return [
      advice(
        state,
        "nutrition",
        "diet",
        "Send recovery kitchen to medical.",
        `Squad averages FIT ${pulse.fit} · SHP ${pulse.sharp} · MOR ${pulse.morale}. ${pulse.injured} injured of ${pulse.n}. Recovery is +5 fit/day and lower injury risk.`,
        { suggestedNutritionPlan: "recovery", summaryKey: "advice.diet.recovery", detailKey: "advice.diet.recoveryDetail", copyVars: vars },
      ),
    ];
  }
  if (want === "peak") {
    return [
      advice(
        state,
        "nutrition",
        "diet",
        "Send match-day peak to medical.",
        `Avg sharpness ${pulse.sharp} is dull (FIT ${pulse.fit}, MOR ${pulse.morale}). Peak adds sharpness for the next match.`,
        { suggestedNutritionPlan: "peak", summaryKey: "advice.diet.peak", detailKey: "advice.diet.peakDetail", copyVars: vars },
      ),
    ];
  }
  if (want === "youth") {
    return [
      advice(
        state,
        "nutrition",
        "diet",
        "Send academy diet to medical.",
        `Average age ${pulse.age}. FIT ${pulse.fit} · SHP ${pulse.sharp}. Academy plates suit a young squad.`,
        { suggestedNutritionPlan: "youth", summaryKey: "advice.diet.youth", detailKey: "advice.diet.youthDetail", copyVars: vars },
      ),
    ];
  }
  return [
    advice(
      state,
      "nutrition",
      "diet",
      "Drop back to the canteen.",
      `Averages are fine (FIT ${pulse.fit} · SHP ${pulse.sharp} · MOR ${pulse.morale}). A paid kitchen is not earning its keep. File standard canteen.`,
      { suggestedNutritionPlan: "standard", summaryKey: "advice.diet.canteen", detailKey: "advice.diet.canteenFresh", copyVars: vars },
    ),
  ];
}

function squadCondition(state: GameState) {
  const squad = userSquad(state);
  if (!squad.length) return null;
  const fit = Math.round(mean(squad.map((p) => p.fitness)));
  const sharp = Math.round(mean(squad.map((p) => p.sharpness)));
  const morale = Math.round(mean(squad.map((p) => p.morale)));
  const age = Math.round(mean(squad.map((p) => p.age)));
  const injured = squad.filter((p) => p.injuredDays > 0).length;
  return { fit, sharp, morale, age, injured, n: squad.length };
}

function kitchenForCondition(pulse: NonNullable<ReturnType<typeof squadCondition>>): NutritionPlan {
  if (pulse.injured >= 2 || pulse.fit < 70) return "recovery";
  if (pulse.fit < 78) return "recovery";
  if (pulse.sharp < 58) return "peak";
  if (pulse.age <= 23) return "youth";
  return "standard";
}

function weeklyWages(state: GameState): number {
  return (
    state.players.filter((p) => p.clubId === state.userClubId).reduce((sum, p) => sum + p.wage, 0) + staffWageBill(state)
  );
}

function weeklySponsors(state: GameState): number {
  return (state.sponsorships ?? [])
    .filter((s) => s.clubId === state.userClubId && s.isActive)
    .reduce((sum, s) => sum + s.weeklyIncome, 0);
}

function weeklyKitchen(state: GameState): number {
  const plan = state.clubs.find((c) => c.id === state.userClubId)?.nutritionPlan ?? "standard";
  return nutritionMeta(plan, state).weeklyCost;
}

export function financeRunwayWeeks(state: GameState): number {
  const club = state.clubs.find((c) => c.id === state.userClubId);
  const burn = weeklyWages(state) + weeklyKitchen(state) - weeklySponsors(state);
  if (!club) return 0;
  if (burn <= 0) return 8;
  return Math.max(0, Math.floor(club.balance / burn));
}

export type FinanceGrade = "healthy" | "tight" | "crisis";

export type FinanceHealth = {
  grade: FinanceGrade;
  weeks: number;
  net: number;
  wages: number;
  sponsors: number;
  kitchen: number;
  cash: number;
};

export function financeHealth(state: GameState): FinanceHealth | null {
  const club = state.clubs.find((c) => c.id === state.userClubId);
  if (!club) return null;
  const wages = weeklyWages(state);
  const sponsors = weeklySponsors(state);
  const kitchen = weeklyKitchen(state);
  const net = sponsors - wages - kitchen;
  const weeks = financeRunwayWeeks(state);
  let grade: FinanceGrade = "healthy";
  if (net < 0 && (weeks <= 3 || club.balance < wages * 2)) grade = "crisis";
  else if (net < 0 || weeks <= 5) grade = "tight";
  return { grade, weeks, net, wages, sponsors, kitchen, cash: club.balance };
}

function expandCostOf(club: { stadiumCapacity: number; trainingGroundLevel?: number }): number {
  return Math.round(club.stadiumCapacity * 42 + (club.trainingGroundLevel ?? 1) * 80000);
}

export function stadiumConsultantNotes(state: GameState): StaffAdvice[] {
  if (!hiredOf(state, "stadium")) return [];
  const club = state.clubs.find((c) => c.id === state.userClubId);
  if (!club) return [];
  const notes: StaffAdvice[] = [];
  const ticket = fairTicketPrice(club.reputation);
  const pending = (state.proposals ?? []).filter((p) => p.status === "pending" || p.status === "counter");
  const stdOpen = pending.some((p) => p.kind === "stadium");
  const tgOpen = pending.some((p) => p.kind === "training");
  const level = club.trainingGroundLevel ?? 1;
  const expandCost = expandCostOf(club);
  const trainCost = 150000 * level;

  const worksOpen = canDoGroundWorks(state);
  const canExpand = canExpandStadium(state, club);
  const cap = stadiumCapacityCap(club);

  if (!worksOpen) {
    notes.push(
      advice(
        state,
        "stadium",
        "hold",
        "Ticket locked mid-season.",
        `Home gate stays at ${club.ticketPrice} until summer, winter break, or season end (fair ~${ticket}).`,
        {
          summaryKey: "advice.ground.ticketLocked",
          detailKey: "advice.ground.ticketLockedDetail",
          copyVars: { current: club.ticketPrice, price: ticket },
        },
      ),
    );
  } else if (club.ticketPrice <= ticket - 12) {
    notes.push(
      advice(
        state,
        "stadium",
        "ticket",
        `Raise tickets to ${ticket}.`,
        `Gate is cheap vs reputation ${club.reputation}. ${club.ticketPrice} leaves money on the table. ±15 per change.`,
        {
          suggestedTicketPrice: ticket,
          summaryKey: "advice.finance.raiseTickets",
          detailKey: "advice.finance.raiseTicketsDetail",
          copyVars: { price: ticket, rep: club.reputation, current: club.ticketPrice },
        },
      ),
    );
  } else if (club.ticketPrice >= ticket + 18) {
    const cut = Math.max(10, ticket);
    notes.push(
      advice(
        state,
        "stadium",
        "ticket",
        `Cut tickets to ${cut}.`,
        `Price ${club.ticketPrice} will empty the stands. A fair home ticket is about ${cut}.`,
        {
          suggestedTicketPrice: cut,
          summaryKey: "advice.finance.cutTickets",
          detailKey: "advice.finance.cutTicketsDetail",
          copyVars: { price: cut, current: club.ticketPrice },
        },
      ),
    );
  } else {
    notes.push(
      advice(state, "stadium", "hold", "Ticket looks fair.", `Home gate at ${club.ticketPrice} sits near a fair ${ticket}.`, {
        summaryKey: "advice.ground.ticketOk",
        detailKey: "advice.ground.ticketOkDetail",
        copyVars: { current: club.ticketPrice, price: ticket },
      }),
    );
  }

  if (stdOpen) {
    notes.push(
      advice(state, "stadium", "hold", "Expansion is with the board.", "Wait for the vote. Do not file a second stands paper.", {
        summaryKey: "advice.ground.expandHold",
        detailKey: "advice.ground.expandHoldDetail",
      }),
    );
  } else if (!worksOpen) {
    notes.push(
      advice(
        state,
        "stadium",
        "hold",
        "Hold the expansion.",
        "Stand works wait for summer, winter break, or the end of the season.",
        {
          summaryKey: "advice.ground.expandSeason",
          detailKey: "advice.ground.expandSeasonDetail",
        },
      ),
    );
  } else if (!canExpand) {
    notes.push(
      advice(
        state,
        "stadium",
        "hold",
        "Ground is big enough.",
        `Capacity ${club.stadiumCapacity.toLocaleString()} already sits near the ceiling (${cap.toLocaleString()}) for reputation ${club.reputation}.`,
        {
          summaryKey: "advice.ground.expandCap",
          detailKey: "advice.ground.expandCapDetail",
          copyVars: { seats: club.stadiumCapacity, cap, rep: club.reputation },
        },
      ),
    );
  } else if (club.balance >= expandCost && club.stadiumCapacity < cap * 0.82) {
    notes.push(
      advice(
        state,
        "stadium",
        "expand",
        "Propose the stand expansion.",
        `+2,000 seats for ${expandCost.toLocaleString()}. Cash covers it. File it with the board.`,
        {
          suggestedCost: expandCost,
          summaryKey: "advice.ground.expand",
          detailKey: "advice.ground.expandDetail",
          copyVars: { cost: expandCost, seats: club.stadiumCapacity + 2000 },
        },
      ),
    );
  } else if (club.balance < expandCost) {
    notes.push(
      advice(
        state,
        "stadium",
        "hold",
        "Hold the expansion.",
        `Ask is ${expandCost.toLocaleString()} vs cash ${club.balance.toLocaleString()}. Wait until the books can carry it.`,
        {
          summaryKey: "advice.ground.expandWait",
          detailKey: "advice.ground.expandWaitDetail",
          copyVars: { cost: expandCost, cash: club.balance },
        },
      ),
    );
  }

  if (level >= MAX_TRAINING_LEVEL) {
    notes.push(
      advice(state, "stadium", "hold", "Training ground is maxed.", "No further pitch upgrade this season.", {
        summaryKey: "advice.ground.trainMax",
        detailKey: "advice.ground.trainMaxDetail",
      }),
    );
  } else if (tgOpen) {
    notes.push(
      advice(state, "stadium", "hold", "Training paper is out.", "Wait for the board before another upgrade.", {
        summaryKey: "advice.ground.trainHold",
        detailKey: "advice.ground.trainHoldDetail",
      }),
    );
  } else if (club.balance >= trainCost) {
    notes.push(
      advice(
        state,
        "stadium",
        "train",
        `Propose training Lv ${level + 1}.`,
        `${trainCost.toLocaleString()} for the next pitch. Fitness work gets a lift.`,
        {
          suggestedCost: trainCost,
          summaryKey: "advice.ground.train",
          detailKey: "advice.ground.trainDetail",
          copyVars: { cost: trainCost, level: level + 1 },
        },
      ),
    );
  } else {
    notes.push(
      advice(state, "stadium", "hold", "Hold the pitch upgrade.", `Lv ${level + 1} costs ${trainCost.toLocaleString()}. Cash is short.`, {
        summaryKey: "advice.ground.trainWait",
        detailKey: "advice.ground.trainWaitDetail",
        copyVars: { cost: trainCost, level: level + 1, cash: club.balance },
      }),
    );
  }

  return notes.slice(0, 3);
}

export function adviseFinance(state: GameState): StaffAdvice[] {
  if (!hiredOf(state, "finance")) return [];
  const club = state.clubs.find((c) => c.id === state.userClubId);
  const health = financeHealth(state);
  if (!club || !health) return [];
  const { grade, weeks, net, wages, sponsors, kitchen } = health;
  const ticket = fairTicketPrice(club.reputation);
  const free = openSlots(state);
  const hole = Math.abs(net);
  const pendingSpend = (state.proposals ?? []).some(
    (p) =>
      (p.kind === "stadium" || p.kind === "training" || p.kind === "marketing") &&
      (p.status === "pending" || p.status === "counter"),
  );

  const condition =
    grade === "crisis"
      ? advice(
          state,
          "finance",
          "save",
          "Books are in crisis.",
          `Runway about ${weeks} week(s). Weekly hole ${hole.toLocaleString()}. Cash ${club.balance.toLocaleString()}. Stop big spend.`,
          {
            summaryKey: "advice.finance.crisis",
            detailKey: "advice.finance.crisisDetail",
            copyVars: { weeks, hole, cash: club.balance },
          },
        )
      : grade === "tight"
        ? advice(
            state,
            "finance",
            "save",
            "Books are tight.",
            `Runway about ${weeks} week(s). Weekly net ${net.toLocaleString()}. Do not add luxury costs until sponsors cover wages.`,
            {
              summaryKey: "advice.finance.tight",
              detailKey: "advice.finance.tightDetail",
              copyVars: { weeks, net, cash: club.balance },
            },
          )
        : advice(
            state,
            "finance",
            "hold",
            "Books are healthy.",
            `Weekly net ${net.toLocaleString()}. Runway ${weeks} week(s). Cash ${club.balance.toLocaleString()} can carry the wage bill.`,
            {
              summaryKey: "advice.finance.healthy",
              detailKey: "advice.finance.healthyDetail",
              copyVars: { weeks, net, cash: club.balance },
            },
          );

  let next: StaffAdvice;
  if ((grade === "crisis" || grade === "tight") && kitchen > 0) {
    next = advice(
      state,
      "finance",
      "save",
      "Kitchen is a luxury this week.",
      `Diet costs ${kitchen.toLocaleString()}/wk while the books are red. Drop back to the canteen if you must.`,
      {
        summaryKey: "advice.finance.kitchen",
        detailKey: "advice.finance.kitchenDetail",
        copyVars: { amount: kitchen },
      },
    );
  } else if (free.length) {
    const slot = free[0]!;
    next = advice(
      state,
      "finance",
      "sponsor",
      `Fill the ${SPONSOR_SLOT_LABEL[slot]} slot.`,
      `${free.length} inventory slot(s) empty. Shirt, sleeve, banners, naming and LED pay weekly. Open Sponsor and pitch a brand — this is not a player sale.`,
      {
        suggestedSlot: slot,
        summaryKey: "advice.finance.fillSlot",
        detailKey: "advice.finance.fillSlotDetail",
        copyVars: { n: free.length },
      },
    );
  } else if (club.ticketPrice <= ticket - 12) {
    next = advice(
      state,
      "finance",
      "ticket",
      `Raise tickets to ${ticket}.`,
      `Gate is cheap vs reputation ${club.reputation}. ${club.ticketPrice} leaves money on the table.`,
      {
        suggestedTicketPrice: ticket,
        summaryKey: "advice.finance.raiseTickets",
        detailKey: "advice.finance.raiseTicketsDetail",
        copyVars: { price: ticket, rep: club.reputation, current: club.ticketPrice },
      },
    );
  } else if (club.ticketPrice >= ticket + 18) {
    const cut = Math.max(10, ticket);
    next = advice(
      state,
      "finance",
      "ticket",
      `Cut tickets to ${cut}.`,
      `Price ${club.ticketPrice} will empty the stands. A fair home ticket is about ${cut}.`,
      {
        suggestedTicketPrice: cut,
        summaryKey: "advice.finance.cutTickets",
        detailKey: "advice.finance.cutTicketsDetail",
        copyVars: { price: cut, current: club.ticketPrice },
      },
    );
  } else if (wages > Math.max(1, sponsors) * 1.35 && (grade === "crisis" || grade === "tight")) {
    next = advice(
      state,
      "finance",
      "sell",
      "Wage bill is heavy.",
      `Wages ${wages.toLocaleString()}/wk vs sponsors ${sponsors.toLocaleString()}/wk. List a surplus player on Transfers.`,
      {
        summaryKey: "advice.finance.wages",
        detailKey: "advice.finance.wagesDetail",
        copyVars: { wages, sponsors },
      },
    );
  } else {
    next = advice(
      state,
      "finance",
      "hold",
      "No urgent cash move.",
      "Tickets look fair and inventory is spoken for. Keep the weekly books as they are.",
      { summaryKey: "advice.finance.nextOk", detailKey: "advice.finance.nextOkDetail" },
    );
  }

  const hold =
    grade === "crisis"
      ? advice(
          state,
          "finance",
          "hold",
          "Hold expansion, promo, and fees.",
          pendingSpend
            ? "A spend file is already with the board. Do not add stands, training, agency fees, or transfer fees until runway is past 5 weeks."
            : "Do not file stands, training, agency campaigns, or big transfer fees until runway is past 5 weeks.",
          {
            summaryKey: "advice.finance.holdCrisis",
            detailKey: pendingSpend ? "advice.finance.holdCrisisPending" : "advice.finance.holdCrisisDetail",
            copyVars: { weeks },
          },
        )
      : grade === "tight"
        ? advice(
            state,
            "finance",
            "hold",
            "Hold luxury spend.",
            "Hold stand expansion and rich kitchens. Fill empty sponsor slots before you spend cash.",
            { summaryKey: "advice.finance.holdTight", detailKey: "advice.finance.holdTightDetail" },
          )
        : advice(
            state,
            "finance",
            "hold",
            "Hold panic sales.",
            "Do not dump first-team wages for cash. You can pitch a brand; skip a crisis fire sale.",
            { summaryKey: "advice.finance.holdHealthy", detailKey: "advice.finance.holdHealthyDetail" },
          );

  return [condition, next, hold];
}

export function financeConsultantNotes(state: GameState): StaffAdvice[] {
  return adviseFinance(state);
}

const SPEND_ACTIONS = new Set<AdviceAction>(["buy", "expand", "train", "promo"]);
const ASK_RANK: Partial<Record<AdviceAction, number>> = {
  buy: 12,
  expand: 11,
  train: 10,
  promo: 10,
  diet: 9,
  sponsor: 9,
  sell: 8,
  approve: 8,
  start: 7,
  shape: 7,
  ticket: 6,
  renegotiate: 6,
  reject: 5,
  sub: 5,
  save: 3,
  hold: 0,
};

function worseVerdict(a: AssistantVerdict, b: AssistantVerdict): AssistantVerdict {
  const rank: Record<AssistantVerdict, number> = { green: 0, hold: 1, veto: 2 };
  return rank[a] >= rank[b] ? a : b;
}

function headlineNote(notes: StaffAdvice[]): StaffAdvice | null {
  if (!notes.length) return null;
  return [...notes].sort((a, b) => (ASK_RANK[b.action] ?? 0) - (ASK_RANK[a.action] ?? 0))[0]!;
}

function transferWindowOpen(state: GameState): boolean {
  return state.day <= 28 || (state.day >= 168 && state.day <= 196);
}

function rulingPlayer(state: GameState, note: StaffAdvice): Player | undefined {
  const id = note.suggestedBuyPlayerId ?? note.suggestedPlayerId ?? note.suggestedOnId;
  return id ? state.players.find((p) => p.id === id) : undefined;
}

function askCost(note: StaffAdvice, player: Player | undefined, state?: GameState): number {
  if (note.suggestedCost != null) return note.suggestedCost;
  if (note.suggestedFee != null) return note.suggestedFee;
  if (note.action === "diet" && note.suggestedNutritionPlan) {
    return nutritionMeta(note.suggestedNutritionPlan, state).weeklyCost;
  }
  return player?.value ?? 0;
}

export function isMoneyOutAdvice(note: StaffAdvice): boolean {
  if (note.action === "buy" || note.action === "expand" || note.action === "train" || note.action === "promo") return true;
  if (note.action === "diet" && note.suggestedNutritionPlan && note.suggestedNutritionPlan !== "standard") return true;
  if ((note.action === "approve" || note.action === "renegotiate") && (note.suggestedCost ?? 0) > 0) return true;
  if (note.desk === "transfer" && (note.action === "approve" || note.action === "renegotiate") && (note.suggestedFee ?? 0) > 0) {
    return true;
  }
  return false;
}

function judgeAsk(state: GameState, note: StaffAdvice): Pick<AssistantRuling, "verdict" | "whyKey" | "whyVars"> {
  const health = financeHealth(state);
  const player = rulingPlayer(state, note);
  const cost = askCost(note, player, state);
  const squad = userSquad(state);
  const posAvg =
    player && squad.filter((p) => p.position === player.position).length
      ? squad.filter((p) => p.position === player.position).reduce((s, p) => s + overall(p), 0) /
        squad.filter((p) => p.position === player.position).length
      : squad.length
        ? squad.reduce((s, p) => s + overall(p), 0) / squad.length
        : 0;

  if (note.action === "hold" || note.action === "save") {
    return { verdict: "hold", whyKey: "assistant.why.noAsk" };
  }
  if (note.action === "reject") {
    return { verdict: "veto", whyKey: "assistant.why.agreeReject" };
  }
  if (note.action === "renegotiate") {
    return { verdict: "hold", whyKey: "assistant.why.counter" };
  }

  let verdict: AssistantVerdict = "green";
  let whyKey = "assistant.why.clear";
  let whyVars: Record<string, string | number> | undefined;

  if (SPEND_ACTIONS.has(note.action) || (note.action === "diet" && cost > 0)) {
    if (health?.grade === "crisis") {
      return { verdict: "veto", whyKey: "assistant.why.cashCrisis", whyVars: { cash: health.cash } };
    }
    if (cost > 0 && health && cost > health.cash) {
      return { verdict: "veto", whyKey: "assistant.why.noCash", whyVars: { cost, cash: health.cash } };
    }
    if (health?.grade === "tight" && cost > health.cash * 0.2) {
      verdict = "hold";
      whyKey = "assistant.why.cashTight";
      whyVars = { cost, cash: health.cash };
    }
  }

  if (note.action === "buy") {
    if (!transferWindowOpen(state)) {
      return { verdict: "hold", whyKey: "assistant.why.window" };
    }
    if (player) {
      if (player.injuredDays > 0) {
        return {
          verdict: worseVerdict(verdict, "hold"),
          whyKey: "assistant.why.injured",
          whyVars: { name: player.name, days: player.injuredDays },
        };
      }
      if (player.fitness < 55) {
        return {
          verdict: worseVerdict(verdict, "hold"),
          whyKey: "assistant.why.fitness",
          whyVars: { name: player.name, fit: Math.round(player.fitness) },
        };
      }
      if (player.morale < 42 || player.form < 40) {
        return {
          verdict: worseVerdict(verdict, "hold"),
          whyKey: "assistant.why.persona",
          whyVars: { name: player.name, morale: Math.round(player.morale), form: Math.round(player.form) },
        };
      }
      if (overall(player) < posAvg - 4) {
        return {
          verdict: worseVerdict(verdict, "hold"),
          whyKey: "assistant.why.ovr",
          whyVars: { name: player.name, ovr: displayOvr(player), avg: Math.round(posAvg) },
        };
      }
    }
  }

  if (note.action === "sell" && player) {
    const board = merchBoard(state);
    const star = board[0];
    if (star && star.playerId === player.id && (star.units > 0 || star.income > 0)) {
      return { verdict: "veto", whyKey: "assistant.why.merchStar", whyVars: { name: player.name } };
    }
    if (player.isStarter && player.form >= 55 && player.fitness >= 60) {
      return { verdict: "hold", whyKey: "assistant.why.keepStarter", whyVars: { name: player.name } };
    }
  }

  if (note.action === "sponsor" && (health?.grade === "crisis" || health?.grade === "tight")) {
    return { verdict: "green", whyKey: "assistant.why.needCash" };
  }

  if (note.action === "start" && player && (player.injuredDays > 0 || player.fitness < 50)) {
    return {
      verdict: "hold",
      whyKey: "assistant.why.fitness",
      whyVars: { name: player.name, fit: Math.round(player.fitness) },
    };
  }

  if (verdict !== "green") return { verdict, whyKey, whyVars };
  if (player) whyVars = { name: player.name };
  return { verdict, whyKey, whyVars };
}

function riskAngle(desk: StaffDesk, verdict: AssistantVerdict, whyKey: string, whyVars?: Record<string, string | number>): RiskAngle {
  return { desk, verdict, whyKey, whyVars };
}

function financeRisk(state: GameState, cost: number): RiskAngle {
  const h = financeHealth(state);
  if (!h) return riskAngle("finance", "hold", "risk.finance.unknown");
  if (h.grade === "crisis") {
    return riskAngle("finance", "veto", "risk.finance.crisis", { cash: h.cash, weeks: h.weeks });
  }
  if (cost > h.cash) {
    return riskAngle("finance", "veto", "risk.finance.cantPay", { cost, cash: h.cash });
  }
  if (h.grade === "tight") {
    return riskAngle("finance", "hold", "risk.finance.tight", { cost, cash: h.cash, weeks: h.weeks, net: h.net });
  }
  return riskAngle("finance", "green", "risk.finance.ok", { cash: h.cash, weeks: h.weeks, net: h.net });
}

function medicalRisk(state: GameState, note: StaffAdvice): RiskAngle {
  const player = rulingPlayer(state, note);
  const squad = userSquad(state);
  const injured = squad.filter((p) => p.injuredDays > 0).length;
  const fit = Math.round(mean(squad.map((p) => p.fitness)));
  if (note.action === "buy" && player) {
    if (player.injuredDays > 0) {
      return riskAngle("nutrition", "hold", "risk.medical.targetHurt", { name: player.name, days: player.injuredDays });
    }
    if (player.injuryProneness >= 70) {
      return riskAngle("nutrition", "hold", "risk.medical.fragile", { name: player.name });
    }
    if (player.fitness < 55) {
      return riskAngle("nutrition", "hold", "risk.medical.targetFit", { name: player.name, fit: Math.round(player.fitness) });
    }
  }
  if (injured >= 3) return riskAngle("nutrition", "hold", "risk.medical.ward", { n: injured, fit });
  if (fit < 58) return riskAngle("nutrition", "hold", "risk.medical.tired", { fit, n: injured });
  return riskAngle("nutrition", "green", "risk.medical.ok", { fit, n: injured });
}

function playersRisk(state: GameState, note: StaffAdvice): RiskAngle {
  const player = rulingPlayer(state, note);
  const squad = userSquad(state);
  if (note.action === "buy" && player) {
    const group = squad.filter((p) => p.position === player.position);
    const posAvg = group.length ? group.reduce((s, p) => s + overall(p), 0) / group.length : 0;
    if (player.morale < 42 || player.form < 40) {
      return riskAngle("players", "hold", "risk.players.persona", {
        name: player.name,
        morale: Math.round(player.morale),
        form: Math.round(player.form),
      });
    }
    if (overall(player) < posAvg - 4) {
      return riskAngle("players", "hold", "risk.players.ovr", {
        name: player.name,
        ovr: displayOvr(player),
        avg: Math.round(posAvg),
      });
    }
    return riskAngle("players", "green", "risk.players.fit", { name: player.name, ovr: displayOvr(player), pos: player.position });
  }
  const morale = Math.round(mean(squad.map((p) => p.morale)));
  if (morale < 48) return riskAngle("players", "hold", "risk.players.dressing", { morale });
  return riskAngle("players", "green", "risk.players.ok", { morale });
}

function matchRisk(state: GameState, note: StaffAdvice): RiskAngle {
  const squad = userSquad(state);
  const xiFit = Math.round(mean(squad.filter((p) => p.isStarter).map((p) => p.fitness)));
  const player = rulingPlayer(state, note);
  if (note.action === "buy" && player) {
    const xiAtPos = squad.filter((p) => p.isStarter && p.position === player.position && p.injuredDays <= 0).length;
    if (xiAtPos === 0) {
      return riskAngle("match", "green", "risk.match.needPos", { pos: player.position });
    }
  }
  if ((note.action === "promo" || note.action === "expand") && xiFit < 60) {
    return riskAngle("match", "hold", "risk.match.trainFirst", { fit: xiFit });
  }
  if (note.action === "train" && xiFit < 62) {
    return riskAngle("match", "green", "risk.match.needTrain", { fit: xiFit });
  }
  if (xiFit < 55) return riskAngle("match", "hold", "risk.match.tiredXi", { fit: xiFit });
  return riskAngle("match", "green", "risk.match.ok", { fit: xiFit });
}

function marketingRisk(state: GameState, note: StaffAdvice): RiskAngle {
  const player = rulingPlayer(state, note);
  const shop = merchSeasonTotal(state);
  if (note.action === "buy" && player) {
    if (player.wage > 0 && shop.income > 0 && player.wage * 8 > shop.income) {
      return riskAngle("marketing", "hold", "risk.market.wage", { name: player.name, wage: player.wage, shop: shop.income });
    }
    return riskAngle("marketing", "green", "risk.market.buyOk", { name: player.name, shop: shop.income });
  }
  if (note.action === "promo" && shop.units <= 0) {
    return riskAngle("marketing", "hold", "risk.market.deadShop", { shop: shop.income });
  }
  return riskAngle("marketing", "green", "risk.market.ok", { units: shop.units, shop: shop.income });
}

function sponsorRisk(state: GameState): RiskAngle {
  const free = openSlots(state).length;
  const h = financeHealth(state);
  if (free > 0 && (h?.grade === "crisis" || h?.grade === "tight")) {
    return riskAngle("sponsor", "hold", "risk.sponsor.fillFirst", { n: free });
  }
  if (free > 0) return riskAngle("sponsor", "hold", "risk.sponsor.slots", { n: free });
  return riskAngle("sponsor", "green", "risk.sponsor.ok");
}

function stadiumRisk(state: GameState, note: StaffAdvice): RiskAngle {
  const club = state.clubs.find((c) => c.id === state.userClubId);
  if (!club) return riskAngle("stadium", "hold", "risk.stadium.unknown");
  if (note.action === "expand" && club.balance < (note.suggestedCost ?? 0)) {
    return riskAngle("stadium", "veto", "risk.stadium.noCash", { cash: club.balance });
  }
  if (note.action === "promo" && club.ticketPrice < 20) {
    return riskAngle("stadium", "hold", "risk.stadium.ticketsFirst", { price: club.ticketPrice });
  }
  return riskAngle("stadium", "green", "risk.stadium.ok", { cap: club.stadiumCapacity, price: club.ticketPrice });
}

function transferRisk(state: GameState, note: StaffAdvice): RiskAngle {
  const cares = note.action === "buy" || note.desk === "transfer";
  if (!cares) return riskAngle("transfer", "green", "risk.transfer.notOurPaper");
  const windowOpen = state.day <= 28 || (state.day >= 168 && state.day <= 196);
  if (!windowOpen) return riskAngle("transfer", "veto", "risk.transfer.window");
  return riskAngle("transfer", "green", "risk.transfer.ok");
}

function paperDesks(note: StaffAdvice): StaffDesk[] {
  if (note.desk === "nutrition" || note.action === "diet") return ["nutrition", "finance"];
  if (note.action === "train") return ["stadium", "finance", "nutrition"];
  if (note.action === "ticket") return ["stadium", "finance", "marketing"];
  if (note.desk === "stadium" || note.action === "expand") return ["stadium", "finance"];
  if (note.desk === "marketing" || note.action === "promo" || note.action === "sell") {
    return ["marketing", "finance", "players"];
  }
  if (note.desk === "sponsor" || note.action === "sponsor") return ["sponsor", "finance"];
  if (note.desk === "finance") return ["finance"];
  if (note.desk === "match" || note.action === "shape" || note.action === "sub") return ["match", "players"];
  if (note.action === "start") return ["players", "match", "nutrition"];
  if (note.action === "buy" || note.desk === "transfer" || note.desk === "players") {
    return ["players", "finance", "transfer", "nutrition", "match", "marketing"];
  }
  return [note.desk, "finance"];
}

function relatedDesks(note: StaffAdvice, state: GameState): StaffDesk[] {
  const order = paperDesks(note);
  return order.filter((d) => hiredOf(state, d) || d === note.desk);
}

export function assistantRiskReport(state: GameState, note: StaffAdvice): AssistantRiskReport {
  const judged = judgeAsk(state, note);
  const player = rulingPlayer(state, note);
  const cost = askCost(note, player, state);
  const builders: Record<StaffDesk, () => RiskAngle> = {
    finance: () => financeRisk(state, cost),
    nutrition: () => medicalRisk(state, note),
    players: () => playersRisk(state, note),
    match: () => matchRisk(state, note),
    marketing: () => marketingRisk(state, note),
    sponsor: () => sponsorRisk(state),
    stadium: () => stadiumRisk(state, note),
    transfer: () => transferRisk(state, note),
    assistant: () => financeRisk(state, cost),
  };
  const angles = relatedDesks(note, state).map((desk) => builders[desk]());
  let verdict = judged.verdict;
  let whyKey = judged.whyKey;
  let whyVars = judged.whyVars;
  for (const a of angles) {
    if (worseVerdict(a.verdict, verdict) !== verdict) {
      verdict = a.verdict;
      whyKey = a.whyKey;
      whyVars = a.whyVars;
    }
  }
  return { ask: note, verdict, whyKey, whyVars, cost, angles };
}

export function adviceKey(note: StaffAdvice): string {
  return [
    note.desk,
    note.action,
    note.summaryKey ?? "",
    note.suggestedNutritionPlan ?? "",
    note.suggestedPlayerId ?? "",
    note.suggestedOnId ?? "",
    note.suggestedOffId ?? "",
    note.suggestedBuyPlayerId ?? "",
    note.suggestedProposalId ?? "",
    note.suggestedFormation ?? "",
    note.suggestedCampaignId ?? "",
    String(note.suggestedCost ?? ""),
  ].join(":");
}

/** Stable marks so a vetoed kitchen/ground/buy hides the same consultant card, not only that file. */
export function adviceAskMarks(note: StaffAdvice): string[] {
  const marks = [adviceKey(note)];
  if (note.suggestedNutritionPlan) marks.push(`diet:${note.suggestedNutritionPlan}`);
  if (note.suggestedCampaignId) marks.push(`promo:${note.suggestedCampaignId}`);
  if (note.action === "expand") marks.push("works:expand");
  if (note.action === "train") marks.push("works:train");
  if (note.suggestedBuyPlayerId) marks.push(`buy:${note.suggestedBuyPlayerId}`);
  if (note.suggestedPlayerId && (note.action === "buy" || note.action === "sell" || note.desk === "transfer")) {
    marks.push(`xfer:${note.suggestedPlayerId}`);
  }
  return marks;
}

function withDismissedMarks(state: GameState, marks: string[]): GameState {
  const prev = new Set(state.dismissedAdvice ?? []);
  for (const mark of marks) prev.add(mark);
  return { ...state, dismissedAdvice: [...prev] };
}

export function adviceIsDismissed(state: GameState, note: StaffAdvice): boolean {
  const dismissed = new Set(state.dismissedAdvice ?? []);
  return adviceAskMarks(note).some((mark) => dismissed.has(mark));
}

/** Pass / dismiss only applies when the desk is asking you to do something — not hold or read-only finance warnings. */
export function adviceNeedsAction(note: StaffAdvice): boolean {
  if (note.action === "hold") return false;
  if (note.action === "save") return note.summaryKey === "advice.finance.kitchen";
  return true;
}

export function dismissAdvice(state: GameState, note: StaffAdvice): GameState {
  return withDismissedMarks(state, adviceAskMarks(note));
}

export function dismissRejectedProposal(state: GameState, proposal: ClubProposal): GameState {
  const marks: string[] = [];
  if (proposal.kind === "nutrition" && proposal.nutritionPlan) marks.push(`diet:${proposal.nutritionPlan}`);
  if (proposal.kind === "stadium") marks.push("works:expand");
  if (proposal.kind === "training") marks.push("works:train");
  if (proposal.kind === "marketing" && proposal.campaignId) marks.push(`promo:${proposal.campaignId}`);
  if (proposal.kind === "sponsor" && proposal.offerKey) marks.push(`sponsor:${proposal.offerKey}`);
  return dismissAdvice(withDismissedMarks(state, marks), adviseProposal(state, proposal));
}

export function dismissRejectedDeal(state: GameState, deal: TransferDeal): GameState {
  return withDismissedMarks(state, [`xfer:${deal.playerId}`, `buy:${deal.playerId}`]);
}

export function assistantBrief(state: GameState): AssistantRuling[] {
  const packs: StaffAdvice[][] = [
    financeConsultantNotes(state),
    stadiumConsultantNotes(state),
    sponsorConsultantNotes(state),
    promoConsultantNotes(state),
    nutritionConsultantNotes(state),
    matchConsultantNotes(state),
    playerConsultantNotes(state),
    marketingConsultantNotes(state),
  ];
  const seen = new Set<string>();
  const items: AssistantRuling[] = [];

  const push = (note: StaffAdvice) => {
    const key = `${note.desk}:${note.action}:${note.suggestedBuyPlayerId ?? note.suggestedPlayerId ?? note.suggestedProposalId ?? note.summaryKey ?? note.summary}`;
    if (seen.has(key)) return;
    seen.add(key);
    const judged = judgeAsk(state, note);
    items.push({ desk: note.desk, source: note, ...judged });
  };

  for (const notes of packs) {
    const head = headlineNote(notes);
    if (head) push(head);
  }
  for (const deal of openTransferDeals(state)) {
    push(adviseTransferDeal(state, deal));
  }
  return items.slice(0, 12);
}

export function starterIdsAfterSwap(state: GameState, offId: string, onId: string): string[] {
  const xi = userSquad(state)
    .filter((p) => p.isStarter)
    .sort((a, b) => a.squadOrder - b.squadOrder)
    .map((p) => p.id);
  if (!xi.includes(offId)) return xi;
  return xi.map((id) => (id === offId ? onId : id));
}
