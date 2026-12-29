import { buyPlayer, clubDefaults, prependNews, settlePlayerMove } from "./clubOps";
import { newSigningContract } from "./contracts";
import { assignShirtOnJoin } from "./shirtNumbers";
import { makePlayer } from "./seed";
import { adviseTransferDeal, assistantRiskReport, dismissRejectedDeal, openTransferDeals, SQUAD_MAX, TRANSFER_OPEN_MAX, userSquadSize, windowSigningMax, windowSigningsUsed } from "./staff";
import { applyFormation } from "./tactics";
import { overall } from "./ratings";
import { hashString, mulberry32, pick, randInt } from "./rng";
import type { GameState, Player, TransferDeal, TransferKind } from "./types";

const FREE_AGENT_CAP = 20;

export const SUMMER_WINDOW = { name: "Summer", startDay: 1, endDay: 28 } as const;
export const WINTER_WINDOW = { name: "Winter", startDay: 168, endDay: 196 } as const;

export type TransferWindowInfo = {
  open: boolean;
  name: "Summer" | "Winter" | null;
  startDay: number | null;
  endDay: number | null;
  nextLabel: string;
};

export function transferWindow(state: GameState): TransferWindowInfo {
  const day = state.day;
  if (day >= SUMMER_WINDOW.startDay && day <= SUMMER_WINDOW.endDay) {
    return {
      open: true,
      name: "Summer",
      startDay: SUMMER_WINDOW.startDay,
      endDay: SUMMER_WINDOW.endDay,
      nextLabel: `Closes on day ${SUMMER_WINDOW.endDay}`,
    };
  }
  if (day >= WINTER_WINDOW.startDay && day <= WINTER_WINDOW.endDay) {
    return {
      open: true,
      name: "Winter",
      startDay: WINTER_WINDOW.startDay,
      endDay: WINTER_WINDOW.endDay,
      nextLabel: `Closes on day ${WINTER_WINDOW.endDay}`,
    };
  }
  if (day < WINTER_WINDOW.startDay) {
    return {
      open: false,
      name: null,
      startDay: null,
      endDay: null,
      nextLabel: `Winter window opens day ${WINTER_WINDOW.startDay}`,
    };
  }
  return {
    open: false,
    name: null,
    startDay: null,
    endDay: null,
    nextLabel: "Next window is next season's summer (days 1–28)",
  };
}

export function isTransferWindowOpen(state: GameState): boolean {
  return transferWindow(state).open;
}

export function askingFee(player: Player): number {
  if (player.clubId === "free-agent") return Math.round(player.value * 0.65);
  return Math.round(player.value * 1.05);
}

export function loanFee(player: Player): number {
  return Math.max(5000, Math.round(player.value * 0.1));
}

export function evaluateFeeOffer(
  asking: number,
  offer: number,
  rng: () => number,
): { decision: "accept" | "counter" | "reject"; counterFee: number } {
  const ratio = asking <= 0 ? 1 : offer / asking;
  if (ratio >= 0.97) return { decision: "accept", counterFee: offer };
  if (ratio >= 0.72) {
    const mid = Math.round((offer + asking) / 2);
    const jitter = Math.round((rng() - 0.5) * asking * 0.04);
    return { decision: "counter", counterFee: Math.max(offer + 1, mid + jitter) };
  }
  return { decision: "reject", counterFee: asking };
}

function assertWindow(state: GameState): void {
  if (!isTransferWindowOpen(state)) {
    throw new Error("The transfer window is closed");
  }
}

function assertOpenFileRoom(state: GameState): void {
  if (openTransferDeals(state).length >= TRANSFER_OPEN_MAX) {
    throw new Error(`Sporting director: max ${TRANSFER_OPEN_MAX} open transfer files.`);
  }
}

