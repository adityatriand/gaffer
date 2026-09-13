export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function requireTauri(): void {
  if (!isTauri()) {
    throw new Error("Gaffer runs only as a desktop app. Use npm run dev:app");
  }
}
