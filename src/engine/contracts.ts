import { clamp } from "./rng";
import type { GameState, Player } from "./types";

export const MARKETING_LISTING_MAX = 3;
export const CONTRACT_SEASON_END_DAY = 350;

export function defaultContractYears(age: number): number {
  if (age >= 33) return 1;
  if (age >= 30) return 2;
  if (age <= 21) return 4;
  if (age <= 24) return 3;
  return 3;
}

export function assignContract(player: Player, season: number, years?: number): Player {
  const span = years ?? defaultContractYears(player.age);
  const free = player.clubId === "free-agent";
  return {
    ...player,
    contractYears: free ? 0 : span,
    contractEndSeason: free ? season : season + span - 1,
    contractEndDay: free ? 1 : CONTRACT_SEASON_END_DAY,
    listedForSale: player.listedForSale ?? false,
    listedAsking: player.listedAsking,
  };
}

export function hydratePlayer(player: Player, season = 1): Player {
  const merch = {
    merchUnits: player.merchUnits ?? 0,
    merchIncome: player.merchIncome ?? 0,
  };
  if (player.contractYears != null && player.contractEndSeason != null && player.contractEndDay != null) {
    return {
      ...player,
      ...merch,
      listedForSale: player.listedForSale ?? false,
    };
  }
  return { ...assignContract(player, season), ...merch };
}

export function hydratePlayers(state: GameState): Player[] {
  return state.players.map((p) => hydratePlayer(p, state.season));
}

export function isOutOfContract(player: Player, state: Pick<GameState, "season" | "day">): boolean {
  const endSeason = player.contractEndSeason ?? state.season;
  const endDay = player.contractEndDay ?? CONTRACT_SEASON_END_DAY;
  if ((player.contractYears ?? 0) <= 0 && player.clubId === "free-agent") return true;
  if (endSeason < state.season) return true;
  if (endSeason === state.season && state.day > endDay) return true;
  return false;
}

export function remainingContractYears(player: Player, state: Pick<GameState, "season" | "day">): number {
  if (isOutOfContract(player, state)) return 0;
  const endSeason = player.contractEndSeason ?? state.season + Math.max(1, player.contractYears ?? 1) - 1;
  return Math.max(1, endSeason - state.season + 1);
}

export function releaseSettlement(player: Player, state: Pick<GameState, "season" | "day">): number {
  const years = remainingContractYears(player, state);
  if (years <= 0) return Math.round(player.wage * 2);
  return Math.round(player.wage * Math.min(16, 4 + 2 * (years - 1)));
}

export function listedPlayers(state: GameState): Player[] {
  return state.players.filter((p) => p.clubId === state.userClubId && p.listedForSale);
}

export function newSigningContract(player: Player, season: number): Partial<Player> {
  const years = clamp(defaultContractYears(player.age), 1, 5);
  return {
    listedForSale: false,
    listedAsking: undefined,
    contractYears: years,
    contractEndSeason: season + years - 1,
    contractEndDay: CONTRACT_SEASON_END_DAY,
  };
}
