<script setup lang="ts">
import { computed, ref } from "vue";
import { adviseProposal, isMoneyOutAdvice, pendingProposals, type ProposalKind, type StaffAdvice } from "../engine";
import { money } from "../lib/format";
import { useSaveStore } from "../store/saveStore";
import { useUiStore } from "../store/uiStore";
import AskAssistantModal from "./AskAssistantModal.vue";

const props = defineProps<{ kind?: ProposalKind; incoming?: boolean }>();
const save = useSaveStore();
const ui = useUiStore();
const riskNote = ref<StaffAdvice | null>(null);

const items = computed(() => {
  if (!save.state) return [];
  const all = pendingProposals(save.state);
  return all.filter((p) => {
    if (props.kind && p.kind !== props.kind) return false;
    if (props.incoming === true) return Boolean(p.incoming);
    if (props.incoming === false) return !p.incoming;
    return true;
  });
});

function tip(id: string) {
  const p = items.value.find((x) => x.id === id);
  if (!save.state || !p) return null;
  return adviseProposal(save.state, p);
}

async function accept(id: string) {
  await ui.commit({
    title: ui.t("confirm.acceptTitle"),
    body: ui.t("confirm.body"),
    success: ui.t("toast.accepted"),
    fn: () => save.acceptOffer(id),
  });
}

async function decline(id: string) {
  await ui.commit({
    title: ui.t("confirm.rejectTitle"),
    body: ui.t("confirm.rejectBody"),
    danger: true,
    success: ui.t("toast.rejected"),
    fn: () => save.declineOffer(id),
  });
}

async function follow(id: string) {
  const a = tip(id);
  const p = items.value.find((x) => x.id === id);
  if (!a || !p) return;
  await ui.commit({
    title: ui.t("confirm.followTitle"),
    body: a.detail ? ui.adviceText(a, "detail") : a.summary,
    success: ui.t("toast.followed"),
    fn: async () => {
      if (a.action === "approve") await save.acceptOffer(id);
      else if (a.action === "reject") await save.declineOffer(id);
      else if (a.action === "renegotiate") {
        await save.renegotiateOffer(id, { weeklyIncome: a.suggestedWeekly, cost: a.suggestedCost });
      }
    },
  });
}
</script>

<template>
  <article v-if="items.length" class="card" style="margin-bottom: 1rem">
    <p class="desk-head__kicker">{{ ui.t("inbox.kicker") }}</p>
    <h2>{{ incoming === false ? ui.t("inbox.pitches") : incoming ? ui.t("inbox.inbound") : ui.t("inbox.open") }}</h2>
    <div class="desk-inbox">
      <div v-for="p in items" :key="p.id" class="inbox-item">
        <div>
          <strong>{{ p.title }} <span class="badge" :class="p.status">{{ p.status }}</span></strong>
          <p>{{ p.note }}</p>
          <p v-if="tip(p.id)" class="staff-tip">
            <span class="badge" :class="tip(p.id)!.action">{{ ui.t(`staff.action.${tip(p.id)!.action}`) }}</span>
            {{ tip(p.id)!.staffName }}: {{ ui.adviceText(tip(p.id)!, "summary") }} {{ ui.adviceText(tip(p.id)!, "detail") }}
          </p>
          <p class="lede" style="margin: 0.25rem 0 0">
            {{ ui.t("inbox.filed", { day: p.submittedDay }) }}
            <template v-if="p.status === 'pending'"> · reply D{{ p.resolveOnDay }}</template>
            <template v-if="p.counterWeekly"> · {{ money(p.counterWeekly) }}/wk</template>
            <template v-if="p.counterCost"> · {{ money(p.counterCost) }}</template>
          </p>
        </div>
        <div class="save-card__actions" style="margin: 0; min-width: 9rem">
          <template v-if="p.status === 'counter' || (p.incoming && p.status === 'pending')">
            <button class="btn" type="button" :disabled="save.busy" @click="accept(p.id)">{{ ui.t("common.accept") }}</button>
            <button
              v-if="tip(p.id) && tip(p.id)!.action !== 'hold'"
              class="btn secondary"
              type="button"
              :disabled="save.busy"
              @click="follow(p.id)"
            >
              {{ ui.t("staff.follow") }}
            </button>
            <button
              v-if="tip(p.id) && isMoneyOutAdvice(tip(p.id)!)"
              class="btn secondary"
              type="button"
              :disabled="save.busy"
              @click="riskNote = tip(p.id)"
            >
              {{ ui.t("staff.askAssistant") }}
            </button>
            <button class="btn secondary" type="button" :disabled="save.busy" @click="decline(p.id)">
              {{ p.incoming ? ui.t("common.reject") : ui.t("inbox.walk") }}
            </button>
          </template>
          <button v-else-if="p.status === 'pending'" class="btn secondary" type="button" :disabled="save.busy" @click="decline(p.id)">
            {{ ui.t("common.withdraw") }}
          </button>
        </div>
      </div>
    </div>
    <AskAssistantModal :note="riskNote" @close="riskNote = null" />
  </article>
</template>
