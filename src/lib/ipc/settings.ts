import { invoke } from "@tauri-apps/api/core";
import { requireTauri } from "../tauri";

export async function getSetting(key: string): Promise<string | null> {
  requireTauri();
  const value = await invoke<string | null>("get_setting", { key });
  return value;
}

export async function setSetting(key: string, value: string): Promise<void> {
  requireTauri();
  await invoke("set_setting", { key, value });
}
