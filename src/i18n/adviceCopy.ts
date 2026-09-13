import type { StaffAdvice } from "../engine/types";
import { translate, type Locale } from "./messages";

const TACTIC_VARS = ["mentality", "press", "width", "tempo", "oppMent"] as const;

export function formatAdvice(locale: Locale, note: StaffAdvice, field: "summary" | "detail"): string {
  const key = field === "summary" ? note.summaryKey : note.detailKey;
  if (!key) return field === "summary" ? note.summary : note.detail;
  const vars: Record<string, string | number> = { ...(note.copyVars ?? {}) };
  if (note.suggestedSlot && vars.slot == null) {
    vars.slot = translate(locale, `sponsor.slot.${note.suggestedSlot}`);
  }
  if (vars.grade === "healthy" || vars.grade === "tight" || vars.grade === "crisis") {
    vars.grade = translate(locale, `cash.health.${vars.grade}`);
  }
  for (const name of TACTIC_VARS) {
    const id = vars[name];
    if (typeof id !== "string") continue;
    const prefix = name === "press" ? "tactics.press" : name === "width" ? "tactics.width" : name === "tempo" ? "tactics.tempo" : "tactics.ment";
    const labeled = translate(locale, `${prefix}.${id}`);
    if (labeled !== `${prefix}.${id}`) vars[name] = labeled;
  }
  return translate(locale, key, vars);
}
