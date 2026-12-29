import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { requireTauri } from "../tauri";

export type UpdateStatus = { current: string; latest?: string; available: boolean; url?: string; message: string };
export type UpdateProgress = { received: number; total?: number; phase: "download" | "install" };

export async function checkUpdate(): Promise<UpdateStatus> {
  requireTauri();
  return invoke<UpdateStatus>("check_update");
}

// Downloads, replaces /Applications/Gaffer.app and quits; the new build reopens itself.
export async function installUpdate(url: string, onProgress: (p: UpdateProgress) => void): Promise<void> {
  requireTauri();
  const unlisten: UnlistenFn = await listen<UpdateProgress>("update-progress", (event) => onProgress(event.payload));
  try {
    await invoke("install_update", { url });
  } finally {
    unlisten();
  }
}
