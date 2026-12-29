import type { Player, Position } from "./types";
import { clamp, randInt } from "./rng";

export function overall(player: Player): number {
  if (player.position === "GK") {
    return Math.round(player.goalkeeping * 0.7 + player.physical * 0.3);
  }
  if (player.position === "DF") {
    return Math.round(
      player.defending * 0.5 +
        player.physical * 0.25 +
        player.pace * 0.15 +
        player.passing * 0.1,
    );
  }
  if (player.position === "MF") {
    return Math.round(
      player.passing * 0.35 +
        player.dribbling * 0.2 +
        player.pace * 0.15 +
        player.shooting * 0.15 +
        player.defending * 0.15,
    );
  }
  return Math.round(
    player.shooting * 0.4 +
      player.pace * 0.25 +
      player.dribbling * 0.2 +
      player.passing * 0.15,
  );
}

/** 1–20 current ability → FIFA-style 40–99 for UI. Match engine still uses `overall`. */
export function displayOvr(player: Player): number {
  return clamp(Math.round(35 + overall(player) * 3.2), 40, 99);
}

export function displayPotential(player: Player): number {
  return clamp(Math.round(35 + player.potential * 3.2), displayOvr(player), 99);
}

export function currentAbility(player: Player): number {
  const ovr = overall(player);
  const cond =
    (player.fitness / 100) * 0.45 +
    (player.sharpness / 100) * 0.25 +
    (player.morale / 100) * 0.15 +
    (player.form / 20) * 0.15;
  if (player.injuredDays > 0) return ovr * 0.15;
  return ovr * cond;
}

export type SideStrength = {
  attack: number;
  midfield: number;
  defence: number;
  gk: number;
};

export function sideStrength(xi: Player[]): SideStrength {
  const gk = xi.filter((p) => p.position === "GK");
  const df = xi.filter((p) => p.position === "DF");
  const mf = xi.filter((p) => p.position === "MF");
  const fw = xi.filter((p) => p.position === "FW");
  const avg = (list: Player[]) =>
    list.length ? list.reduce((s, p) => s + currentAbility(p), 0) / list.length : 4;
  return {
    attack: avg(fw) * 0.7 + avg(mf) * 0.3,
    midfield: avg(mf),
    defence: avg(df) * 0.75 + avg(gk) * 0.25,
    gk: avg(gk),
  };
}

export function generateAttributes(
  rng: () => number,
  position: Position,
  age: number,
  reputation: number,
  /** Difficulty tilt for computer clubs: −1 easy, 0 normal, +1 hard. */
  bias = 0,
): Pick<
  Player,
  | "pace"
  | "shooting"
  | "passing"
  | "dribbling"
  | "defending"
  | "physical"
  | "goalkeeping"
  | "potential"
  | "injuryProneness"
  | "value"
  | "wage"
> {
  // Mid-table squads land around CA 11 so there is real room between clubs and to grow.
  const base = 5 + Math.round(reputation / 20) + randInt(rng, 0, 3) + bias;
  const peak = age <= 24 ? 2 : age >= 32 ? -2 : 0;
  const roll = (bias: number) => clamp(base + peak + bias + randInt(rng, -3, 3), 1, 20);

  let pace = roll(position === "FW" || position === "DF" ? 2 : 0);
  let shooting = roll(position === "FW" ? 3 : position === "MF" ? 1 : -4);
  let passing = roll(position === "MF" ? 4 : 0);
  let dribbling = roll(position === "FW" || position === "MF" ? 3 : -2);
  let defending = roll(position === "DF" ? 3 : position === "MF" ? 1 : -4);
  let physical = roll(position === "DF" || position === "GK" ? 3 : 1);
  let goalkeeping = roll(position === "GK" ? 4 : -8);

  if (position !== "GK") goalkeeping = clamp(goalkeeping, 1, 8);
  if (position === "GK") {
    shooting = clamp(shooting, 1, 8);
    dribbling = clamp(dribbling, 1, 10);
  }

  const ovrGuess =
    position === "GK"
      ? goalkeeping
      : Math.round((pace + shooting + passing + dribbling + defending + physical) / 6);
  const potential = clamp(ovrGuess + randInt(rng, 1, 6) + (age < 23 ? 3 : 0), ovrGuess, 20);
  const injuryProneness = randInt(rng, 1, 15);
  const value = Math.round((ovrGuess ** 2) * 8000 * (age < 28 ? 1.2 : 0.8));
  const wage = Math.round(value / 80);

  return {
    pace,
    shooting,
    passing,
    dribbling,
    defending,
    physical,
    goalkeeping,
    potential,
    injuryProneness,
    value,
    wage,
  };
}
