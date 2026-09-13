import { overall } from "./ratings";
import { hashString } from "./rng";
import type { Club, GameState, Player } from "./types";

export type MerchRow = {
  playerId: string;
  name: string;
  shirtNumber: number;
  position: Player["position"];
  units: number;
  income: number;
  wage: number;
  starter: boolean;
};

const STAR_NUMBERS = new Set([7, 9, 10, 11]);

/** Walk-in / web shop every calendar day. */
export const DAILY_MERCH_MULTIPLIER = 0.16;
/** Stadium kiosk extra after a home match. */
export const MATCHDAY_MERCH_MULTIPLIER = 2.2;

export function shirtPrice(reputation: number): number {
  return Math.max(28, Math.min(90, Math.round(32 + reputation * 0.48)));
}

export function merchBoard(state: GameState): MerchRow[] {
  return state.players
    .filter((p) => p.clubId === state.userClubId)
    .map((p) => ({
      playerId: p.id,
      name: p.name,
      shirtNumber: p.shirtNumber ?? 0,
      position: p.position,
      units: p.merchUnits ?? 0,
      income: p.merchIncome ?? 0,
      wage: p.wage,
      starter: p.isStarter,
    }))
    .sort((a, b) => b.income - a.income || b.units - a.units || a.shirtNumber - b.shirtNumber);
}

export function merchSeasonTotal(state: GameState): { units: number; income: number } {
  return merchBoard(state).reduce(
    (sum, row) => ({ units: sum.units + row.units, income: sum.income + row.income }),
    { units: 0, income: 0 },
  );
}

function weekUnits(player: Player, club: Club, state: GameState, multiplier: number): number {
  const ovr = overall(player);
  const form = Math.max(1, player.form ?? 10);
  const starter = player.isStarter ? 1.4 : 0.48;
  const injured = player.injuredDays > 0 ? 0.22 : 1;
  const star = STAR_NUMBERS.has(player.shirtNumber ?? 0) ? 1.22 : 1;
  const boost =
    (club.marketingBoostDays ?? 0) > 0 ? 1 + (club.marketingBoostPct ?? 0) / 100 : 1;
  const rep = Math.max(0.45, (club.reputation ?? 50) / 58);
  const raw = (6 + ovr * 0.62) * starter * (0.65 + form / 22) * injured * star * boost * rep * multiplier;
  const wobble = 0.82 + (hashString(`${state.saveId}:${state.day}:${player.id}:kit`) % 1000) / 1000 * 0.36;
  return Math.max(0, Math.round(raw * wobble));
}

/** Apply replica sales onto players and return the cash total. Caller posts ledger + balance. */
export function applyMerchSales(
  state: GameState,
  multiplier: number,
): { players: Player[]; total: number } {
  const club = state.clubs.find((c) => c.id === state.userClubId);
  if (!club) return { players: state.players, total: 0 };
  const price = shirtPrice(club.reputation);
  let total = 0;
  const players = state.players.map((p) => {
    if (p.clubId !== state.userClubId) return p;
    const units = weekUnits(p, club, state, multiplier);
    if (!units) return p;
    const income = units * price;
    total += income;
    return {
      ...p,
      merchUnits: (p.merchUnits ?? 0) + units,
      merchIncome: (p.merchIncome ?? 0) + income,
    };
  });
  return { players, total };
}
