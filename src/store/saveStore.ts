import { defineStore } from "pinia";
import { computed, ref } from "vue";
import {
  acceptProposal,
  advanceDay,
  applyFormation,
  acceptDeal,
  askingFee,
  counterDeal,
  createNewGame,
  dismissAdvice,
  declineProposal,
  finishLiveMatch,
  fixtureScheduledDay,
  hireStaff,
  fireStaff,
  isUserMatchDay,
  leagueTable,
  liveChangeFormation,
  liveChangeShape,
  liveSubstitute,
  nextUserFixture,
  normalizeState,
  opponentName,
  listPlayerForSale,
  proposeBuy,
  proposeLoan,
  proposeMarketing,
  proposeNutrition,
  proposeSponsorship,
  proposeStadium,
  proposeTrade,
  proposeTraining,
  rejectDeal,
  renegotiateProposal,
  resumeLiveMatch,
  seasonFinished,
  sellPlayer,
  releasePlayer,
  unlistPlayer,
  setTicketPrice,
  simulateMatchday,
  simulateRestOfMatchday,
  startLiveMatch,
  tickLiveMinute,
  startNextSeason,
  type DayBriefing,
  type Formation,
  type GameState,
  type LiveMatch,
  type MatchEvent,
  type NutritionPlan,
  type SaveSummary,
  type SponsorSlot,
  type StaffAdvice,
  type StaffDesk,
  type TeamTactics,
  type Difficulty,
} from "../engine";
import * as savesApi from "../lib/ipc/saves";

