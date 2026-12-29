import type { Competition } from "./competitions";

export type Position = "GK" | "DF" | "MF" | "FW";
export type Formation =
  | "4-3-3"
  | "4-2-3-1"
  | "4-4-2"
  | "4-1-4-1"
  | "4-5-1"
  | "3-5-2"
  | "3-4-3"
  | "5-3-2"
  | "5-4-1";
export type Mentality = "park-the-bus" | "defensive" | "balanced" | "attacking" | "all-out";
export type Pressing = "low" | "medium" | "high";
export type Width = "narrow" | "normal" | "wide";
export type Tempo = "slow" | "normal" | "fast";

export type TeamTactics = {
  mentality: Mentality;
  pressing: Pressing;
  width: Width;
  tempo: Tempo;
  captainId?: string;
  penaltyId?: string;
  freeKickId?: string;
  cornerId?: string;
  slotXY?: { x: number; y: number }[];
};
export type MatchEventKind =
  | "kickoff"
  | "shot"
  | "miss"
  | "goal"
  | "save"
  | "yellow"
  | "red"
  | "injury"
  | "foul"
  | "corner"
  | "sub"
  | "formation"
  | "ht"
  | "whistle"
  | "info";

export type Player = {
  id: string;
  clubId: string;
  name: string;
  age: number;
  nationality: string;
  position: Position;
  pace: number;
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
  physical: number;
  goalkeeping: number;
  potential: number;
  injuryProneness: number;
  fitness: number;
  sharpness: number;
  morale: number;
  form: number;
  value: number;
  wage: number;
  /** Years on the current deal when it was signed (0 = free agent / expired). */
  contractYears?: number;
  contractEndSeason?: number;
  contractEndDay?: number;
  listedForSale?: boolean;
  listedAsking?: number;
  /** Shirt number 1–99 at the current club. 0 = free agent / unassigned. */
  shirtNumber?: number;
  /** Replica shirts sold this season (user club shop). */
  merchUnits?: number;
  /** Shop income credited from this player's shirts this season. */
  merchIncome?: number;
  isStarter: boolean;
  squadOrder: number;
  injuredDays: number;
  loanedFromClubId?: string;
  loanUntilDay?: number;
};

export type NutritionPlan = string;

export type SponsorSlot =
  | "shirt"
  | "sleeve"
  | "training"
  | "banner"
  | "led"
  | "naming"
  | "programme"
  | "digital"
  | "dugout";

export type SponsorOffer = {
  key: string;
  name: string;
  weeklyIncome: number;
  days: number;
  minRep: number;
  sector: string;
  slot: SponsorSlot;
};

export type MarketSponsor = SponsorOffer & { expiresOnDay: number };

export type MarketingCampaign = {
  id: string;
  name: string;
  cost: number;
  days: number;
  boostPct: number;
  rep: number;
};

export type DietOffer = {
  id: NutritionPlan;
  label: string;
  weeklyCost: number;
  fitness: number;
  injuryMod: number;
  sharpness: number;
  tag: string;
};

export type MarketDiet = DietOffer & { expiresOnDay: number };

export type Club = {
  id: string;
  name: string;
  shortName: string;
  color: string;
  balance: number;
  reputation: number;
  stadiumCapacity: number;
  ticketPrice: number;
  formation: Formation;
  tactics?: TeamTactics;
  trainingGroundLevel?: number;
  nutritionPlan?: NutritionPlan;
  marketingBoostDays?: number;
  marketingBoostPct?: number;
};

export type SponsorObjectiveKind =
  | "wins"
  | "home_wins"
  | "goals"
  | "clean_sheets"
  | "unbeaten"
  | "league_place";

export type SponsorObjective = {
  kind: SponsorObjectiveKind;
  target: number;
  progress: number;
  reward: number;
  paid: boolean;
};

export type SponsorshipDeal = {
  id: string;
  clubId: string;
  name: string;
  weeklyIncome: number;
  remainingDays: number;
  isActive: boolean;
  slot?: SponsorSlot;
  sector?: string;
  objectives?: SponsorObjective[];
};

