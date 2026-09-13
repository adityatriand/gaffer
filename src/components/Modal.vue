<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from "vue";
import { useUiStore } from "../store/uiStore";

const props = defineProps<{
  open: boolean;
  title?: string;
  narrow?: boolean;
}>();

const emit = defineEmits<{
  close: [];
}>();

const ui = useUiStore();
const closeLabel = computed(() => ui.t("common.close"));

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") emit("close");
}

watch(
  () => props.open,
  (open) => {
    document.body.style.overflow = open ? "hidden" : "";
    if (open) document.addEventListener("keydown", onKey);
    else document.removeEventListener("keydown", onKey);
  },
);

onBeforeUnmount(() => {
  document.body.style.overflow = "";
  document.removeEventListener("keydown", onKey);
});
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="modal-root" role="presentation" @click.self="emit('close')">
      <div class="modal" :class="{ 'modal--narrow': narrow }" role="dialog" aria-modal="true">
        <header class="modal__head">
          <h2>{{ title }}</h2>
          <button class="btn secondary" type="button" @click="emit('close')">{{ closeLabel }}</button>
        </header>
        <div class="modal__body">
          <slot />
        </div>
      </div>
    </div>
  </Teleport>
</template>