function assertCanRegister(state: GameState): void {
  if (userSquadSize(state) >= SQUAD_MAX) {
    throw new Error(`Sporting director: squad cap is ${SQUAD_MAX}.`);
  }
  if (isTransferWindowOpen(state) && windowSigningsUsed(state) >= windowSigningMax(state)) {
    throw new Error(`Sporting director: this window allows ${windowSigningMax(state)} arrivals.`);
  }
}

function activeDeals(state: GameState): TransferDeal[] {
  return (state.transferDeals ?? []).filter((d) => d.status === "open" || d.status === "counter");
}

function upsertDeal(state: GameState, deal: TransferDeal): GameState {
  const rest = (state.transferDeals ?? []).filter((d) => d.id !== deal.id);
  return { ...state, transferDeals: [deal, ...rest].slice(0, 60) };
}

function clubName(state: GameState, id: string): string {
  if (id === "free-agent") return "free agency";
  return state.clubs.find((c) => c.id === id)?.name ?? id;
}

function userFitCount(state: GameState, exceptId?: string): number {
  return state.players.filter(
    (p) => p.clubId === state.userClubId && p.injuredDays <= 0 && p.id !== exceptId,
  ).length;
}

function assertCanLosePlayer(state: GameState, playerId: string): void {
  if (userFitCount(state, playerId) < 14) throw new Error("Keep at least 14 fit players");
}

function rngFor(state: GameState, salt: string): () => number {
  return mulberry32(hashString(`${state.saveId}:xfer:${salt}:${state.day}`));
}

function replyWait(state: GameState, salt: string): number {
  return randInt(rngFor(state, salt), 2, 3);
}

export function dealAwaitingTable(deal: TransferDeal, day: number): boolean {
  return (deal.status === "open" || deal.status === "counter") && (deal.resolveOnDay ?? 0) > day && Boolean(deal.queued);
}

function assertNotWaiting(state: GameState, deal: TransferDeal): void {
  if (dealAwaitingTable(deal, state.day)) {
    throw new Error(`Wait until day ${deal.resolveOnDay} — no decision until you advance the calendar.`);
  }
}

function lodgeDeal(state: GameState, deal: TransferDeal, queued: NonNullable<TransferDeal["queued"]>, title: string): GameState {
  const resolveOnDay = state.day + replyWait(state, `${deal.id}:${queued}`);
  const lodged: TransferDeal = {
    ...deal,
    queued,
    resolveOnDay,
    note: `${deal.note} · ${queued === "their_reply" ? "They reply" : "Board sits"} day ${resolveOnDay}.`,
  };
  return {
    ...upsertDeal(state, lodged),
    news: prependNews(state.news, {
      id: `${lodged.id}-lodge`,
      day: state.day,
      title,
      body: lodged.note,
    }),
  };
}

export function proposeBuy(state: GameState, playerId: string, fee: number): GameState {
  assertWindow(state);
  assertOpenFileRoom(state);
  assertCanRegister(state);
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new Error("Player not found");
  if (player.clubId === state.userClubId) throw new Error("Already at your club");
  if (player.loanedFromClubId) throw new Error("That player is already out on loan");
  const offer = Math.max(0, Math.round(fee));
  const asking = askingFee(player);
  const deal: TransferDeal = {
    id: `${state.saveId}-buy-${playerId}-${state.day}-${Date.now()}`,
    kind: "buy",
    status: "open",
    fromClubId: player.clubId,
    toClubId: state.userClubId,
    playerId,
    fee: offer,
    askingFee: asking,
    incoming: false,
    submittedDay: state.day,
    note: `Bid ${offer.toLocaleString()} for ${player.name}`,
  };
  return lodgeDeal(state, deal, "their_reply", `Bid filed: ${player.name}`);
}