export type ProposalKind = "sponsor" | "stadium" | "training" | "marketing" | "nutrition";
export type ProposalStatus = "pending" | "approved" | "rejected" | "counter";

export type ClubProposal = {
  id: string;
  kind: ProposalKind;
  status: ProposalStatus;
  submittedDay: number;
  resolveOnDay: number;
  title: string;
  note: string;
  offerKey?: string;
  weeklyIncome?: number;
  durationDays?: number;
  counterWeekly?: number;
  campaignId?: string;
  nutritionPlan?: NutritionPlan;
  cost?: number;
  counterCost?: number;
  boostPct?: number;
  sponsorSlot?: SponsorSlot;
  sponsorSector?: string;
  /** Brand or agency came to the club; the gaffer decides. */
  incoming?: boolean;
};

export type RoundResult = {
  fixtureId: string;
  matchday: number;
  homeClubId: string;
  awayClubId: string;
  homeGoals: number;
  awayGoals: number;
  homeStats: SideStats;
  awayStats: SideStats;
  headline: string;
  keyEvents: string[];
};

export type LedgerKind =
  | "wage"
  | "ticket"
  | "sponsor"
  | "stadium"
  | "marketing"
  | "nutrition"
  | "transfer_in"
  | "transfer_out"
  | "release"
  | "loan"
  | "merch"
  | "staff"
  | "prize"
  | "sponsor_bonus";

export type LedgerEntry = {
  id: string;
  day: number;
  kind: LedgerKind;
  amount: number;
  note: string;
};

export type SideStats = {
  shots: number;
  shotsOnTarget: number;
  possession: number;
  fouls: number;
  corners: number;
  yellows: number;
  reds: number;
};

export type PlayerRating = {
  playerId: string;
  name: string;
  position: Position;
  rating: number;
  note: string;
};

export type MatchReport = {
  fixtureId: string;
  matchday: number;
  homeClubId: string;
  awayClubId: string;
  homeGoals: number;
  awayGoals: number;
  homeStats: SideStats;
  awayStats: SideStats;
  playerRatings: PlayerRating[];
  motmId?: string;
  summary: string;
  analysis: string[];
  events: MatchEvent[];
};

export type Fixture = {
  id: string;
  season: number;
  matchday: number;
  /** Calendar day this tie is played (league uses matchday × 7). */
  scheduledDay?: number;
  /** Defaults to league when omitted (old saves). */
  competitionId?: string;
  cupRound?: string;
  /** Group letter for points stages (A–H). */
  groupId?: string;
  homeClubId: string;
  awayClubId: string;
  played: boolean;
  homeGoals: number | null;
  awayGoals: number | null;
  playedOnDay: number | null;
};

export type NewsItem = {
  id: string;
  day: number;
  title: string;
  body: string;
};

export type MatchEvent = {
  id: string;
  fixtureId: string;
  minute: number;
  kind: MatchEventKind;
  clubId?: string;
  playerId?: string;
  text: string;
};

export type GameState = {
  saveId: string;
  saveName: string;
  managerName: string;
  userClubId: string;
  season: number;
  day: number;
  clubs: Club[];
  players: Player[];
  fixtures: Fixture[];
  news: NewsItem[];
  lastMatchEvents: MatchEvent[];
  sponsorships?: SponsorshipDeal[];
  sponsorMarket?: MarketSponsor[];
  sponsorCatalog?: SponsorOffer[];
  promoCatalog?: MarketingCampaign[];
  dietMarket?: MarketDiet[];
  dietCatalog?: DietOffer[];
  ledger?: LedgerEntry[];
  lastMatchReport?: MatchReport | null;
  matchReports?: MatchReport[];
  proposals?: ClubProposal[];
  roundResults?: RoundResult[];
  lastWorldDay?: number;
  /** Catalog clubs not currently in this save's league. */
  reserveClubIds?: string[];
  transferDeals?: TransferDeal[];
  leagueId?: string;
  leagueName?: string;
  staff?: StaffMember[];
  staffMarket?: StaffCandidate[];
  /** Season number whose league prize table has already been paid. */
  seasonPrizePaid?: number;
  /** Domestic + continental cups for this save. */
  competitions?: Competition[];
  /** Continental guest clubs (not in the league table). */
  guestClubIds?: string[];
  /** Advice cards the gaffer passed on (hidden until the ask itself changes). */
  dismissedAdvice?: string[];
  /** Missing on old saves → "normal". */
  difficulty?: "easy" | "normal" | "hard";
  /** See BALANCE_VERSION; missing means a pre-rebalance save that needs rescaling on load. */
  balanceVersion?: number;
};

