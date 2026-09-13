import { describe, expect, it } from "vitest";
import { createNewGame } from "../seed";
import {
  adviseBuyPosition,
  adviseSellPlayer,
  adviseTransferDeal,
  adviseXiChange,
  playerConsultantNotes,
  seedStaff,
  staffOf,
  starterIdsAfterSwap,
  financeConsultantNotes,
  stadiumConsultantNotes,
  sponsorConsultantNotes,
  matchConsultantNotes,
  financeHealth,
  promoConsultantNotes,
  nutritionConsultantNotes,
  assistantBrief,
  assistantRiskReport,
  isMoneyOutAdvice,
  dismissAdvice,
  adviceNeedsAction,
  adviceIsDismissed,
  fireStaff,
  hireStaff,
  hydrateStaff,
  STAFF_DESKS,
  STAFF_MARKET_PER_DESK,
} from "../staff";
import { signSponsorship, userWageBill } from "../clubOps";
import { offerIncomingSponsorship, proposeNutrition, resolveDueProposals } from "../worldSim";
import { dugoutAdvice, startLiveMatch } from "../liveMatch";
import { userFixtureOnMatchday } from "../matchSim";
import { askingFee, proposeBuy } from "../transfers";
import { overall } from "../ratings";
import { distinctSectorKeys, sameSectorKeys, firstBrand } from "./brandHelp";