export function proposeLoan(state: GameState, playerId: string, fee: number, loanDays: number): GameState {
  assertWindow(state);
  assertOpenFileRoom(state);
  assertCanRegister(state);
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new Error("Player not found");
  if (player.clubId === state.userClubId || player.clubId === "free-agent") {
    throw new Error("Loans are only for contracted players at other clubs");
  }
  if (player.loanedFromClubId) throw new Error("That player is already out on loan");
  const days = loanDays === 180 ? 180 : 90;
  const asking = loanFee(player);
  const deal: TransferDeal = {
    id: `${state.saveId}-loan-${playerId}-${state.day}-${Date.now()}`,
    kind: "loan",
    status: "open",
    fromClubId: player.clubId,
    toClubId: state.userClubId,
    playerId,
    fee: Math.max(0, Math.round(fee)),
    askingFee: asking,
    loanDays: days,
    incoming: false,
    submittedDay: state.day,
    note: `${days}-day loan bid for ${player.name}`,
  };
  return lodgeDeal(state, deal, "their_reply", `Loan bid: ${player.name}`);
}

export function proposeTrade(
  state: GameState,
  playerId: string,
  tradePlayerId: string,
  cash: number,
): GameState {
  assertWindow(state);
  assertOpenFileRoom(state);
  assertCanRegister(state);
  const target = state.players.find((p) => p.id === playerId);
  const ours = state.players.find((p) => p.id === tradePlayerId);
  if (!target || !ours) throw new Error("Player not found");
  if (target.clubId === state.userClubId || target.clubId === "free-agent") {
    throw new Error("Trades need a contracted player at another club");
  }
  if (ours.clubId !== state.userClubId) throw new Error("You can only trade your own player");
  if (target.loanedFromClubId || ours.loanedFromClubId) throw new Error("Loaned players cannot be traded");
  assertCanLosePlayer(state, ours.id);
  const asking = askingFee(target);
  const deal: TransferDeal = {
    id: `${state.saveId}-trade-${playerId}-${state.day}-${Date.now()}`,
    kind: "trade",
    status: "open",
    fromClubId: target.clubId,
    toClubId: state.userClubId,
    playerId,
    fee: Math.max(0, Math.round(cash)),
    askingFee: asking,
    tradePlayerId: ours.id,
    incoming: false,
    submittedDay: state.day,
    note: `Trade ${ours.name} plus cash for ${target.name}`,
  };
  return lodgeDeal(state, deal, "their_reply", `Trade filed: ${target.name}`);
}

function resolveOutgoing(state: GameState, deal: TransferDeal, player: Player): GameState {
  const clear = { ...deal, queued: undefined };
  if (player.clubId === "free-agent") {
    if (deal.fee < Math.round(deal.askingFee * 0.9)) {
      return upsertDeal(state, { ...clear, status: "rejected", note: "The agent wants closer to the asking fee." });
    }
    return buyPlayer(upsertDeal(state, { ...clear, status: "accepted", fee: deal.fee }), player.id, deal.fee);
  }
  const rng = rngFor(state, deal.id);
  if (deal.kind === "trade") {
    const ours = state.players.find((p) => p.id === deal.tradePlayerId);
    if (!ours) throw new Error("Trade piece not found");
    const packageValue = ours.value + deal.fee;
    const want = player.value * 0.92;
    if (packageValue >= want) {
      return completeDeal(upsertDeal(state, { ...clear, status: "accepted" }), deal.id);
    }
    if (packageValue >= want * 0.78) {
      const extra = Math.round(want - ours.value);
      return upsertDeal(state, {
        ...clear,
        status: "counter",
        askingFee: extra,
        queued: undefined,
        resolveOnDay: undefined,
        note: `${clubName(state, player.clubId)} want more cash (${extra.toLocaleString()}).`,
      });
    }
    return upsertDeal(state, { ...clear, status: "rejected", note: "They will not trade for that package." });
  }
  const verdict = evaluateFeeOffer(deal.askingFee, deal.fee, rng);
  if (verdict.decision === "accept") {
    return completeDeal(upsertDeal(state, { ...clear, status: "accepted", fee: deal.fee }), deal.id);
  }
  if (verdict.decision === "counter") {
    return upsertDeal(state, {
      ...clear,
      status: "counter",
      askingFee: verdict.counterFee,
      queued: undefined,
      resolveOnDay: undefined,
      note: `${clubName(state, player.clubId)} counter at ${verdict.counterFee.toLocaleString()}.`,
    });
  }
  return upsertDeal(state, { ...clear, status: "rejected", note: "Offer rejected as too low." });
}

