<script setup lang="ts">
import ComboBox from "./ComboBox.vue";
import { useUiStore } from "../store/uiStore";
import type { Locale } from "../i18n/messages";

const ui = useUiStore();

async function onChange(value: string) {
  await ui.setLocale(value as Locale);
}
</script>

<template>
  <div class="lang-switch">
    <ComboBox
      :model-value="ui.locale"
      :options="ui.localeOptions"
      :label="ui.t('lang.label')"
      :searchable="false"
      @update:model-value="onChange"
    />
  </div>
</template>
