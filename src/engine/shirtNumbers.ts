import type { Player, Position } from "./types";

const PREFS: Record<Position, number[]> = {
  GK: [1, 13, 23, 31, 33, 40],
  DF: [2, 3, 4, 5, 6, 12, 15, 22, 24, 26, 34],
  FW: [9, 11, 17, 19, 27, 29, 32, 39, 99],
  MF: [7, 8, 10, 14, 16, 18, 20, 21, 25, 28],
};

function firstFree(taken: Set<number>, position: Position): number {
  for (const n of PREFS[position] ?? []) {
    if (!taken.has(n)) return n;
  }
  for (let n = 1; n <= 99; n += 1) {
    if (!taken.has(n)) return n;
  }
  return 99;
}

export function takenShirtNumbers(players: Player[], clubId: string, exceptId?: string): Set<number> {
  return new Set(
    players
      .filter((p) => p.clubId === clubId && p.id !== exceptId && (p.shirtNumber ?? 0) >= 1)
      .map((p) => p.shirtNumber as number),
  );
}

export function nextShirtNumber(players: Player[], clubId: string, position: Position, exceptId?: string): number {
  if (clubId === "free-agent") return 0;
  return firstFree(takenShirtNumbers(players, clubId, exceptId), position);
}

export function assignClubShirts(players: Player[], clubId: string): Player[] {
  if (clubId === "free-agent") {
    return players.map((p) => (p.clubId === clubId ? { ...p, shirtNumber: 0 } : p));
  }
  const taken = new Set<number>();
  return players.map((p) => {
    if (p.clubId !== clubId) return p;
    let n = p.shirtNumber ?? 0;
    if (n < 1 || n > 99 || taken.has(n)) n = firstFree(taken, p.position);
    taken.add(n);
    return { ...p, shirtNumber: n };
  });
}

export function hydrateShirts(players: Player[]): Player[] {
  const clubs = new Set(players.map((p) => p.clubId));
  let next = players;
  for (const clubId of clubs) {
    const squad = next.filter((p) => p.clubId === clubId);
    const seen = new Set<number>();
    const broken = squad.some((p) => {
      const n = p.shirtNumber ?? 0;
      if (clubId === "free-agent") return n !== 0;
      if (n < 1 || n > 99 || seen.has(n)) return true;
      seen.add(n);
      return false;
    });
    if (broken) next = assignClubShirts(next, clubId);
  }
  return next;
}

export function assignShirtOnJoin(players: Player[], playerId: string, toClubId: string): Player[] {
  const player = players.find((p) => p.id === playerId);
  if (!player) return players;
  const n = nextShirtNumber(players, toClubId, player.position, playerId);
  return players.map((p) => (p.id === playerId ? { ...p, shirtNumber: n } : p));
}

export function shirtLabel(player: Pick<Player, "shirtNumber">): string {
  const n = player.shirtNumber ?? 0;
  return n >= 1 ? String(n) : "—";
}