export function counterDeal(state: GameState, dealId: string, fee: number): GameState {
  assertWindow(state);
  const deal = (state.transferDeals ?? []).find((d) => d.id === dealId);
  if (!deal || (deal.status !== "open" && deal.status !== "counter")) {
    throw new Error("No live deal to counter");
  }
  assertNotWaiting(state, deal);
  const nextFee = Math.max(0, Math.round(fee));
  if (deal.incoming) {
    const revised: TransferDeal = {
      ...deal,
      askingFee: nextFee,
      status: "open",
      note: `You countered at ${nextFee.toLocaleString()}.`,
    };
    return lodgeDeal(state, revised, "their_reply", `Counter filed: ${nextFee.toLocaleString()}`);
  }
  const player = state.players.find((p) => p.id === deal.playerId);
  if (!player) throw new Error("Player not found");
  const revised: TransferDeal = {
    ...deal,
    fee: nextFee,
    status: "open",
    note: `Revised bid ${nextFee.toLocaleString()}`,
  };
  return lodgeDeal(state, revised, "their_reply", `Revised bid: ${player.name}`);
}

export function acceptDeal(state: GameState, dealId: string): GameState {
  assertWindow(state);
  const deal = (state.transferDeals ?? []).find((d) => d.id === dealId);
  if (!deal || (deal.status !== "open" && deal.status !== "counter")) {
    throw new Error("No live deal to accept");
  }
  assertNotWaiting(state, deal);
  const fee = deal.status === "counter" && !deal.incoming ? deal.askingFee : deal.fee;
  return lodgeDeal(state, { ...deal, fee, note: `Accept ${fee.toLocaleString()} — waiting on the board.` }, "our_accept", "Board meeting tabled");
}

export function rejectDeal(state: GameState, dealId: string): GameState {
  const deal = (state.transferDeals ?? []).find((d) => d.id === dealId);
  if (!deal || (deal.status !== "open" && deal.status !== "counter")) {
    throw new Error("No live deal to reject");
  }
  assertNotWaiting(state, deal);
  return lodgeDeal(state, { ...deal, note: "Walk-away filed with the board." }, "our_reject", "Walk-away tabled");
}

function settleOurAccept(state: GameState, deal: TransferDeal): GameState {
  const fee = deal.status === "counter" && !deal.incoming ? deal.askingFee : deal.fee;
  if (deal.incoming) {
    try {
      assertCanLosePlayer(state, deal.playerId);
    } catch {
      return dismissRejectedDeal(
        upsertDeal(state, {
          ...deal,
          status: "rejected",
          queued: undefined,
          resolveOnDay: undefined,
          note: "Cannot sell — squad rules block the move.",
        }),
        deal,
      );
    }
    return completeDeal(
      upsertDeal(state, { ...deal, status: "accepted", fee, queued: undefined, resolveOnDay: undefined }),
      deal.id,
    );
  }
  const note = adviseTransferDeal(state, deal);
  const report = assistantRiskReport(state, note);
  if (report.verdict === "veto") {
    return dismissRejectedDeal(
      upsertDeal(state, {
        ...deal,
        status: "rejected",
        queued: undefined,
        resolveOnDay: undefined,
        note: "Department meeting vetoed the deal.",
      }),
      deal,
    );
  }
  return completeDeal(upsertDeal(state, { ...deal, status: "accepted", fee, queued: undefined, resolveOnDay: undefined }), deal.id);
}

