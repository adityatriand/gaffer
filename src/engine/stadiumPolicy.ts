/** Ground works windows, capacity ceiling, ticket fairness. */

export const MAX_TRAINING_LEVEL = 8;
export const STADIUM_EXPAND_SEATS = 2000;

export function stadiumCapacityCap(club: { reputation: number }): number {
  return Math.min(92000, Math.round(14000 + club.reputation * 720));
}

/** Summer open / winter break / season complete — not mid-matchday grind. */
export function canDoGroundWorks(state: { day: number; fixtures: { played: boolean }[] }): boolean {
  const day = state.day;
  if (state.fixtures.every((f) => f.played)) return true;
  if (day <= 21) return true;
  if (day >= 168 && day <= 196) return true;
  return false;
}

export function canExpandStadium(
  state: { day: number; fixtures: { played: boolean }[] },
  club: { stadiumCapacity: number; reputation: number },
): boolean {
  if (!canDoGroundWorks(state)) return false;
  return club.stadiumCapacity + STADIUM_EXPAND_SEATS <= stadiumCapacityCap(club);
}

export function fairTicketPrice(reputation: number): number {
  return Math.max(10, Math.min(200, Math.round(18 + reputation * 0.55)));
}
