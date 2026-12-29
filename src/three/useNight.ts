import { computed } from "vue";
import { useUiStore } from "../store/uiStore";

// 3D scenes go to floodlit night under the dark theme (or "Match macOS" while macOS is dark).
export function useNight() {
  const ui = useUiStore();
  const darkSystem = window.matchMedia("(prefers-color-scheme: dark)");
  return computed(() => ui.theme === "dark" || (ui.theme === "system" && darkSystem.matches));
}