function settleIncomingCounterReply(state: GameState, deal: TransferDeal): GameState {
  const rng = rngFor(state, `${deal.id}:in`);
  const buyer = clubDefaults(state.clubs.find((c) => c.id === deal.toClubId)!);
  const nextFee = deal.askingFee;
  const clear = { ...deal, queued: undefined, resolveOnDay: undefined };
  if (nextFee > buyer.balance) {
    return upsertDeal(state, { ...clear, status: "rejected", note: "They cannot fund that counter." });
  }
  const verdict = evaluateFeeOffer(nextFee, deal.fee, rng);
  if (verdict.decision === "reject" || nextFee > deal.fee * 1.25) {
    return upsertDeal(state, { ...clear, status: "rejected", note: "They walked away from the counter." });
  }
  if (verdict.decision === "counter") {
    return upsertDeal(state, {
      ...clear,
      status: "counter",
      fee: verdict.counterFee,
      askingFee: nextFee,
      note: `They come back at ${verdict.counterFee.toLocaleString()}.`,
    });
  }
  return completeDeal(upsertDeal(state, { ...clear, status: "accepted", fee: nextFee, askingFee: nextFee }), deal.id);
}

export function settleDueTransfers(state: GameState, day = state.day): GameState {
  let next = { ...state, day };
  const due = activeDeals(next).filter((d) => (d.resolveOnDay ?? 0) <= day && d.queued);
  for (const deal of due) {
    const live = (next.transferDeals ?? []).find((d) => d.id === deal.id);
    if (!live || (live.status !== "open" && live.status !== "counter")) continue;
    if (live.queued === "our_reject") {
      next = upsertDeal(next, { ...live, status: "rejected", queued: undefined, resolveOnDay: undefined, note: "Deal rejected after the wait." });
      continue;
    }
    if (live.queued === "our_accept") {
      next = settleOurAccept(next, live);
      continue;
    }
    if (live.incoming) {
      next = settleIncomingCounterReply(next, live);
      continue;
    }
    const player = next.players.find((p) => p.id === live.playerId);
    if (!player) {
      next = upsertDeal(next, { ...live, status: "rejected", queued: undefined, note: "Player left the market." });
      continue;
    }
    next = resolveOutgoing(next, live, player);
  }
  return next;
}

function completeDeal(state: GameState, dealId: string): GameState {
  const deal = (state.transferDeals ?? []).find((d) => d.id === dealId);
  if (!deal || deal.status !== "accepted") return state;
  if (deal.kind === "buy") return completeBuyDeal(state, deal);
  if (deal.kind === "loan") return completeLoanDeal(state, deal);
  return completeTradeDeal(state, deal);
}

function completeBuyDeal(state: GameState, deal: TransferDeal): GameState {
  const player = state.players.find((p) => p.id === deal.playerId);
  if (!player) throw new Error("Player not found");
  if (deal.incoming) assertCanLosePlayer(state, player.id);
  const dest = deal.toClubId;
  const originClub = state.clubs.find((c) => c.id === player.clubId);
  const destClub = clubDefaults(state.clubs.find((c) => c.id === dest)!);
  return settlePlayerMove(state, deal.playerId, dest, deal.fee, {
    ledgerKind: dest === state.userClubId ? "transfer_in" : "transfer_out",
    newsTitle: `${player.name} transferred`,
    newsBody: `${destClub.name} signed ${player.name} from ${originClub?.name ?? "free agency"} for ${deal.fee.toLocaleString()}.`,
    moraleDelta: dest === state.userClubId ? 6 : -4,
    patch: { loanedFromClubId: undefined, loanUntilDay: undefined, ...newSigningContract(player, state.season) },
  });
}

function completeLoanDeal(state: GameState, deal: TransferDeal): GameState {
  const player = state.players.find((p) => p.id === deal.playerId);
  if (!player) throw new Error("Player not found");
  if (deal.incoming) assertCanLosePlayer(state, player.id);
  const days = deal.loanDays ?? 90;
  const destClub = clubDefaults(state.clubs.find((c) => c.id === deal.toClubId)!);
  const fromClub = state.clubs.find((c) => c.id === player.clubId);
  return settlePlayerMove(state, deal.playerId, deal.toClubId, deal.fee, {
    ledgerKind: "loan",
    newsTitle: `${player.name} joins on loan`,
    newsBody: `${destClub.name} took ${player.name} on loan from ${fromClub?.name ?? "unknown"} for ${days} days (${deal.fee.toLocaleString()}).`,
    patch: {
      listedForSale: false,
      listedAsking: undefined,
      loanedFromClubId: player.clubId,
      loanUntilDay: state.day + days,
    },
  });
}