export type TransferKind = "buy" | "loan" | "trade";
export type TransferDealStatus = "open" | "counter" | "accepted" | "rejected" | "expired";

export type StaffDesk = "sponsor" | "marketing" | "transfer" | "stadium" | "nutrition" | "match" | "players" | "finance" | "assistant";
export type AdviceAction =
  | "approve"
  | "reject"
  | "renegotiate"
  | "hold"
  | "sub"
  | "buy"
  | "sell"
  | "start"
  | "ticket"
  | "save"
  | "sponsor"
  | "expand"
  | "train"
  | "shape"
  | "promo"
  | "diet";

export type StaffMember = {
  id: string;
  desk: StaffDesk;
  name: string;
  title: string;
  wage?: number;
  ability?: number;
  hiredDay?: number;
};

export type StaffCandidate = {
  id: string;
  desk: StaffDesk;
  name: string;
  title: string;
  wage: number;
  /** @deprecated Kept for old saves; UI no longer shows ability. */
  ability?: number;
};

export type StaffAdvice = {
  desk: StaffDesk;
  staffName: string;
  staffTitle: string;
  action: AdviceAction;
  summary: string;
  detail: string;
  suggestedWeekly?: number;
  suggestedCost?: number;
  suggestedFee?: number;
  suggestedOffId?: string;
  suggestedOnId?: string;
  suggestedPlayerId?: string;
  suggestedBuyPlayerId?: string;
  suggestedPosition?: Position;
  suggestedSlot?: SponsorSlot;
  suggestedTicketPrice?: number;
  suggestedProposalId?: string;
  suggestedFormation?: Formation;
  suggestedMentality?: Mentality;
  suggestedPressing?: Pressing;
  suggestedWidth?: Width;
  suggestedTempo?: Tempo;
  suggestedCampaignId?: string;
  suggestedNutritionPlan?: NutritionPlan;
  summaryKey?: string;
  detailKey?: string;
  copyVars?: Record<string, string | number>;
};

export type AssistantVerdict = "green" | "hold" | "veto";

export type AssistantRuling = {
  desk: StaffDesk;
  verdict: AssistantVerdict;
  source: StaffAdvice;
  whyKey: string;
  whyVars?: Record<string, string | number>;
};

export type RiskAngle = {
  desk: StaffDesk;
  verdict: AssistantVerdict;
  whyKey: string;
  whyVars?: Record<string, string | number>;
};

export type AssistantRiskReport = {
  ask: StaffAdvice;
  verdict: AssistantVerdict;
  whyKey: string;
  whyVars?: Record<string, string | number>;
  cost: number;
  angles: RiskAngle[];
};

export type DeskUsage = {
  desk: StaffDesk;
  used: number;
  max: number;
  label: string;
};

export type TransferDeal = {
  id: string;
  kind: TransferKind;
  status: TransferDealStatus;
  /** Club that currently has the listed player (seller / lender). */
  fromClubId: string;
  /** Club trying to acquire them. */
  toClubId: string;
  playerId: string;
  fee: number;
  askingFee: number;
  loanDays?: number;
  tradePlayerId?: string;
  incoming: boolean;
  submittedDay: number;
  note: string;
  /** Day the other club or our board replies. */
  resolveOnDay?: number;
  /** What settles when resolveOnDay arrives. */
  queued?: "their_reply" | "our_accept" | "our_reject";
};

export type LeagueRow = {
  clubId: string;
  name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  pts: number;
};

export type SaveSummary = {
  id: string;
  name: string;
  userClubId: string;
  userClubName: string;
  managerName: string;
  season: number;
  day: number;
  createdAt: string;
  updatedAt: string;
  leagueName?: string;
};