export const useSaveStore = defineStore("save", () => {
  const state = ref<GameState | null>(null);
  const saves = ref<SaveSummary[]>([]);
  const error = ref<string | null>(null);
  const busy = ref(false);
  const matchLog = ref<MatchEvent[]>([]);
  const liveMatch = ref<LiveMatch | null>(null);
  const briefing = ref<DayBriefing | null>(null);

  const userClub = computed(() =>
    state.value?.clubs.find((c) => c.id === state.value?.userClubId) ?? null,
  );
  const userPlayers = computed(() =>
    (state.value?.players ?? [])
      .filter((p) => p.clubId === state.value?.userClubId)
      .slice()
      .sort((a, b) => (a.shirtNumber ?? 99) - (b.shirtNumber ?? 99) || a.squadOrder - b.squadOrder || a.position.localeCompare(b.position)),
  );
  const table = computed(() =>
    state.value ? leagueTable(state.value.clubs, state.value.fixtures, state.value.guestClubIds ?? []) : [],
  );
  const upcoming = computed(() => (state.value ? nextUserFixture(state.value) : undefined));
  const matchDay = computed(() => (state.value ? isUserMatchDay(state.value) : false));
  const finished = computed(() => (state.value ? seasonFinished(state.value) : false));

  async function persist(): Promise<void> {
    if (!state.value) return;
    await savesApi.writeSave(state.value);
    await refreshSaves();
  }

  async function refreshSaves(): Promise<void> {
    saves.value = await savesApi.listSaves();
  }

  async function newGame(input: {
    userClubId: string;
    managerName: string;
    saveName?: string;
    formation?: Formation;
    leagueId?: string;
    difficulty?: Difficulty;
  }): Promise<void> {
    busy.value = true;
    error.value = null;
    try {
      const next = normalizeState(createNewGame(input));
      state.value = next;
      matchLog.value = [];
      liveMatch.value = null;
      briefing.value = null;
      await persist();
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      busy.value = false;
    }
  }

  async function load(id: string): Promise<void> {
    busy.value = true;
    error.value = null;
    try {
      state.value = normalizeState(await savesApi.loadSave(id));
      matchLog.value = state.value.lastMatchEvents ?? [];
      liveMatch.value = null;
      briefing.value = null;
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      busy.value = false;
    }
  }

  async function remove(id: string): Promise<void> {
    error.value = null;
    try {
      await savesApi.deleteSave(id);
      if (state.value?.saveId === id) {
        state.value = null;
        matchLog.value = [];
        liveMatch.value = null;
        briefing.value = null;
      }
      saves.value = saves.value.filter((s) => s.id !== id);
      await refreshSaves();
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
      throw e;
    }
  }

  function close(): void {
    state.value = null;
    matchLog.value = [];
    liveMatch.value = null;
    briefing.value = null;
  }

  async function stepDay(): Promise<"ok" | "needs_match" | "season_over"> {
    if (!state.value) return "ok";
    if (liveMatch.value && liveMatch.value.status !== "ft") {
      error.value = "Finish the live match before advancing the calendar.";
      return "needs_match";
    }
    const result = advanceDay(state.value);
    state.value = result.state;
    if (!result.ok) {
      briefing.value = null;
      error.value =
        result.reason === "needs_match"
          ? "Matchday — go to Match and kick off before advancing."
          : "Season complete. Start the next season from the office.";
      await persist();
      return result.reason;
    }
    briefing.value = result.briefing;
    error.value = null;
    await persist();
    return "ok";
  }

  function dismissBriefing(): void {
    briefing.value = null;
  }

  async function rollSeason(): Promise<void> {
    if (!state.value) return;
    busy.value = true;
    try {
      state.value = startNextSeason(state.value);
      error.value = null;
      await persist();
    } finally {
      busy.value = false;
    }
  }

  function beginLiveMatch(): LiveMatch {
    if (!state.value) throw new Error("No save loaded");
    const fx = nextUserFixture(state.value);
    if (!fx) throw new Error("No upcoming fixture");
    if (!isUserMatchDay(state.value) && state.value.day !== fixtureScheduledDay(fx)) {
      throw new Error("It is not matchday yet. Advance the calendar first.");
    }
    const live = startLiveMatch(state.value, fx.id);
    liveMatch.value = live;
    matchLog.value = live.events;
    error.value = null;
    return live;
  }

  function tickLive(count = 1): LiveMatch | null {
    if (!state.value || !liveMatch.value) return null;
    let next = liveMatch.value;
    for (let i = 0; i < count; i += 1) {
      if (next.status === "ft" || next.status === "ht" || next.status === "dead") break;
      next = tickLiveMinute(state.value, next);
      if (next.needsAttention || next.status === "ht" || next.status === "ft" || next.status === "dead") break;
    }
    liveMatch.value = next;
    matchLog.value = next.events;
    return next;
  }

  function resumeLive(): void {
    if (!liveMatch.value) return;
    liveMatch.value = resumeLiveMatch(liveMatch.value);
    error.value = null;
  }

  function subLive(offId: string, onId: string): void {
    if (!state.value || !liveMatch.value) return;
    try {
      liveMatch.value = liveSubstitute(state.value, liveMatch.value, offId, onId);
      matchLog.value = liveMatch.value.events;
      error.value = null;
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
    }
  }

  function formationLive(formation: Formation): void {
    if (!state.value || !liveMatch.value) return;
    try {
      liveMatch.value = liveChangeFormation(state.value, liveMatch.value, formation);
      matchLog.value = liveMatch.value.events;
      error.value = null;
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
    }
  }

  function shapeLive(formation?: Formation, tactics?: Partial<TeamTactics>): void {
    if (!state.value || !liveMatch.value) return;
    try {
      liveMatch.value = liveChangeShape(state.value, liveMatch.value, formation, tactics);
      matchLog.value = liveMatch.value.events;
      error.value = null;
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
    }
  }

  async function completeLive(): Promise<void> {
    if (!state.value || !liveMatch.value) return;
    if (liveMatch.value.status !== "ft") throw new Error("Match is not finished");
    busy.value = true;
    try {
      let next = finishLiveMatch(state.value, liveMatch.value);
      next = simulateRestOfMatchday(next, liveMatch.value.fixtureId);
      state.value = next;
      matchLog.value = liveMatch.value.events;
      liveMatch.value = null;
      briefing.value = null;
      error.value = null;
      await persist();
    } finally {
      busy.value = false;
    }
  }

  async function instantResult(): Promise<MatchEvent[]> {
    if (!state.value) throw new Error("No save loaded");
    const fx = nextUserFixture(state.value);
    if (!fx) throw new Error("No upcoming fixture");
    if (!isUserMatchDay(state.value) && state.value.day !== fixtureScheduledDay(fx)) {
      throw new Error("It is not matchday yet. Advance the calendar first.");
    }
    const result = simulateMatchday(state.value, fx.id);
    state.value = result.state;
    matchLog.value = result.events;
    liveMatch.value = null;
    error.value = null;
    await persist();
    return result.events;
  }

  async function setTactics(
    formation: Formation,
    starterIds?: string[],
    tactics?: TeamTactics,
  ): Promise<void> {
    if (!state.value) return;
    const clubId = state.value.userClubId;
    state.value = {
      ...state.value,
      clubs: state.value.clubs.map((c) =>
        c.id === clubId
          ? { ...c, formation, tactics: tactics ? { ...c.tactics, ...tactics } : c.tactics }
          : c,
      ),
      players: applyFormation(state.value.players, clubId, formation, starterIds),
    };
    await persist();
  }

  async function runClubOp(fn: (s: GameState) => GameState): Promise<void> {
    if (!state.value) return;
    busy.value = true;
    try {
      state.value = fn(normalizeState(state.value));
      error.value = null;
      await persist();
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      busy.value = false;
    }
  }

  async function transferIn(playerId: string): Promise<void> {
    await runClubOp((s) => {
      const player = s.players.find((p) => p.id === playerId);
      if (!player) throw new Error("Player not found");
      return proposeBuy(s, playerId, askingFee(player));
    });
  }

  async function transferOut(playerId: string): Promise<void> {
    await runClubOp((s) => sellPlayer(s, playerId));
  }

  async function bidBuy(playerId: string, fee: number): Promise<void> {
    await runClubOp((s) => proposeBuy(s, playerId, fee));
  }

  async function bidLoan(playerId: string, fee: number, loanDays: number): Promise<void> {
    await runClubOp((s) => proposeLoan(s, playerId, fee, loanDays));
  }

  async function bidTrade(playerId: string, tradePlayerId: string, cash: number): Promise<void> {
    await runClubOp((s) => proposeTrade(s, playerId, tradePlayerId, cash));
  }

  async function acceptTransfer(dealId: string): Promise<void> {
    await runClubOp((s) => acceptDeal(s, dealId));
  }

  async function counterTransfer(dealId: string, fee: number): Promise<void> {
    await runClubOp((s) => counterDeal(s, dealId, fee));
  }

  async function rejectTransfer(dealId: string): Promise<void> {
    await runClubOp((s) => rejectDeal(s, dealId));
  }

  async function release(playerId: string): Promise<void> {
    await runClubOp((s) => releasePlayer(s, playerId));
  }

  async function listForSale(playerId: string, asking?: number): Promise<void> {
    await runClubOp((s) => listPlayerForSale(s, playerId, asking));
  }

  async function unlist(playerId: string): Promise<void> {
    await runClubOp((s) => unlistPlayer(s, playerId));
  }

  async function changeTicketPrice(price: number): Promise<void> {
    await runClubOp((s) => setTicketPrice(s, price));
  }

  async function proposeSponsor(offerKey: string, weeklyAsk?: number, slot?: SponsorSlot): Promise<void> {
    await runClubOp((s) => proposeSponsorship(s, offerKey, weeklyAsk, slot));
  }

  async function proposeGround(): Promise<void> {
    await runClubOp(proposeStadium);
  }

  async function proposeTrain(): Promise<void> {
    await runClubOp(proposeTraining);
  }

  async function proposeCampaign(campaignId: string): Promise<void> {
    await runClubOp((s) => proposeMarketing(s, campaignId));
  }

  async function proposeDiet(plan: NutritionPlan): Promise<void> {
    await runClubOp((s) => proposeNutrition(s, plan));
  }

  async function passAdvice(note: StaffAdvice): Promise<void> {
    await runClubOp((s) => dismissAdvice(s, note));
  }

  async function acceptOffer(id: string): Promise<void> {
    await runClubOp((s) => acceptProposal(s, id));
  }

  async function renegotiateOffer(id: string, ask: { weeklyIncome?: number; cost?: number }): Promise<void> {
    await runClubOp((s) => renegotiateProposal(s, id, ask));
  }

  async function declineOffer(id: string): Promise<void> {
    await runClubOp((s) => declineProposal(s, id));
  }

  async function hireHead(candidateId: string): Promise<void> {
    await runClubOp((s) => hireStaff(s, candidateId));
  }

  async function fireHead(desk: StaffDesk): Promise<void> {
    await runClubOp((s) => fireStaff(s, desk));
  }

  return {
    state,
    saves,
    error,
    busy,
    matchLog,
    liveMatch,
    briefing,
    userClub,
    userPlayers,
    table,
    upcoming,
    matchDay,
    finished,
    refreshSaves,
    newGame,
    load,
    remove,
    close,
    stepDay,
    dismissBriefing,
    rollSeason,
    beginLiveMatch,
    tickLive,
    resumeLive,
    subLive,
    formationLive,
    shapeLive,
    completeLive,
    instantResult,
    setTactics,
    transferIn,
    transferOut,
    bidBuy,
    bidLoan,
    bidTrade,
    acceptTransfer,
    counterTransfer,
    rejectTransfer,
    release,
    listForSale,
    unlist,
    changeTicketPrice,
    proposeSponsor,
    proposeGround,
    proposeTrain,
    proposeCampaign,
    proposeDiet,
    passAdvice,
    acceptOffer,
    renegotiateOffer,
    declineOffer,
    hireHead,
    fireHead,
    persist,
    opponentName: () =>
      state.value && upcoming.value ? opponentName(state.value, upcoming.value) : "",
  };
});