function completeTradeDeal(state: GameState, deal: TransferDeal): GameState {
  if (!deal.tradePlayerId) throw new Error("Trade needs a second player");
  const target = state.players.find((p) => p.id === deal.playerId);
  const piece = state.players.find((p) => p.id === deal.tradePlayerId);
  if (!target || !piece) throw new Error("Player not found");
  if (deal.incoming) assertCanLosePlayer(state, target.id);
  else assertCanLosePlayer(state, piece.id);

  const userReceivesTarget = deal.toClubId === state.userClubId;
  const first = settlePlayerMove(state, target.id, deal.toClubId, deal.fee, {
    ledgerKind: userReceivesTarget ? "transfer_in" : "transfer_out",
    newsTitle: `Trade: ${target.name} moves`,
    newsBody: `${clubName(state, deal.toClubId)} get ${target.name}; ${clubName(state, deal.fromClubId)} get ${piece.name}${deal.fee ? ` plus ${deal.fee.toLocaleString()}` : ""}.`,
    patch: { loanedFromClubId: undefined, loanUntilDay: undefined },
  });
  const destForPiece = deal.fromClubId;
  let players = first.players.map((p) =>
    p.id === piece.id
      ? { ...p, clubId: destForPiece, isStarter: false, loanedFromClubId: undefined, loanUntilDay: undefined }
      : p,
  );
  players = assignShirtOnJoin(players, piece.id, destForPiece);
  const a = first.clubs.find((c) => c.id === destForPiece);
  const b = first.clubs.find((c) => c.id === piece.clubId);
  if (a) players = applyFormation(players, a.id, a.formation);
  if (b && b.id !== destForPiece) players = applyFormation(players, b.id, b.formation);
  return { ...first, players };
}

export function returnDueLoans(state: GameState, day = state.day): GameState {
  const due = state.players.filter((p) => p.loanedFromClubId && (p.loanUntilDay ?? 0) <= day);
  let next = state;
  for (const player of due) {
    const homeId = player.loanedFromClubId!;
    const host = next.clubs.find((c) => c.id === player.clubId);
    next = settlePlayerMove(next, player.id, homeId, 0, {
      ledgerKind: "loan",
      newsTitle: `${player.name} returns`,
      newsBody: `${player.name} went back to ${clubName(next, homeId)} after the loan at ${host?.name ?? "the host club"}.`,
      patch: { loanedFromClubId: undefined, loanUntilDay: undefined },
    });
  }
  return next;
}

export function expireOpenDeals(state: GameState): GameState {
  const deals = (state.transferDeals ?? []).map((d) =>
    d.status === "open" || d.status === "counter" ? { ...d, status: "expired" as const, note: "Window closed." } : d,
  );
  return { ...state, transferDeals: deals };
}

function alreadyTalking(state: GameState, playerId: string): boolean {
  return activeDeals(state).some((d) => d.playerId === playerId || d.tradePlayerId === playerId);
}

