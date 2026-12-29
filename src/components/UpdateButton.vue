<script setup lang="ts">
import { ref } from "vue";
import { useUiStore } from "../store/uiStore";
import { checkUpdate, installUpdate } from "../lib/ipc/updates";

const ui = useUiStore();
const busy = ref(false);
const label = ref("");

async function check() {
  busy.value = true;
  label.value = ui.t("update.checking");
  try {
    const status = await checkUpdate();
    if (!status.available || !status.url) {
      ui.toast(status.message, "ok");
      return;
    }
    const go = await ui.confirm({
      title: ui.t("update.readyTitle", { version: status.latest ?? "" }),
      body: ui.t("update.readyBody", { current: status.current }),
      confirmLabel: ui.t("update.install"),
    });
    if (!go) return;
    await installUpdate(status.url, (p) => {
      label.value = p.phase === "install" || !p.total
        ? ui.t("update.installing")
        : ui.t("update.downloading", { percent: Math.round((p.received / p.total) * 100) });
    });
  } catch (e) {
    ui.toast(e instanceof Error ? e.message : String(e), "error");
  } finally {
    busy.value = false;
    label.value = "";
  }
}
</script>

<template>
  <button class="btn secondary" type="button" :disabled="busy" @click="check">
    {{ label || ui.t("update.check") }}
  </button>
</template>
