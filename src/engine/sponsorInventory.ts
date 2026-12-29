import type { GameState, SponsorOffer, SponsorSlot, SponsorshipDeal } from "./types";

export const SPONSOR_SLOT_CAP: Record<SponsorSlot, number> = {
  shirt: 3,
  sleeve: 3,
  training: 3,
  banner: 2,
  led: 1,
  naming: 1,
  programme: 1,
  digital: 1,
  dugout: 1,
};

export const SPONSOR_SLOT_PAY: Record<SponsorSlot, number> = {
  shirt: 1,
  sleeve: 0.55,
  training: 0.4,
  banner: 0.35,
  led: 0.45,
  naming: 0.85,
  programme: 0.22,
  digital: 0.28,
  dugout: 0.18,
};

export const SPONSOR_SLOTS = Object.keys(SPONSOR_SLOT_CAP) as SponsorSlot[];

export const SPONSOR_SLOT_LABEL: Record<SponsorSlot, string> = {
  shirt: "shirt front",
  sleeve: "sleeve",
  training: "training kit",
  banner: "perimeter banner",
  led: "LED ribbon",
  naming: "stadium naming",
  programme: "matchday programme",
  digital: "website and app",
  dugout: "dugout boards",
};

export function sponsorInventoryMax(): number {
  return SPONSOR_SLOTS.reduce((sum, slot) => sum + SPONSOR_SLOT_CAP[slot], 0);
}

export function dealSlot(deal: Pick<SponsorshipDeal, "slot">): SponsorSlot {
  return deal.slot ?? "shirt";
}

export function offerSlot(offer: Pick<SponsorOffer, "slot">): SponsorSlot {
  return offer.slot ?? "shirt";
}

export function listedWeeklyForSlot(offer: Pick<SponsorOffer, "weeklyIncome">, slot: SponsorSlot): number {
  return Math.round(offer.weeklyIncome * SPONSOR_SLOT_PAY[slot]);
}

export function fairWeeklyForSlot(reputation: number, slot: SponsorSlot): number {
  return Math.round((25000 + reputation * 450) * SPONSOR_SLOT_PAY[slot]);
}

export function dealsOnSlot(state: GameState, slot: SponsorSlot): SponsorshipDeal[] {
  return (state.sponsorships ?? []).filter(
    (s) => s.clubId === state.userClubId && s.isActive && dealSlot(s) === slot,
  );
}

export function slotIsFull(state: GameState, slot: SponsorSlot): boolean {
  return dealsOnSlot(state, slot).length >= SPONSOR_SLOT_CAP[slot];
}

export function openSlots(state: GameState): SponsorSlot[] {
  return SPONSOR_SLOTS.filter((slot) => !slotIsFull(state, slot));
}

export function firstOpenSlot(state: GameState, preferred?: SponsorSlot): SponsorSlot | null {
  const free = openSlots(state);
  if (!free.length) return null;
  if (preferred && free.includes(preferred)) return preferred;
  const rank: SponsorSlot[] = ["shirt", "naming", "sleeve", "led", "training", "banner", "digital", "programme", "dugout"];
  return rank.find((slot) => free.includes(slot)) ?? free[0]!;
}

export function inventoryUsed(state: GameState): number {
  return (state.sponsorships ?? []).filter((s) => s.clubId === state.userClubId && s.isActive).length;
}

/** One live partner per commercial sector (Travel, Telecom, Finance, …). */
export const SPONSOR_SECTOR_CAP = 1;

export function sectorCap(_sector: string): number {
  return SPONSOR_SECTOR_CAP;
}

export function dealSector(deal: Pick<SponsorshipDeal, "sector">): string {
  return (deal.sector ?? "").trim();
}

export function dealsOnSector(state: GameState, sector: string): SponsorshipDeal[] {
  const key = sector.trim().toLowerCase();
  if (!key) return [];
  return (state.sponsorships ?? []).filter(
    (s) => s.clubId === state.userClubId && s.isActive && dealSector(s).toLowerCase() === key,
  );
}

export function sectorIsFull(state: GameState, sector: string): boolean {
  if (!sector.trim()) return false;
  return dealsOnSector(state, sector).length >= sectorCap(sector);
}
