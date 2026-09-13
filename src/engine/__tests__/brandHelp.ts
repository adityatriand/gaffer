import type { GameState } from "../types";

export function distinctSectorKeys(state: GameState, n: number): string[] {
  const used = new Set<string>();
  const keys: string[] = [];
  for (const b of state.sponsorCatalog ?? []) {
    if (used.has(b.sector)) continue;
    used.add(b.sector);
    keys.push(b.key);
    if (keys.length >= n) break;
  }
  return keys;
}

export function sameSectorKeys(state: GameState): [string, string] {
  const by = new Map<string, string[]>();
  for (const b of state.sponsorCatalog ?? []) {
    const list = by.get(b.sector) ?? [];
    list.push(b.key);
    by.set(b.sector, list);
  }
  for (const keys of by.values()) {
    if (keys.length >= 2) return [keys[0]!, keys[1]!];
  }
  throw new Error("catalog missing a sector pair");
}

export function firstBrand(state: GameState) {
  const b = (state.sponsorMarket ?? [])[0] ?? (state.sponsorCatalog ?? [])[0];
  if (!b) throw new Error("no brand");
  return b;
}
