import { defineStore } from "pinia";
import { ref } from "vue";
import { LOCALES, translate, type Locale } from "../i18n/messages";
import { formatAdvice } from "../i18n/adviceCopy";
import type { StaffAdvice } from "../engine/types";
import { setMoneyLocale } from "../lib/format";
import { isTauri } from "../lib/tauri";
import * as settingsApi from "../lib/ipc/settings";

export type ToastKind = "ok" | "warn" | "error";

export type ConfirmAsk = {
  title: string;
  body: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};

export type ToastItem = {
  id: number;
  text: string;
  kind: ToastKind;
};

export type Theme = "light" | "dark" | "system";

export const useUiStore = defineStore("ui", () => {
  const locale = ref<Locale>("en");
  const theme = ref<Theme>("light");
  const localeOptions = LOCALES.map((l) => ({ value: l.value, label: l.label }));
  const confirmAsk = ref<ConfirmAsk | null>(null);
  const toasts = ref<ToastItem[]>([]);
  let confirmResolve: ((ok: boolean) => void) | null = null;
  let toastSeq = 0;
  const toastTimers = new Map<number, number>();

  function t(key: string, vars?: Record<string, string | number>) {
    return translate(locale.value, key, vars);
  }

  async function loadLocale(): Promise<void> {
    if (!isTauri()) return;
    try {
      const saved = await settingsApi.getSetting("locale");
      if (saved === "en" || saved === "id") {
        locale.value = saved;
        setMoneyLocale(saved);
      }
    } catch {
      /* keep default */
    }
  }

  function applyTheme(next: Theme) {
    theme.value = next;
    document.documentElement.dataset.theme = next;
  }

  async function loadTheme(): Promise<void> {
    applyTheme("light");
    if (!isTauri()) return;
    try {
      const saved = await settingsApi.getSetting("theme");
      if (saved === "light" || saved === "dark" || saved === "system") applyTheme(saved);
    } catch {
      /* keep default */
    }
  }

  async function setTheme(next: Theme): Promise<void> {
    applyTheme(next);
    if (!isTauri()) return;
    try {
      await settingsApi.setSetting("theme", next);
    } catch {
      /* ignore */
    }
  }

  async function setLocale(next: Locale): Promise<void> {
    locale.value = next;
    setMoneyLocale(next);
    if (!isTauri()) return;
    try {
      await settingsApi.setSetting("locale", next);
    } catch {
      /* ignore */
    }
  }

  function confirm(ask: ConfirmAsk): Promise<boolean> {
    if (confirmResolve) confirmResolve(false);
    confirmAsk.value = ask;
    return new Promise((resolve) => {
      confirmResolve = resolve;
    });
  }

  function resolveConfirm(ok: boolean) {
    confirmAsk.value = null;
    const done = confirmResolve;
    confirmResolve = null;
    done?.(ok);
  }

  function dismissToast(id: number) {
    const timer = toastTimers.get(id);
    if (timer) window.clearTimeout(timer);
    toastTimers.delete(id);
    toasts.value = toasts.value.filter((item) => item.id !== id);
  }

  function toast(text: string, kind: ToastKind = "ok") {
    const id = ++toastSeq;
    toasts.value = [...toasts.value, { id, text, kind }].slice(-4);
    const timer = window.setTimeout(() => dismissToast(id), 3400);
    toastTimers.set(id, timer);
  }

  async function commit(
    ask: ConfirmAsk & { success?: string; fn: () => Promise<unknown> | unknown },
  ): Promise<boolean> {
    const ok = await confirm({
      confirmLabel: ask.confirmLabel ?? t("confirm.ok"),
      cancelLabel: ask.cancelLabel ?? t("confirm.cancel"),
      ...ask,
    });
    if (!ok) return false;
    try {
      await ask.fn();
      toast(ask.success ?? t("toast.ok"), "ok");
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
      return false;
    }
  }

  function adviceText(note: StaffAdvice, field: "summary" | "detail"): string {
    return formatAdvice(locale.value, note, field);
  }

  return {
    locale,
    localeOptions,
    t,
    adviceText,
    loadLocale,
    setLocale,
    theme,
    loadTheme,
    setTheme,
    confirmAsk,
    toasts,
    confirm,
    resolveConfirm,
    toast,
    dismissToast,
    commit,
  };
});
