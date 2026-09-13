<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import Modal from "./Modal.vue";
import {
  assistantBrief,
  type AdviceAction,
  type AssistantRuling,
  type StaffDesk,
} from "../engine";
import { useSaveStore } from "../store/saveStore";
import { useUiStore } from "../store/uiStore";

defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();

const save = useSaveStore();
const ui = useUiStore();
const brief = computed(() => (save.state ? assistantBrief(save.state) : []));

function deskPath(item: AssistantRuling): string {
  const action: AdviceAction = item.source.action;
  if (action === "buy" || action === "sell" || item.desk === "transfer") return "/transfers";
  const map: Record<StaffDesk, string> = {
    assistant: "/office",
    sponsor: "/sponsorship",
    marketing: "/marketing",
    transfer: "/transfers",
    stadium: "/stadium",
    nutrition: "/nutrition",
    match: "/tactics",
    players: "/squad",
    finance: "/finances",
  };
  return map[item.desk];
}
</script>

<template>
  <Modal :open="open" :title="ui.t('assistant.title')" @close="emit('close')">
    <div class="assistant-modal">
      <p class="lede">{{ ui.t("assistant.lede") }}</p>
      <section v-if="brief.length" class="advice-desk advice-desk--modal">
        <div class="advice-rail advice-rail--stack" role="list">
          <article
            v-for="item in brief"
            :key="`${item.desk}-${item.source.action}-${item.source.summaryKey ?? item.source.summary}`"
            class="advice-card"
            role="listitem"
          >
            <p class="staff-tip">
              <span class="badge" :class="item.verdict">{{ ui.t(`assistant.verdict.${item.verdict}`) }}</span>
              {{ ui.t(`staff.role.${item.desk}`) }}
            </p>
            <p class="lede advice-card__detail">
              <span class="badge" :class="item.source.action">{{ ui.t(`staff.action.${item.source.action}`) }}</span>
              {{ ui.adviceText(item.source, "summary") }}
            </p>
            <p class="lede advice-card__detail">{{ ui.t(item.whyKey, item.whyVars) }}</p>
            <RouterLink class="btn secondary" :to="deskPath(item)" @click="emit('close')">
              {{ ui.t("assistant.open") }}
            </RouterLink>
          </article>
        </div>
      </section>
      <p v-else class="lede">{{ ui.t("assistant.empty") }}</p>
    </div>
  </Modal>
</template>
