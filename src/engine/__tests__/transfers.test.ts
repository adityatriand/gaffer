import { describe, expect, it } from "vitest";
import { mulberry32 } from "../rng";
import { createNewGame } from "../seed";
import {
  acceptDeal,
  askingFee,
  generateIncomingOffers,
  isTransferWindowOpen,
  loanFee,
  processTransferDay,
  proposeBuy,
  proposeLoan,
  proposeTrade,
  returnDueLoans,
  settleDueTransfers,
  spawnMarketPlayers,
  transferWindow,
} from "../transfers";

function fresh() {
  return createNewGame({
    userClubId: "merdeka-united",
    managerName: "Gaffer",
    saveId: "xfer-1",
  });
}

function afterReply(state: ReturnType<typeof fresh>) {
  const deal = (state.transferDeals ?? []).find((d) => d.status === "open" || d.status === "counter");
  const day = Math.max(state.day, deal?.resolveOnDay ?? state.day + 3);
  return settleDueTransfers({ ...state, day }, day);
}

describe("transfers", () => {
  it("opens in summer and winter, closed mid-season", () => {
    const state = fresh();
    expect(state.day).toBe(1);
    expect(isTransferWindowOpen(state)).toBe(true);
    expect(transferWindow(state).name).toBe("Summer");
    expect(isTransferWindowOpen({ ...state, day: 40 })).toBe(false);
    expect(isTransferWindowOpen({ ...state, day: 180 })).toBe(true);
    expect(transferWindow({ ...state, day: 180 }).name).toBe("Winter");
  });

  it("blocks bids when the window is shut", () => {
    const state = { ...fresh(), day: 40 };
    const target = state.players.find((p) => p.clubId !== state.userClubId && p.clubId !== "free-agent")!;
    expect(() => proposeBuy(state, target.id, askingFee(target))).toThrow(/window is closed/i);
  });

  it("accepts a buy at asking fee", () => {
    const state = fresh();
    const target = state.players
      .filter((p) => p.clubId !== state.userClubId && p.clubId !== "free-agent")
      .sort((a, b) => a.value - b.value)[0]!;
    const filed = proposeBuy(state, target.id, askingFee(target));
    expect(filed.players.find((p) => p.id === target.id)!.clubId).toBe(target.clubId);
    expect(filed.transferDeals?.[0]?.queued).toBe("their_reply");
    expect(filed.transferDeals?.[0]?.resolveOnDay).toBeGreaterThanOrEqual(state.day + 2);
    const next = afterReply(filed);
    expect(next.players.find((p) => p.id === target.id)!.clubId).toBe(state.userClubId);
    expect(next.transferDeals?.some((d) => d.status === "accepted" && d.playerId === target.id)).toBe(true);
  });

  it("rejects a token bid and counters a mid bid", () => {
    const state = fresh();
    const target = state.players
      .filter((p) => p.clubId !== state.userClubId && p.clubId !== "free-agent")
      .sort((a, b) => b.value - a.value)[0]!;
    const low = afterReply(proposeBuy(state, target.id, 1));
    expect(low.players.find((p) => p.id === target.id)!.clubId).toBe(target.clubId);
    expect(low.transferDeals?.[0]?.status).toBe("rejected");

    const mid = afterReply(proposeBuy(state, target.id, Math.round(askingFee(target) * 0.8)));
    expect(mid.players.find((p) => p.id === target.id)!.clubId).toBe(target.clubId);
    expect(["counter", "accepted"]).toContain(mid.transferDeals?.[0]?.status);
  });

  it("loans a player and returns them when due", () => {
    const state = fresh();
    const target = state.players.filter(
      (p) => p.clubId !== state.userClubId && p.clubId !== "free-agent" && !p.isStarter,
    )[0]!;
    const filed = proposeLoan(state, target.id, loanFee(target) * 2, 90);
    expect(filed.players.find((p) => p.id === target.id)!.clubId).toBe(target.clubId);
    const next = afterReply(filed);
    const signed = next.players.find((p) => p.id === target.id)!;
    expect(signed.clubId).toBe(state.userClubId);
    expect(signed.loanedFromClubId).toBe(target.clubId);
    expect(signed.loanUntilDay).toBe(next.day + 90);

    const back = returnDueLoans({ ...next, day: signed.loanUntilDay! }, signed.loanUntilDay!);
    const home = back.players.find((p) => p.id === target.id)!;
    expect(home.clubId).toBe(target.clubId);
    expect(home.loanedFromClubId).toBeUndefined();
  });

  it("completes a trade when values line up", () => {
    const state = fresh();
    const target = state.players
      .filter((p) => p.clubId !== state.userClubId && p.clubId !== "free-agent")
      .sort((a, b) => a.value - b.value)[0]!;
    const ours = state.players
      .filter((p) => p.clubId === state.userClubId && !p.isStarter && p.position !== "GK")
      .sort((a, b) => b.value - a.value)[0]!;
    const filed = proposeTrade(state, target.id, ours.id, Math.max(0, target.value));
    expect(filed.players.find((p) => p.id === target.id)!.clubId).toBe(target.clubId);
    const next = afterReply(filed);
    expect(next.players.find((p) => p.id === target.id)!.clubId).toBe(state.userClubId);
    expect(next.players.find((p) => p.id === ours.id)!.clubId).toBe(target.clubId);
  });

  it("can accept an incoming AI bid", () => {
    const state = fresh();
    let next = state;
    let deal = undefined as NonNullable<(typeof state)["transferDeals"]>[number] | undefined;
    for (let i = 1; i < 80; i += 1) {
      next = generateIncomingOffers(state, mulberry32(i * 7919));
      deal = (next.transferDeals ?? []).find((d) => d.incoming && d.status === "open");
      if (deal) break;
    }
    expect(deal).toBeTruthy();
    const filed = acceptDeal(next, deal!.id);
    expect(filed.players.find((p) => p.id === deal!.playerId)!.clubId).toBe(state.userClubId);
    expect(filed.transferDeals?.find((d) => d.id === deal!.id)?.queued).toBe("our_accept");
    const done = afterReply(filed);
    expect(["buy", "loan", "trade"]).toContain(deal!.kind);
    if (deal!.kind === "buy" || deal!.kind === "loan") {
      expect(done.players.find((p) => p.id === deal!.playerId)!.clubId).toBe(deal!.toClubId);
    }
  });

  it("expires open deals once the window shuts", () => {
    const state = fresh();
    const target = state.players.filter((p) => p.clubId !== state.userClubId && p.clubId !== "free-agent")[0]!;
    const bid = proposeBuy(state, target.id, Math.round(askingFee(target) * 0.8));
    const live = bid.transferDeals?.filter((d) => d.status === "open" || d.status === "counter") ?? [];
    if (!live.length) return;
    const closed = processTransferDay({ ...bid, day: 40 }, 40);
    expect(closed.transferDeals?.every((d) => d.status !== "open" && d.status !== "counter")).toBe(true);
  });

  it("spawns free agents on a window day", () => {
    const state = fresh();
    const before = state.players.filter((p) => p.clubId === "free-agent").length;
    const next = spawnMarketPlayers(state, state.day);
    const agents = next.players.filter((p) => p.clubId === "free-agent");
    expect(agents.length).toBeGreaterThan(before);
    expect(next.news[0]?.title.toLowerCase()).toMatch(/market/);
  });
});
