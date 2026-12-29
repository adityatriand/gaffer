<script setup lang="ts">
import { computed } from "vue";
import ComboBox from "./ComboBox.vue";
import { useUiStore, type Theme } from "../store/uiStore";

const ui = useUiStore();
const options = computed(() =>
  (["light", "dark", "system"] as const).map((value) => ({ value, label: ui.t(`theme.${value}`) })),
);
</script>

<template>
  <div class="lang-switch theme-switch">
    <ComboBox
      :model-value="ui.theme"
      :options="options"
      :label="ui.t('theme.label')"
      :searchable="false"
      @update:model-value="(value: string) => ui.setTheme(value as Theme)"
    />
  </div>
</template>
