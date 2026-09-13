import { invoke } from "@tauri-apps/api/core";
import type { GameState, SaveSummary } from "../../engine/types";
import { requireTauri } from "../tauri";

export async function listSaves(): Promise<SaveSummary[]> {
  requireTauri();
  return invoke<SaveSummary[]>("list_saves");
}

export async function writeSave(state: GameState): Promise<SaveSummary> {
  requireTauri();
  return invoke<SaveSummary>("write_save", { state });
}

export async function loadSave(saveId: string): Promise<GameState> {
  requireTauri();
  return invoke<GameState>("load_save", { saveId });
}

export async function deleteSave(saveId: string): Promise<void> {
  requireTauri();
  try {
    await invoke("delete_save", { saveId });
  } catch {
    await invoke("delete_save", { save_id: saveId });
  }
}