export function generateIncomingOffers(state: GameState, rng: () => number): GameState {
  if (!isTransferWindowOpen(state)) return state;
  if (openTransferDeals(state).length >= TRANSFER_OPEN_MAX) return state;
  const listed = state.players.filter(
    (p) =>
      p.clubId === state.userClubId &&
      p.listedForSale &&
      !p.loanedFromClubId &&
      p.injuredDays <= 0 &&
      !alreadyTalking(state, p.id) &&
      userFitCount(state, p.id) >= 14,
  );
  const pool = state.players.filter(
    (p) =>
      p.clubId === state.userClubId &&
      !p.loanedFromClubId &&
      p.injuredDays <= 0 &&
      !alreadyTalking(state, p.id) &&
      userFitCount(state, p.id) >= 14,
  );
  if (!pool.length) return state;
  if (listed.length) {
    if (rng() > 0.88) return state;
  } else if (rng() > 0.32) {
    return state;
  }
  const player = pick(rng, listed.length ? listed : pool);
  const clubs = state.clubs.filter((c) => c.id !== state.userClubId && c.balance > 50_000);
  if (!clubs.length) return state;
  const bidder = pick(rng, clubs);
  const roll = rng();
  let kind: TransferKind = "buy";
  if (!player.listedForSale) {
    if (roll > 0.72) kind = "loan";
    else if (roll > 0.5) kind = "trade";
  }

  let tradePlayerId: string | undefined;
  const listedAsk = player.listedAsking ?? askingFee(player);
  let fee = Math.min(bidder.balance, Math.round((player.listedForSale ? listedAsk : player.value) * (0.78 + rng() * 0.28)));
  let asking = player.listedForSale ? listedAsk : askingFee(player);
  let loanDays: number | undefined;
  let note = `${bidder.name} bid ${fee.toLocaleString()} for ${player.name}.`;

  if (kind === "loan") {
    fee = Math.round(loanFee(player) * (0.8 + rng() * 0.4));
    asking = loanFee(player);
    loanDays = rng() > 0.5 ? 180 : 90;
    note = `${bidder.name} want ${player.name} on a ${loanDays}-day loan (${fee.toLocaleString()}).`;
  }
  if (kind === "trade") {
    const theirs = state.players.filter(
      (p) => p.clubId === bidder.id && !p.isStarter && !p.loanedFromClubId && p.position === player.position,
    );
    const fallback = state.players.filter((p) => p.clubId === bidder.id && !p.isStarter && !p.loanedFromClubId);
    const piece = (theirs.length ? theirs : fallback).sort((a, b) => Math.abs(a.value - player.value) - Math.abs(b.value - player.value))[0];
    if (!piece) kind = "buy";
    else {
      tradePlayerId = piece.id;
      fee = Math.max(0, Math.round(player.value - piece.value));
      note = `${bidder.name} offer ${piece.name}${fee ? ` plus ${fee.toLocaleString()}` : ""} for ${player.name}.`;
    }
  }

  fee = Math.min(fee, Math.max(0, bidder.balance));

  const deal: TransferDeal = {
    id: `${state.saveId}-in-${player.id}-${state.day}-${randInt(rng, 1, 9999)}`,
    kind,
    status: "open",
    fromClubId: state.userClubId,
    toClubId: bidder.id,
    playerId: player.id,
    fee,
    askingFee: asking,
    loanDays,
    tradePlayerId,
    incoming: true,
    submittedDay: state.day,
    note,
  };
  return {
    ...upsertDeal(state, deal),
    news: prependNews(state.news, {
        id: deal.id,
        day: state.day,
        title: `Bid in for ${player.name}`,
        body: note,
      }),
  };
}

export function spawnMarketPlayers(state: GameState, day = state.day): GameState {
  const rng = mulberry32(hashString(`${state.saveId}:fa-spawn:${day}`));
  const open = isTransferWindowOpen({ ...state, day });
  const count = open ? randInt(rng, 1, 2) : 1;
  if (!count) return pruneFreeAgents(state);

  const spawned: Player[] = [];
  for (let i = 0; i < count; i += 1) {
    const reputation = randInt(rng, 42, 82);
    const index = randInt(rng, 0, 19);
    const player = makePlayer(
      rng,
      {
        id: "free-agent",
        name: "Free agent",
        shortName: "FA",
        color: "#64748b",
        reputation,
        stadiumCapacity: 0,
        ticketPrice: 0,
        balance: 0,
      },
      index,
      state.season,
    );
    spawned.push({
      ...player,
      id: `${state.saveId}-fa-${day}-${i}-${randInt(rng, 1, 9999)}`,
      clubId: "free-agent",
      isStarter: false,
      shirtNumber: 0,
    });
  }

  const names = spawned.map((p) => p.name).join(", ");
  return pruneFreeAgents({
    ...state,
    players: [...state.players, ...spawned],
    news: prependNews(state.news, {
        id: `${state.saveId}-fa-${day}`,
        day,
        title: count === 1 ? "New name on the market" : "New names on the market",
        body: `${names} ${count === 1 ? "is" : "are"} available as a free agent.`,
      }),
  });
}

