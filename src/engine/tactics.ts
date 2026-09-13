import type {
  Formation,
  Mentality,
  Player,
  Position,
  Pressing,
  TeamTactics,
  Tempo,
  Width,
} from "./types";
import { overall } from "./ratings";

export const FORMATIONS: Formation[] = [
  "4-3-3",
  "4-2-3-1",
  "4-4-2",
  "4-1-4-1",
  "4-5-1",
  "3-5-2",
  "3-4-3",
  "5-3-2",
  "5-4-1",
];

export const MENTALITIES: { id: Mentality; label: string }[] = [
  { id: "park-the-bus", label: "Park the bus" },
  { id: "defensive", label: "Defensive" },
  { id: "balanced", label: "Balanced" },
  { id: "attacking", label: "Attacking" },
  { id: "all-out", label: "All-out attack" },
];

export const PRESSING: { id: Pressing; label: string }[] = [
  { id: "low", label: "Low block" },
  { id: "medium", label: "Standard" },
  { id: "high", label: "High press" },
];

export const WIDTHS: { id: Width; label: string }[] = [
  { id: "narrow", label: "Narrow" },
  { id: "normal", label: "Normal" },
  { id: "wide", label: "Wide" },
];

export const TEMPOS: { id: Tempo; label: string }[] = [
  { id: "slow", label: "Slow" },
  { id: "normal", label: "Normal" },
  { id: "fast", label: "Fast" },
];

export type FormationSlot = { position: Position; label: string; x: number; y: number };

