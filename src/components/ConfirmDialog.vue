<script setup lang="ts">
import { onBeforeUnmount, watch } from "vue";
import { useUiStore } from "../store/uiStore";

const ui = useUiStore();

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") ui.resolveConfirm(false);
  if (e.key === "Enter") ui.resolveConfirm(true);
}

watch(
  () => ui.confirmAsk,
  (ask) => {
    if (ask) document.addEventListener("keydown", onKey);
    else document.removeEventListener("keydown", onKey);
  },
);

onBeforeUnmount(() => document.removeEventListener("keydown", onKey));
</script>

<template>
  <Teleport to="body">
    <div
      v-if="ui.confirmAsk"
      class="modal-root confirm-root"
      role="presentation"
      @click.self="ui.resolveConfirm(false)"
    >
      <div class="modal modal--confirm" role="alertdialog" aria-modal="true">
        <header class="modal__head">
          <h2>{{ ui.confirmAsk.title }}</h2>
        </header>
        <div class="modal__body">
          <p class="lede" style="margin: 0">{{ ui.confirmAsk.body }}</p>
          <div class="confirm-actions">
            <button class="btn secondary" type="button" @click="ui.resolveConfirm(false)">
              {{ ui.confirmAsk.cancelLabel || ui.t("confirm.cancel") }}
            </button>
            <button
              class="btn"
              :class="{ danger: ui.confirmAsk.danger }"
              type="button"
              @click="ui.resolveConfirm(true)"
            >
              {{ ui.confirmAsk.confirmLabel || ui.t("confirm.ok") }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
