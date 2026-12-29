import type { GameState } from "./types";

export type Difficulty = "easy" | "normal" | "hard";

// aiBias: CA tilt for computer squads at generation. aiIncome / userSponsor: weekly money multipliers.
export const DIFFICULTY: Record<Difficulty, { aiBias: number; aiIncome: number; userSponsor: number }> = {
  easy: { aiBias: -1, aiIncome: 0.8, userSponsor: 1.2 },
  normal: { aiBias: 0, aiIncome: 1, userSponsor: 1 },
  hard: { aiBias: 1, aiIncome: 1.2, userSponsor: 0.85 },
};

export function difficultyOf(state: Pick<GameState, "difficulty">) {
  return DIFFICULTY[state.difficulty ?? "normal"];
}

/** Bumped when generation or economy changes enough that old saves need a one-time rescale. */
export const BALANCE_VERSION = 2;

const ATTRS = ["pace", "shooting", "passing", "dribbling", "defending", "physical", "goalkeeping", "potential"] as const;
const squeeze = (n: number) => Math.min(20, Math.max(1, Math.round(5 + (n - 5) * 0.62)));

/**
 * One-time move of a pre-rebalance save onto the new scale: ratings squeezed toward the new spread,
 * wages/values and sponsor pay shrunk in proportion. Balances are left as they are.
 */
export function rebalanceLegacy(state: GameState): GameState {
  if ((state.balanceVersion ?? 1) >= BALANCE_VERSION) return state;
  const money = <T extends { weeklyIncome: number }>(o: T): T => ({ ...o, weeklyIncome: Math.round(o.weeklyIncome * 0.6) });
  return {
    ...state,
    difficulty: state.difficulty ?? "normal",
    balanceVersion: BALANCE_VERSION,
    players: state.players.map((p) => {
      const next = { ...p, value: Math.round(p.value * 0.55), wage: Math.round(p.wage * 0.55) };
      for (const key of ATTRS) next[key] = squeeze(p[key]);
      return next;
    }),
    sponsorships: state.sponsorships?.map(money),
    sponsorCatalog: state.sponsorCatalog?.map(money),
    sponsorMarket: state.sponsorMarket?.map(money),
  };
}