const SHAPES: Record<Formation, FormationSlot[]> = {
  "4-3-3": [
    { position: "GK", label: "GK", x: 50, y: 90 },
    { position: "DF", label: "LB", x: 12, y: 72 },
    { position: "DF", label: "CB", x: 34, y: 74 },
    { position: "DF", label: "CB", x: 66, y: 74 },
    { position: "DF", label: "RB", x: 88, y: 72 },
    { position: "MF", label: "CM", x: 28, y: 48 },
    { position: "MF", label: "CM", x: 50, y: 52 },
    { position: "MF", label: "CM", x: 72, y: 48 },
    { position: "FW", label: "LW", x: 16, y: 18 },
    { position: "FW", label: "ST", x: 50, y: 14 },
    { position: "FW", label: "RW", x: 84, y: 18 },
  ],
  "4-2-3-1": [
    { position: "GK", label: "GK", x: 50, y: 90 },
    { position: "DF", label: "LB", x: 12, y: 72 },
    { position: "DF", label: "CB", x: 34, y: 74 },
    { position: "DF", label: "CB", x: 66, y: 74 },
    { position: "DF", label: "RB", x: 88, y: 72 },
    { position: "MF", label: "DM", x: 35, y: 58 },
    { position: "MF", label: "DM", x: 65, y: 58 },
    { position: "MF", label: "LAM", x: 16, y: 32 },
    { position: "MF", label: "CAM", x: 50, y: 30 },
    { position: "MF", label: "RAM", x: 84, y: 32 },
    { position: "FW", label: "ST", x: 50, y: 12 },
  ],
  "4-4-2": [
    { position: "GK", label: "GK", x: 50, y: 90 },
    { position: "DF", label: "LB", x: 12, y: 72 },
    { position: "DF", label: "CB", x: 34, y: 74 },
    { position: "DF", label: "CB", x: 66, y: 74 },
    { position: "DF", label: "RB", x: 88, y: 72 },
    { position: "MF", label: "LM", x: 14, y: 44 },
    { position: "MF", label: "CM", x: 38, y: 48 },
    { position: "MF", label: "CM", x: 62, y: 48 },
    { position: "MF", label: "RM", x: 86, y: 44 },
    { position: "FW", label: "ST", x: 38, y: 16 },
    { position: "FW", label: "ST", x: 62, y: 16 },
  ],
  "4-1-4-1": [
    { position: "GK", label: "GK", x: 50, y: 90 },
    { position: "DF", label: "LB", x: 12, y: 72 },
    { position: "DF", label: "CB", x: 34, y: 74 },
    { position: "DF", label: "CB", x: 66, y: 74 },
    { position: "DF", label: "RB", x: 88, y: 72 },
    { position: "MF", label: "DM", x: 50, y: 58 },
    { position: "MF", label: "LM", x: 14, y: 38 },
    { position: "MF", label: "CM", x: 38, y: 40 },
    { position: "MF", label: "CM", x: 62, y: 40 },
    { position: "MF", label: "RM", x: 86, y: 38 },
    { position: "FW", label: "ST", x: 50, y: 14 },
  ],
  "4-5-1": [
    { position: "GK", label: "GK", x: 50, y: 90 },
    { position: "DF", label: "LB", x: 12, y: 72 },
    { position: "DF", label: "CB", x: 34, y: 74 },
    { position: "DF", label: "CB", x: 66, y: 74 },
    { position: "DF", label: "RB", x: 88, y: 72 },
    { position: "MF", label: "LM", x: 12, y: 42 },
    { position: "MF", label: "CM", x: 32, y: 50 },
    { position: "MF", label: "CM", x: 50, y: 46 },
    { position: "MF", label: "CM", x: 68, y: 50 },
    { position: "MF", label: "RM", x: 88, y: 42 },
    { position: "FW", label: "ST", x: 50, y: 14 },
  ],
  "3-5-2": [
    { position: "GK", label: "GK", x: 50, y: 90 },
    { position: "DF", label: "CB", x: 26, y: 74 },
    { position: "DF", label: "CB", x: 50, y: 76 },
    { position: "DF", label: "CB", x: 74, y: 74 },
    { position: "MF", label: "LWB", x: 10, y: 48 },
    { position: "MF", label: "CM", x: 34, y: 50 },
    { position: "MF", label: "CM", x: 50, y: 54 },
    { position: "MF", label: "CM", x: 66, y: 50 },
    { position: "MF", label: "RWB", x: 90, y: 48 },
    { position: "FW", label: "ST", x: 38, y: 16 },
    { position: "FW", label: "ST", x: 62, y: 16 },
  ],
  "3-4-3": [
    { position: "GK", label: "GK", x: 50, y: 90 },
    { position: "DF", label: "CB", x: 26, y: 74 },
    { position: "DF", label: "CB", x: 50, y: 76 },
    { position: "DF", label: "CB", x: 74, y: 74 },
    { position: "MF", label: "LM", x: 14, y: 46 },
    { position: "MF", label: "CM", x: 38, y: 50 },
    { position: "MF", label: "CM", x: 62, y: 50 },
    { position: "MF", label: "RM", x: 86, y: 46 },
    { position: "FW", label: "LW", x: 18, y: 16 },
    { position: "FW", label: "ST", x: 50, y: 12 },
    { position: "FW", label: "RW", x: 82, y: 16 },
  ],
  "5-3-2": [
    { position: "GK", label: "GK", x: 50, y: 90 },
    { position: "DF", label: "LWB", x: 8, y: 62 },
    { position: "DF", label: "CB", x: 26, y: 76 },
    { position: "DF", label: "CB", x: 50, y: 78 },
    { position: "DF", label: "CB", x: 74, y: 76 },
    { position: "DF", label: "RWB", x: 92, y: 62 },
    { position: "MF", label: "CM", x: 32, y: 46 },
    { position: "MF", label: "CM", x: 50, y: 50 },
    { position: "MF", label: "CM", x: 68, y: 46 },
    { position: "FW", label: "ST", x: 38, y: 16 },
    { position: "FW", label: "ST", x: 62, y: 16 },
  ],
  "5-4-1": [
    { position: "GK", label: "GK", x: 50, y: 90 },
    { position: "DF", label: "LWB", x: 8, y: 62 },
    { position: "DF", label: "CB", x: 26, y: 76 },
    { position: "DF", label: "CB", x: 50, y: 78 },
    { position: "DF", label: "CB", x: 74, y: 76 },
    { position: "DF", label: "RWB", x: 92, y: 62 },
    { position: "MF", label: "LM", x: 18, y: 40 },
    { position: "MF", label: "CM", x: 40, y: 46 },
    { position: "MF", label: "CM", x: 60, y: 46 },
    { position: "MF", label: "RM", x: 82, y: 40 },
    { position: "FW", label: "ST", x: 50, y: 14 },
  ],
};

