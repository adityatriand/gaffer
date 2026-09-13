<script setup lang="ts">
import { useUiStore } from "../store/uiStore";

const ui = useUiStore();
</script>

<template>
  <Teleport to="body">
    <div class="toast-host" aria-live="polite">
      <button
        v-for="item in ui.toasts"
        :key="item.id"
        class="toast"
        :class="`toast--${item.kind}`"
        type="button"
        @click="ui.dismissToast(item.id)"
      >
        {{ item.text }}
      </button>
    </div>
  </Teleport>
</template>
