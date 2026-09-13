<script setup lang="ts">
import { computed } from "vue";
import { assistantRiskReport, staffOf, type StaffAdvice } from "../engine";
import { money } from "../lib/format";
import { useSaveStore } from "../store/saveStore";
import { useUiStore } from "../store/uiStore";
import Modal from "./Modal.vue";

const props = defineProps<{
  note: StaffAdvice | null;
}>();

const emit = defineEmits<{
  close: [];
}>();

const save = useSaveStore();
const ui = useUiStore();

const open = computed(() => Boolean(props.note && save.state));
const assistant = computed(() => (save.state ? staffOf(save.state, "assistant") : null));
const report = computed(() => (save.state && props.note ? assistantRiskReport(save.state, props.note) : null));
</script>

<template>
  <Modal :open="open" :title="ui.t('risk.title')" @close="emit('close')">
    <template v-if="report && assistant && note">
      <p class="desk-head__kicker">{{ assistant.name }} · {{ ui.t("staff.role.assistant") }}</p>
      <p class="staff-tip">
        <span class="badge" :class="report.verdict">{{ ui.t(`assistant.verdict.${report.verdict}`) }}</span>
        {{ ui.t(report.whyKey, report.whyVars) }}
      </p>
      <p class="lede">
        {{ ui.t("risk.ask", { desk: ui.t(`staff.role.${note.desk}`), action: ui.t(`staff.action.${note.action}`) }) }}
        <template v-if="report.cost > 0"> · {{ ui.t("risk.cost", { amount: money(report.cost) }) }}</template>
      </p>
      <p class="lede">{{ ui.adviceText(note, "summary") }}</p>
      <p class="lede">{{ ui.t("risk.lede") }}</p>
      <div class="risk-list" role="list">
        <article v-for="angle in report.angles" :key="angle.desk" class="risk-row" role="listitem">
          <p class="staff-tip">
            <span class="badge" :class="angle.verdict">{{ ui.t(`assistant.verdict.${angle.verdict}`) }}</span>
            {{ ui.t(`staff.role.${angle.desk}`) }}
            · {{ staffOf(save.state!, angle.desk).name }}
          </p>
          <p class="lede" style="margin: 0.35rem 0 0">{{ ui.t(angle.whyKey, angle.whyVars) }}</p>
        </article>
      </div>
    </template>
  </Modal>
</template>