function pruneFreeAgents(state: GameState): GameState {
  const protectedIds = new Set(
    activeDeals(state).flatMap((d) => [d.playerId, d.tradePlayerId].filter(Boolean) as string[]),
  );
  const agents = state.players.filter((p) => p.clubId === "free-agent");
  const overflow = agents.length - FREE_AGENT_CAP;
  if (overflow <= 0) return state;
  const drop = new Set(
    agents.filter((p) => !protectedIds.has(p.id)).slice(0, overflow).map((p) => p.id),
  );
  if (!drop.size) return state;
  return { ...state, players: state.players.filter((p) => !drop.has(p.id)) };
}

/**
 * Computer clubs shop once per window (on its last day): each club in credit signs the best free agent
 * it can afford who beats its weakest starter in that position. Fee = 25% of value, plus the usual wage.
 */
export function aiSignings(state: GameState): GameState {
  const guests = new Set(state.guestClubIds ?? []);
  let players = state.players;
  let clubs = state.clubs;
  const signed: string[] = [];
  for (const club of state.clubs) {
    if (club.id === state.userClubId || guests.has(club.id) || club.balance <= 0) continue;
    const starters = players.filter((p) => p.clubId === club.id && p.isStarter);
    const weakest = [...starters].sort((a, b) => overall(a) - overall(b))[0];
    if (!weakest) continue;
    const fee = (p: Player) => Math.round(p.value * 0.25);
    const target = players
      .filter((p) => p.clubId === "free-agent" && p.position === weakest.position && overall(p) > overall(weakest))
      .filter((p) => fee(p) <= club.balance * 0.4)
      .sort((a, b) => overall(b) - overall(a))[0];
    if (!target) continue;
    players = players.map((p) =>
      p.id === target.id
        ? { ...p, clubId: club.id, isStarter: true, squadOrder: weakest.squadOrder }
        : p.id === weakest.id
          ? { ...p, isStarter: false }
          : p,
    );
    players = assignShirtOnJoin(players, target.id, club.id);
    clubs = clubs.map((c) => (c.id === club.id ? { ...c, balance: c.balance - fee(target) } : c));
    signed.push(`${club.shortName}: ${target.name}`);
  }
  if (!signed.length) return state;
  return {
    ...state,
    players,
    clubs,
    news: prependNews(state.news, {
      id: `${state.saveId}-ai-sign-${state.day}`,
      day: state.day,
      title: "Around the league: deadline signings",
      body: signed.join(" · "),
    }),
  };
}

export function processTransferDay(state: GameState, day: number): GameState {
  let next = returnDueLoans({ ...state, day }, day);
  next = settleDueTransfers(next, day);
  if (!isTransferWindowOpen(next)) next = expireOpenDeals(next);
  else next = generateIncomingOffers(next, mulberry32(hashString(`${next.saveId}:inoffers:${day}`)));
  if (transferWindow(next).endDay === day) next = aiSignings(next);
  return spawnMarketPlayers(next, day);
}

export function liveIncomingDeals(state: GameState): TransferDeal[] {
  return activeDeals(state).filter((d) => d.incoming);
}

export function liveOutgoingDeals(state: GameState): TransferDeal[] {
  return activeDeals(state).filter((d) => !d.incoming);
}

export const COMPARE_KEYS = [
  "pace",
  "shooting",
  "passing",
  "dribbling",
  "defending",
  "physical",
  "goalkeeping",
] as const;