describe("staff desks", () => {
  it("seeds a head for every desk", () => {
    const staff = seedStaff("staff-1");
    expect(staff.map((s) => s.desk).sort()).toEqual(
      ["assistant", "finance", "marketing", "match", "nutrition", "players", "sponsor", "stadium", "transfer"].sort(),
    );
    const state = createNewGame({ userClubId: "merdeka-united", managerName: "Boss", saveId: "staff-1" });
    expect(staffOf(state, "sponsor").name.length).toBeGreaterThan(2);
    expect(staff.every((s) => (s.wage ?? 0) > 0)).toBe(true);
    expect((state.staffMarket ?? []).length).toBe(STAFF_DESKS.length * STAFF_MARKET_PER_DESK);
    expect((state.staffMarket ?? []).filter((c) => c.desk === "sponsor").length).toBe(STAFF_MARKET_PER_DESK);
  });

  it("allows three shirt partners then blocks a fourth", () => {
    let state = createNewGame({
      userClubId: "pearl-city",
      managerName: "Caps",
      saveId: "staff-cap-1",
    });
    state = {
      ...state,
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, reputation: 90 } : c)),
    };
    const shirts = distinctSectorKeys(state, 5);
    state = signSponsorship(state, shirts[0]!, undefined, "shirt");
    state = signSponsorship(state, shirts[1]!, undefined, "shirt");
    state = signSponsorship(state, shirts[2]!, undefined, "shirt");
    expect(state.sponsorships?.filter((s) => s.isActive && s.slot === "shirt").length).toBe(3);
    expect(() => signSponsorship(state, shirts[3]!, undefined, "shirt")).toThrow(/shirt/i);
    state = signSponsorship(state, shirts[4]!);
    expect(state.sponsorships?.filter((s) => s.isActive).length).toBe(4);
  });

  it("blocks two travel brands even on different inventory", () => {
    let state = createNewGame({
      userClubId: "pearl-city",
      managerName: "SectorStaff",
      saveId: "staff-sector-1",
    });
    state = {
      ...state,
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, reputation: 90 } : c)),
    };
    const pair = sameSectorKeys(state);
    state = signSponsorship(state, pair[0]!);
    expect(() => signSponsorship(state, pair[1]!)).toThrow(/sector/i);
  });

  it("flags a tiring starter for a sub", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "LiveStaff",
      saveId: "staff-match-1",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    let match = startLiveMatch(state, fx.id);
    const off = match.userClubId === match.homeClubId ? match.homeXiIds[4]! : match.awayXiIds[4]!;
    match = { ...match, fitnessNow: { ...match.fitnessNow, [off]: 40 } };
    const tip = dugoutAdvice(state, match);
    expect(tip?.action).toBe("sub");
    expect(tip?.suggestedOffId).toBe(off);
    expect(tip?.suggestedOnId).toBeTruthy();
  });

  it("recommends a live shape when the opponent goes all-out", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "ShapeTip",
      saveId: "staff-match-shape-live",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    let match = startLiveMatch(state, fx.id);
    const userHome = match.userClubId === match.homeClubId;
    const ids = userHome ? match.homeXiIds : match.awayXiIds;
    match = {
      ...match,
      minute: 24,
      fitnessNow: Object.fromEntries(ids.map((id) => [id, 90])),
      awayFormation: userHome ? "3-4-3" : match.awayFormation,
      homeFormation: userHome ? match.homeFormation : "3-4-3",
      awayTactics: userHome ? { ...match.awayTactics, mentality: "all-out" } : match.awayTactics,
      homeTactics: userHome ? match.homeTactics : { ...match.homeTactics, mentality: "all-out" },
    };
    const shape = dugoutAdvice(state, match);
    expect(shape?.action).toBe("shape");
    expect(shape?.summaryKey).toBe("advice.match.vsAttack");
    expect(shape?.suggestedFormation).toBeTruthy();
  });

  it("flags a passenger attacker with no involvement", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "QuietTip",
      saveId: "staff-match-quiet",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    let match = startLiveMatch(state, fx.id);
    const ids = match.userClubId === match.homeClubId ? match.homeXiIds : match.awayXiIds;
    const quiet = ids
      .map((id) => state.players.find((p) => p.id === id)!)
      .find((p) => p.position === "FW")!;
    match = {
      ...match,
      minute: 40,
      minutesPlayed: Object.fromEntries(ids.map((id) => [id, 40])),
      fitnessNow: Object.fromEntries(ids.map((id) => [id, 88])),
      playerStats: Object.fromEntries(
        ids.map((id) => [
          id,
          {
            goals: 0,
            shots: id === quiet.id ? 0 : 2,
            touches: id === quiet.id ? 0 : 8,
            yellow: false,
            red: false,
          },
        ]),
      ),
    };
    const tip = dugoutAdvice(state, match);
    expect(tip?.action).toBe("sub");
    expect(tip?.summaryKey).toBe("advice.match.quiet");
    expect(tip?.suggestedOffId).toBe(quiet.id);
    expect(tip?.suggestedOnId).toBeTruthy();
  });

  it("flags a passenger defender with no involvement", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "QuietDf",
      saveId: "staff-match-quiet-df",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    let match = startLiveMatch(state, fx.id);
    const ids = match.userClubId === match.homeClubId ? match.homeXiIds : match.awayXiIds;
    const quietDf = ids
      .map((id) => state.players.find((p) => p.id === id)!)
      .find((p) => p.position === "DF")!;
    match = {
      ...match,
      minute: 40,
      minutesPlayed: Object.fromEntries(ids.map((id) => [id, 40])),
      fitnessNow: Object.fromEntries(ids.map((id) => [id, 88])),
      playerStats: Object.fromEntries(
        ids.map((id) => [
          id,
          {
            goals: 0,
            shots: 0,
            touches: id === quietDf.id ? 0 : 8,
            yellow: false,
            red: false,
          },
        ]),
      ),
    };
    const dfTip = dugoutAdvice(state, match);
    expect(dfTip?.action).toBe("sub");
    expect(dfTip?.summaryKey).toBe("advice.match.quiet");
    expect(dfTip?.suggestedOffId).toBe(quietDf.id);
  });

  it("flags a leaking defender when the side is conceding", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "LeakDf",
      saveId: "staff-match-leak-df",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    let match = startLiveMatch(state, fx.id);
    const ids = match.userClubId === match.homeClubId ? match.homeXiIds : match.awayXiIds;
    const leak = ids.map((id) => state.players.find((p) => p.id === id)!).find((p) => p.position === "DF")!;
    const userIsHome = match.userClubId === match.homeClubId;
    match = {
      ...match,
      minute: 40,
      homeGoals: userIsHome ? 0 : 2,
      awayGoals: userIsHome ? 2 : 0,
      minutesPlayed: Object.fromEntries(ids.map((id) => [id, 40])),
      fitnessNow: Object.fromEntries(ids.map((id) => [id, 88])),
      playerStats: Object.fromEntries(
        ids.map((id) => [
          id,
          {
            goals: 0,
            shots: 0,
            touches: id === leak.id ? 5 : 14,
            yellow: false,
            red: false,
          },
        ]),
      ),
    };
    const leakTip = dugoutAdvice(state, match);
    expect(leakTip?.action).toBe("sub");
    expect(leakTip?.summaryKey).toBe("advice.match.exposed");
    expect(leakTip?.suggestedOffId).toBe(leak.id);
  });

  it("flags a wasteful attacker with shots but no goals", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "WasteTip",
      saveId: "staff-match-waste",
    });
    const fx = userFixtureOnMatchday(state, 1)!;
    let match = startLiveMatch(state, fx.id);
    const ids = match.userClubId === match.homeClubId ? match.homeXiIds : match.awayXiIds;
    const waste = ids
      .map((id) => state.players.find((p) => p.id === id)!)
      .find((p) => p.position === "FW")!;
    const userIsHome = match.userClubId === match.homeClubId;
    match = {
      ...match,
      minute: 40,
      homeGoals: userIsHome ? 0 : 1,
      awayGoals: userIsHome ? 1 : 0,
      minutesPlayed: Object.fromEntries(ids.map((id) => [id, 40])),
      fitnessNow: Object.fromEntries(ids.map((id) => [id, 88])),
      playerStats: Object.fromEntries(
        ids.map((id) => [
          id,
          {
            goals: 0,
            shots: id === waste.id ? 4 : 1,
            touches: id === waste.id ? 10 : 6,
            yellow: false,
            red: false,
          },
        ]),
      ),
    };
    const tip = dugoutAdvice(state, match);
    expect(tip?.action).toBe("sub");
    expect(tip?.summaryKey).toBe("advice.match.waste");
    expect(tip?.suggestedOffId).toBe(waste.id);
  });

  it("caps open transfer files", () => {
    let state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "XferCap",
      saveId: "staff-xfer-1",
    });
    const others = state.players.filter((p) => p.clubId !== state.userClubId && p.clubId !== "free-agent" && !p.loanedFromClubId);
    state = proposeBuy(state, others[0]!.id, Math.round(askingFee(others[0]!) * 0.85));
    state = proposeBuy(state, others[1]!.id, Math.round(askingFee(others[1]!) * 0.85));
    state = proposeBuy(state, others[2]!.id, Math.round(askingFee(others[2]!) * 0.85));
    expect(() => proposeBuy(state, others[3]!.id, Math.round(askingFee(others[3]!) * 0.85))).toThrow(/open transfer files/i);
  });

  it("recommends an XI swap for an injured starter", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "XiTip",
      saveId: "staff-xi-1",
    });
    const starter = state.players.find((p) => p.clubId === state.userClubId && p.isStarter)!;
    const patched = {
      ...state,
      players: state.players.map((p) => (p.id === starter.id ? { ...p, injuredDays: 12 } : p)),
    };
    const tip = adviseXiChange(patched);
    expect(tip?.action).toBe("start");
    expect(tip?.suggestedOffId).toBe(starter.id);
    expect(tip?.suggestedOnId).toBeTruthy();
    const ids = starterIdsAfterSwap(patched, tip!.suggestedOffId!, tip!.suggestedOnId!);
    expect(ids).toContain(tip!.suggestedOnId);
    expect(ids).not.toContain(starter.id);
  });

  it("names a buy position and a sell candidate when the squad is lopsided", () => {
    const state = createNewGame({
      userClubId: "pearl-city",
      managerName: "MarketTip",
      saveId: "staff-buy-1",
    });
    const buy = adviseBuyPosition(state);
    expect(buy?.action).toBe("buy");
    expect(buy?.suggestedBuyPlayerId).toBeTruthy();
    const notes = playerConsultantNotes(state);
    expect(notes.some((n) => n.action === "buy")).toBe(true);

    const extraFw = state.players.find((p) => p.clubId !== state.userClubId && p.position === "FW")!;
    const clones = [0, 1, 2, 3].map((i) => ({
      ...extraFw,
      id: `${extraFw.id}-clone-${i}`,
      clubId: state.userClubId,
      isStarter: false,
      age: 35,
      potential: overall(extraFw),
    }));
    const bloated = {
      ...state,
      players: state.players
        .map((p) => {
          if (p.clubId !== state.userClubId || p.isStarter || p.position !== "FW") return p;
          return { ...p, age: 34, potential: overall(p) };
        })
        .concat(clones),
    };
    const sell = adviseSellPlayer(bloated);
    expect(sell?.desk).toBe("marketing");
    expect(sell?.action).toBe("sell");
    expect(sell?.suggestedPlayerId).toBeTruthy();
  });

  it("tells the player consultant to reject a lowball incoming bid", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "BidTip",
      saveId: "staff-bid-1",
    });
    const keep = state.players.find((p) => p.clubId === state.userClubId && p.isStarter)!;
    const bidder = state.clubs.find((c) => c.id !== state.userClubId)!;
    const tip = adviseTransferDeal(state, {
      id: "deal-low",
      kind: "buy",
      status: "open",
      fromClubId: state.userClubId,
      toClubId: bidder.id,
      playerId: keep.id,
      fee: Math.round(askingFee(keep) * 0.4),
      askingFee: askingFee(keep),
      submittedDay: 2,
      incoming: true,
      note: "Lowball",
    });
    expect(tip.desk).toBe("players");
    expect(tip.action).toBe("reject");
  });

  it("counters a near-ask incoming bid on a starter", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "BidTip2",
      saveId: "staff-bid-2",
    });
    const keep = state.players.find((p) => p.clubId === state.userClubId && p.isStarter)!;
    const bidder = state.clubs.find((c) => c.id !== state.userClubId)!;
    const ask = askingFee(keep);
    const tip = adviseTransferDeal(state, {
      id: "deal-near",
      kind: "buy",
      status: "open",
      fromClubId: state.userClubId,
      toClubId: bidder.id,
      playerId: keep.id,
      fee: Math.round(ask * 0.9),
      askingFee: ask,
      submittedDay: 2,
      incoming: true,
      note: "Close",
    });
    expect(tip.desk).toBe("players");
    expect(tip.action).toBe("renegotiate");
    expect(tip.suggestedFee).toBeGreaterThan(0);
  });

  it("flags empty commercial inventory and cheap tickets", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "CashTip",
      saveId: "staff-fin-1",
    });
    const cheap = {
      ...state,
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, ticketPrice: 12 } : c)),
    };
    const notes = financeConsultantNotes(cheap);
    expect(notes).toHaveLength(3);
    expect(["advice.finance.healthy", "advice.finance.tight", "advice.finance.crisis"]).toContain(notes[0]!.summaryKey);
    expect(notes.some((n) => n.action === "sponsor" && n.suggestedSlot)).toBe(true);
    expect(notes.some((n) => n.summaryKey?.startsWith("advice.finance.hold"))).toBe(true);
    expect(staffOf(cheap, "finance").title).toMatch(/finance/i);
  });

  it("marks crisis books when cash cannot cover wages", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "Broke",
      saveId: "staff-fin-crisis",
    });
    const broke = {
      ...state,
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, balance: 40_000 } : c)),
    };
    const pulse = financeHealth(broke);
    expect(pulse?.grade).toBe("crisis");
    const notes = financeConsultantNotes(broke);
    expect(notes[0]!.summaryKey).toBe("advice.finance.crisis");
    expect(notes[2]!.action).toBe("hold");
  });

  it("advises ticket, expansion, and training on the ground desk", () => {
    const state = createNewGame({
      userClubId: "harbour-lions",
      managerName: "GroundTip",
      saveId: "staff-gnd-1",
    });
    const rich = {
      ...state,
      day: 10,
      clubs: state.clubs.map((c) =>
        c.id === state.userClubId ? { ...c, ticketPrice: 12, balance: 9_000_000, trainingGroundLevel: 1 } : c,
      ),
    };
    const notes = stadiumConsultantNotes(rich);
    expect(notes.some((n) => n.action === "ticket" && (n.suggestedTicketPrice ?? 0) > 12)).toBe(true);
    expect(notes.some((n) => n.action === "expand")).toBe(true);
    expect(notes.some((n) => n.action === "train")).toBe(true);

    const mid = { ...rich, day: 90 };
    const midNotes = stadiumConsultantNotes(mid);
    expect(midNotes.some((n) => n.action === "ticket")).toBe(false);
    expect(midNotes.some((n) => n.action === "expand")).toBe(false);
    expect(midNotes.some((n) => n.summaryKey === "advice.ground.expandSeason")).toBe(true);
  });

  it("commercial director advises inbound brands", () => {
    let state = createNewGame({
      userClubId: "pearl-city",
      managerName: "InboundTip",
      saveId: "staff-in-sp",
    });
    state = { ...state, proposals: (state.proposals ?? []).filter((p) => p.kind !== "sponsor") };
    state = offerIncomingSponsorship(state, firstBrand(state).key, 25000, 12);
    const notes = sponsorConsultantNotes(state);
    expect(notes.length).toBeGreaterThan(0);
    expect(["approve", "renegotiate", "reject"]).toContain(notes[0]!.action);
    expect(notes[0]!.suggestedProposalId).toBeTruthy();
    expect(notes[0]!.desk).toBe("sponsor");
  });

  it("match analyst recommends a deeper shape when the XI is gassed", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "Analyst",
      saveId: "staff-match-shape",
    });
    const tired = {
      ...state,
      players: state.players.map((p) =>
        p.clubId === state.userClubId && p.isStarter ? { ...p, fitness: 52 } : p,
      ),
    };
    const notes = matchConsultantNotes(tired);
    expect(notes.length).toBeGreaterThan(0);
    expect(notes[0]!.desk).toBe("match");
    expect(notes[0]!.action).toBe("shape");
    expect(["5-3-2", "5-4-1", "4-1-4-1"]).toContain(notes[0]!.suggestedFormation);
    expect(["park-the-bus", "defensive"]).toContain(notes[0]!.suggestedMentality);
    expect(notes[0]!.suggestedPressing).toBe("low");
  });

  it("promo director reports a live campaign instead of a player listing", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "PromoTip",
      saveId: "staff-promo-1",
    });
    const live = {
      ...state,
      clubs: state.clubs.map((c) =>
        c.id === state.userClubId ? { ...c, marketingBoostDays: 4, marketingBoostPct: 14 } : c,
      ),
    };
    const notes = promoConsultantNotes(live);
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.every((n) => n.desk === "marketing")).toBe(true);
    expect(notes.some((n) => n.summaryKey === "advice.promo.liveNow")).toBe(true);
    expect(notes.some((n) => n.suggestedPlayerId)).toBe(false);
    expect(notes.some((n) => n.summaryKey === "advice.promo.shopWait" || n.summaryKey === "advice.promo.starShirt")).toBe(true);
  });

  it("head of medical advises recovery when squad fitness average is low", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "DietTip",
      saveId: "staff-diet-1",
    });
    const gassed = {
      ...state,
      dietMarket: [],
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, nutritionPlan: "standard" as const } : c)),
      players: state.players.map((p) =>
        p.clubId === state.userClubId ? { ...p, fitness: 62, sharpness: 70, morale: 70 } : p,
      ),
    };
    const notes = nutritionConsultantNotes(gassed);
    expect(notes[0]!.desk).toBe("nutrition");
    expect(notes[0]!.action).toBe("diet");
    expect(notes[0]!.suggestedNutritionPlan).toBe("recovery");
    expect(notes[0]!.copyVars?.fit).toBe(62);
  });

  it("head of medical holds the kitchen when squad averages are fresh", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "DietFresh",
      saveId: "staff-diet-2",
    });
    const fresh = {
      ...state,
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, nutritionPlan: "standard" as const } : c)),
      players: state.players.map((p) =>
        p.clubId === state.userClubId ? { ...p, fitness: 90, sharpness: 80, morale: 78, age: 27, injuredDays: 0 } : p,
      ),
    };
    const notes = nutritionConsultantNotes(fresh);
    expect(notes[0]!.action).toBe("hold");
    expect(notes[0]!.summaryKey).toBe("advice.diet.ok");
  });

  it("vetoes big spend when the books are in crisis", () => {
    const state = createNewGame({
      userClubId: "harbour-lions",
      managerName: "AsstCrisis",
      saveId: "staff-asst-1",
    });
    const broke = {
      ...state,
      clubs: state.clubs.map((c) =>
        c.id === state.userClubId ? { ...c, ticketPrice: 12, balance: 40_000, trainingGroundLevel: 1 } : c,
      ),
    };
    const brief = assistantBrief(broke);
    const spend = brief.find((r) => r.source.action === "expand" || r.source.action === "train" || r.source.action === "buy");
    expect(spend?.verdict).toBe("veto");
    expect(spend?.whyKey).toBe("assistant.why.cashCrisis");
  });

  it("holds a buy when the target is injured", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "AsstHurt",
      saveId: "staff-asst-2",
    });
    const rich = {
      ...state,
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, balance: 9_000_000 } : c)),
    };
    const tip = adviseBuyPosition(rich);
    const pid = tip?.suggestedBuyPlayerId;
    expect(pid).toBeTruthy();
    const hurt = {
      ...rich,
      players: rich.players.map((p) => (p.id === pid ? { ...p, injuredDays: 12, fitness: 88, morale: 70, form: 70 } : p)),
    };
    const ruling = assistantBrief(hurt).find((r) => r.source.action === "buy");
    expect(ruling?.verdict).toBe("hold");
    expect(ruling?.whyKey).toBe("assistant.why.injured");
  });

  it("flags spend advice as money-out and skips income advice", () => {
    const state = createNewGame({
      userClubId: "harbour-lions",
      managerName: "MoneyOut",
      saveId: "staff-money-out",
    });
    const rich = {
      ...state,
      clubs: state.clubs.map((c) =>
        c.id === state.userClubId ? { ...c, ticketPrice: 12, balance: 9_000_000, trainingGroundLevel: 1 } : c,
      ),
    };
    const buy = adviseBuyPosition(rich)!;
    expect(isMoneyOutAdvice(buy)).toBe(true);
    expect(isMoneyOutAdvice(stadiumConsultantNotes(rich).find((n) => n.action === "expand")!)).toBe(true);
    expect(isMoneyOutAdvice(stadiumConsultantNotes(rich).find((n) => n.action === "ticket")!)).toBe(false);
    const sponsor = sponsorConsultantNotes(rich).find((n) => n.action === "sponsor");
    if (sponsor) expect(isMoneyOutAdvice(sponsor)).toBe(false);
  });

  it("builds a risk report with other desks on a buy", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "RiskBuy",
      saveId: "staff-risk-1",
    });
    const rich = {
      ...state,
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, balance: 9_000_000 } : c)),
    };
    const buy = adviseBuyPosition(rich)!;
    expect(buy.action).toBe("buy");
    const report = assistantRiskReport(rich, buy);
    expect(report.angles.map((a) => a.desk).sort()).toEqual(
      ["finance", "marketing", "match", "nutrition", "players", "transfer"].sort(),
    );
    expect(report.angles.every((a) => a.whyKey.startsWith("risk."))).toBe(true);
  });

  it("does not let a shut transfer window veto a kitchen paper", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "KitchenVote",
      saveId: "staff-diet-window",
    });
    const shut = {
      ...state,
      day: 40,
      dietMarket: [],
      clubs: state.clubs.map((c) =>
        c.id === state.userClubId ? { ...c, balance: 9_000_000, nutritionPlan: "standard" as const } : c,
      ),
      players: state.players.map((p) =>
        p.clubId === state.userClubId ? { ...p, fitness: 62, sharpness: 70, morale: 70 } : p,
      ),
    };
    const diet = nutritionConsultantNotes(shut).find((n) => n.action === "diet");
    expect(diet).toBeTruthy();
    const report = assistantRiskReport(shut, diet!);
    expect(report.angles.map((a) => a.desk).sort()).toEqual(["finance", "nutrition"]);
    expect(report.angles.some((a) => a.desk === "transfer" || a.desk === "marketing")).toBe(false);
    expect(report.verdict).not.toBe("veto");
  });

  it("only offers pass on actionable advice", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "PassGate",
      saveId: "staff-pass-gate",
    });
    const hold = financeConsultantNotes(state).find((n) => n.action === "hold");
    expect(hold).toBeTruthy();
    expect(adviceNeedsAction(hold!)).toBe(false);

    const sub = matchConsultantNotes({
      ...state,
      players: state.players.map((p) =>
        p.clubId === state.userClubId ? { ...p, fitness: 44, sharpness: 70, morale: 70 } : p,
      ),
    }).find((n) => n.action === "start" || n.action === "shape");
    expect(sub).toBeTruthy();
    expect(adviceNeedsAction(sub!)).toBe(true);
  });

  it("hides passed advice until the ask changes", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "PassTip",
      saveId: "staff-dismiss-1",
    });
    const notes = nutritionConsultantNotes(state);
    expect(notes.length).toBeGreaterThan(0);
    const next = dismissAdvice(state, notes[0]!);
    expect(adviceIsDismissed(next, notes[0]!)).toBe(true);
    expect(adviceIsDismissed(state, notes[0]!)).toBe(false);
  });

  it("hides kitchen advice after the department meeting vetoes the paper", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "VetoGone",
      saveId: "staff-veto-dismiss",
    });
    const gassed = {
      ...state,
      dietMarket: [],
      clubs: state.clubs.map((c) => (c.id === state.userClubId ? { ...c, nutritionPlan: "standard" as const } : c)),
      players: state.players.map((p) =>
        p.clubId === state.userClubId ? { ...p, fitness: 62, sharpness: 70, morale: 70 } : p,
      ),
    };
    const diet = nutritionConsultantNotes(gassed).find((n) => n.action === "diet")!;
    expect(diet.suggestedNutritionPlan).toBe("recovery");
    const filed = proposeNutrition(gassed, "recovery");
    const paper = filed.proposals!.find((p) => p.kind === "nutrition")!;
    const broke = {
      ...filed,
      clubs: filed.clubs.map((c) =>
        c.id === filed.userClubId ? { ...c, ticketPrice: 12, balance: 8_000, trainingGroundLevel: 1 } : c,
      ),
    };
    const done = resolveDueProposals(broke, paper.resolveOnDay!);
    const resolved = done.proposals!.find((p) => p.id === paper.id);
    expect(resolved?.status).toBe("rejected");
    expect(adviceIsDismissed(done, diet)).toBe(true);
  });

  it("puts staff on the wage bill and silences a fired desk", () => {
    const state = createNewGame({
      userClubId: "harbour-lions",
      managerName: "HireFire",
      saveId: "staff-hire-1",
    });
    const squadOnly = state.players.filter((p) => p.clubId === state.userClubId).reduce((s, p) => s + p.wage, 0);
    expect(userWageBill(state)).toBeGreaterThan(squadOnly);
    expect(stadiumConsultantNotes(state).length).toBeGreaterThan(0);
    const afterFire = fireStaff(state, "stadium");
    expect(stadiumConsultantNotes(afterFire)).toEqual([]);
    expect(hydrateStaff(afterFire).some((s) => s.desk === "stadium")).toBe(false);
    const cand = (afterFire.staffMarket ?? []).find((c) => c.desk === "stadium");
    expect(cand).toBeTruthy();
    const hired = hireStaff(afterFire, cand!.id);
    expect(stadiumConsultantNotes(hired).length).toBeGreaterThan(0);
  });
});
