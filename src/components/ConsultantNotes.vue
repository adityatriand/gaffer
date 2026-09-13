<script setup lang="ts">
import { computed, ref } from "vue";
import {
  adviceIsDismissed,
  adviceNeedsAction,
  financeConsultantNotes,
  isMoneyOutAdvice,
  marketingConsultantNotes,
  matchConsultantNotes,
  nutritionConsultantNotes,
  playerConsultantNotes,
  promoConsultantNotes,
  sponsorConsultantNotes,
  stadiumConsultantNotes,
  staffOf,
  type StaffAdvice,
  type StaffDesk,
} from "../engine";
import { useSaveStore } from "../store/saveStore";
import { useUiStore } from "../store/uiStore";
import AskAssistantModal from "./AskAssistantModal.vue";

const props = defineProps<{
  desk?: Extract<StaffDesk, "players" | "finance" | "marketing" | "stadium" | "sponsor" | "match" | "nutrition">;
  kinds?: StaffAdvice["action"][];
  pack?: "promo";
}>();

const emit = defineEmits<{
  follow: [note: StaffAdvice];
}>();

const save = useSaveStore();
const ui = useUiStore();
const desk = computed(() => props.desk ?? "players");
const riskNote = ref<StaffAdvice | null>(null);

const staff = computed(() => (save.state ? staffOf(save.state, desk.value) : null));
const notes = computed(() => {
  if (!save.state) return [];
  const all =
    desk.value === "finance"
      ? financeConsultantNotes(save.state)
      : desk.value === "marketing"
        ? props.pack === "promo"
          ? promoConsultantNotes(save.state)
          : marketingConsultantNotes(save.state)
        : desk.value === "stadium"
          ? stadiumConsultantNotes(save.state)
          : desk.value === "sponsor"
            ? sponsorConsultantNotes(save.state)
            : desk.value === "match"
              ? matchConsultantNotes(save.state)
              : desk.value === "nutrition"
                ? nutritionConsultantNotes(save.state)
                : playerConsultantNotes(save.state);
  if (!props.kinds?.length) return all;
  return all.filter((n) => props.kinds!.includes(n.action));
});

const visible = computed(() =>
  save.state ? notes.value.filter((n) => !adviceIsDismissed(save.state!, n)) : [],
);

async function pass(note: StaffAdvice) {
  await save.passAdvice(note);
}
</script>

<template>
  <section v-if="staff && visible.length" class="advice-desk">
    <p class="desk-head__kicker">{{ ui.t(`staff.role.${desk}`) }} · {{ staff.name }}</p>
    <div class="advice-rail" role="list">
      <article v-for="n in visible" :key="`${n.suggestedProposalId ?? n.summary}-${n.action}`" class="advice-card" role="listitem">
        <p class="staff-tip">
          <span class="badge" :class="n.action">{{ ui.t(`staff.action.${n.action}`) }}</span>
          {{ ui.adviceText(n, "summary") }}
        </p>
        <p class="lede advice-card__detail">{{ ui.adviceText(n, "detail") }}</p>
        <div
          v-if="adviceNeedsAction(n) || (n.action !== 'hold' && isMoneyOutAdvice(n))"
          class="advice-card__actions"
        >
          <button v-if="adviceNeedsAction(n)" class="btn secondary" type="button" @click="emit('follow', n)">
            {{ ui.t("staff.follow") }}
          </button>
          <button v-if="adviceNeedsAction(n) && isMoneyOutAdvice(n)" class="btn secondary" type="button" @click="riskNote = n">
            {{ ui.t("staff.askAssistant") }}
          </button>
          <button v-if="adviceNeedsAction(n)" class="btn secondary" type="button" :disabled="save.busy" @click="pass(n)">
            {{ ui.t("staff.dismiss") }}
          </button>
        </div>
      </article>
    </div>
    <AskAssistantModal :note="riskNote" @close="riskNote = null" />
  </section>
</template>
