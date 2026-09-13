<script setup lang="ts">
import { useUiStore } from "../store/uiStore";

defineProps<{
  kicker?: string;
  title: string;
  lede?: string;
}>();

const ui = useUiStore();
</script>

<template>
  <header class="desk-head">
    <div>
      <p class="desk-head__kicker">{{ kicker ?? ui.t("desk.kicker") }}</p>
      <h1 class="page-title">{{ title }}</h1>
      <p v-if="lede" class="lede desk-head__lede">{{ lede }}</p>
    </div>
    <div v-if="$slots.stats" class="desk-head__stats">
      <slot name="stats" />
    </div>
  </header>
</template>