export function formationSlots(formation: Formation): FormationSlot[] {
  return SHAPES[formation] ?? SHAPES["4-3-3"];
}

export function defaultTactics(): TeamTactics {
  return {
    mentality: "balanced",
    pressing: "medium",
    width: "normal",
    tempo: "normal",
  };
}

export function tacticsOf(tactics?: TeamTactics): TeamTactics {
  return { ...defaultTactics(), ...tactics };
}

export function formationModifier(
  formation: string,
  tactics?: TeamTactics,
): { attack: number; defence: number } {
  const shape: Record<string, { attack: number; defence: number }> = {
    "4-3-3": { attack: 1.04, defence: 0.98 },
    "4-2-3-1": { attack: 1.02, defence: 1.02 },
    "4-4-2": { attack: 0.98, defence: 1.05 },
    "4-1-4-1": { attack: 0.94, defence: 1.08 },
    "4-5-1": { attack: 0.92, defence: 1.1 },
    "3-5-2": { attack: 1.06, defence: 0.94 },
    "3-4-3": { attack: 1.1, defence: 0.9 },
    "5-3-2": { attack: 0.9, defence: 1.12 },
    "5-4-1": { attack: 0.88, defence: 1.14 },
  };
  const ment: Record<Mentality, { attack: number; defence: number }> = {
    "park-the-bus": { attack: 0.86, defence: 1.16 },
    defensive: { attack: 0.93, defence: 1.08 },
    balanced: { attack: 1, defence: 1 },
    attacking: { attack: 1.08, defence: 0.93 },
    "all-out": { attack: 1.16, defence: 0.84 },
  };
  const press: Record<Pressing, number> = { low: 0.97, medium: 1, high: 1.04 };
  const width: Record<Width, number> = { narrow: 0.98, normal: 1, wide: 1.03 };
  const tempo: Record<Tempo, number> = { slow: 0.97, normal: 1, fast: 1.04 };
  const t = tacticsOf(tactics);
  const s = shape[formation] ?? shape["4-3-3"];
  const m = ment[t.mentality];
  const atk = s.attack * m.attack * press[t.pressing] * width[t.width] * tempo[t.tempo];
  const def = s.defence * m.defence * (t.pressing === "high" ? 0.97 : t.pressing === "low" ? 1.04 : 1);
  return { attack: atk, defence: def };
}

export function availablePlayers(players: Player[], clubId: string): Player[] {
  return players.filter((p) => p.clubId === clubId && p.injuredDays <= 0);
}

export function pickStartingXi(players: Player[], clubId: string, formation: Formation): Player[] {
  const slots = formationSlots(formation);
  const pool = availablePlayers(players, clubId)
    .slice()
    .sort((a, b) => overall(b) - overall(a));
  const used = new Set<string>();
  const xi: Player[] = [];

  for (const slot of slots) {
    const pick =
      pool.find((p) => p.position === slot.position && !used.has(p.id)) ??
      pool.find((p) => !used.has(p.id));
    if (pick) {
      used.add(pick.id);
      xi.push(pick);
    }
  }
  return xi;
}

export function applyFormation(
  players: Player[],
  clubId: string,
  formation: Formation,
  starterIds?: string[],
): Player[] {
  const slots = formationSlots(formation);
  let xiIds = starterIds;
  if (!xiIds || xiIds.length !== 11) {
    xiIds = pickStartingXi(players, clubId, formation).map((p) => p.id);
  }

  const order = new Map(xiIds.map((id, i) => [id, i]));
  return players.map((p) => {
    if (p.clubId !== clubId) return p;
    const idx = order.get(p.id);
    if (idx === undefined) {
      return { ...p, isStarter: false, squadOrder: 100 + p.squadOrder };
    }
    const slot = slots[idx];
    return {
      ...p,
      isStarter: true,
      squadOrder: idx,
      position: p.position === "GK" || slot.position === p.position ? p.position : p.position,
    };
  });
}

export function clubXi(players: Player[], clubId: string, formation: Formation): Player[] {
  const starters = players
    .filter((p) => p.clubId === clubId && p.isStarter && p.injuredDays <= 0)
    .sort((a, b) => a.squadOrder - b.squadOrder);
  if (starters.length === 11) return starters;
  return pickStartingXi(players, clubId, formation);
}

export function preferredTaker(xi: Player[], preferredId: string | undefined, fallback: Player[]): Player {
  const hit = preferredId ? xi.find((p) => p.id === preferredId) : undefined;
  return hit ?? fallback[0] ?? xi[0];
}

export type CounterWhy = "chase" | "protect" | "vs-attack" | "vs-block" | "probe";

export type CounterShapePlan = {
  formation: Formation;
  mentality: Mentality;
  pressing: Pressing;
  width: Width;
  tempo: Tempo;
  stance: "contain" | "probe" | "press";
  why: CounterWhy;
};

function coverShape(squad: Player[], want: Formation): Formation {
  const df = squad.filter((p) => p.injuredDays <= 0 && p.position === "DF").length;
  const fw = squad.filter((p) => p.injuredDays <= 0 && p.position === "FW").length;
  if ((want === "5-3-2" || want === "5-4-1") && df < 4) return "4-1-4-1";
  if ((want === "3-4-3" || want === "3-5-2") && df < 3) return "4-2-3-1";
  if ((want === "3-4-3" || want === "4-3-3") && fw < 2) return "4-2-3-1";
  return want;
}

/** In-match reaction: chase/protect on the score, or counter the other side's live shape. */
export function counterShapePlan(input: {
  squad: Player[];
  isHome: boolean;
  minute: number;
  goalsFor: number;
  goalsAgainst: number;
  oppFormation: Formation;
  oppMentality: Mentality;
}): CounterShapePlan {
  const trail = input.goalsAgainst - input.goalsFor;
  const lead = input.goalsFor - input.goalsAgainst;
  const late = input.minute >= 70;
  const mid = input.minute >= 45;
  const oppStorm =
    input.oppMentality === "attacking" ||
    input.oppMentality === "all-out" ||
    input.oppFormation === "3-4-3" ||
    input.oppFormation === "3-5-2";
  const oppPark =
    input.oppMentality === "park-the-bus" ||
    input.oppMentality === "defensive" ||
    input.oppFormation === "5-4-1" ||
    input.oppFormation === "5-3-2" ||
    input.oppFormation === "4-5-1";

  if (trail >= 2 || (trail >= 1 && late)) {
    return {
      formation: coverShape(input.squad, "3-4-3"),
      mentality: trail >= 2 && late ? "all-out" : "attacking",
      pressing: "high",
      width: "wide",
      tempo: "fast",
      stance: "press",
      why: "chase",
    };
  }
  if (lead >= 2 || (lead >= 1 && late)) {
    return {
      formation: coverShape(input.squad, oppStorm ? "5-4-1" : "5-3-2"),
      mentality: late ? "park-the-bus" : "defensive",
      pressing: "low",
      width: "narrow",
      tempo: "slow",
      stance: "contain",
      why: "protect",
    };
  }
  if (oppStorm) {
    return {
      formation: coverShape(input.squad, "5-4-1"),
      mentality: "defensive",
      pressing: "medium",
      width: "narrow",
      tempo: "slow",
      stance: "contain",
      why: "vs-attack",
    };
  }
  if (oppPark) {
    return {
      formation: coverShape(input.squad, "4-3-3"),
      mentality: "attacking",
      pressing: "medium",
      width: "wide",
      tempo: mid ? "fast" : "normal",
      stance: "press",
      why: "vs-block",
    };
  }
  return {
    formation: coverShape(input.squad, input.isHome ? "4-2-3-1" : "4-1-4-1"),
    mentality: "balanced",
    pressing: "medium",
    width: "normal",
    tempo: "normal",
    stance: "probe",
    why: "probe",
  };
}
