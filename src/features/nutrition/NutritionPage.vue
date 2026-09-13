<script setup lang="ts">
import { computed } from "vue";
import ConsultantNotes from "../../components/ConsultantNotes.vue";
import DeskHead from "../../components/DeskHead.vue";
import ProposalPanel from "../../components/ProposalPanel.vue";
import { clubDefaults, liveDietMarket, nutritionConsultantNotes, nutritionMeta, type NutritionPlan, type StaffAdvice } from "../../engine";
import { money } from "../../lib/format";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";

const save = useSaveStore();
const ui = useUiStore();
const club = computed(() => (save.userClub ? clubDefaults(save.userClub) : null));
const current = computed(() => nutritionMeta(club.value?.nutritionPlan, save.state ?? undefined));
const menus = computed(() => (save.state ? liveDietMarket(save.state) : []));

async function consult(id: NutritionPlan) {
  const note = save.state
    ? nutritionConsultantNotes(save.state).find((n) => n.suggestedNutritionPlan === id) ??
      nutritionConsultantNotes(save.state)[0]
    : null;
  await ui.commit({
    title: ui.t("confirm.pitchTitle"),
    body: note ? ui.adviceText(note, "detail") : ui.t("confirm.body"),
    success: ui.t("toast.pitched"),
    fn: () => save.proposeDiet(id),
  });
}

async function followDiet(note: StaffAdvice) {
  if (note.action !== "diet" || !note.suggestedNutritionPlan) return;
  await consult(note.suggestedNutritionPlan);
}
</script>

<template>
  <section v-if="club">
    <DeskHead :title="ui.t('diet.title')" :lede="ui.t('diet.lede')">
      <template #stats>
        <div class="kpi">
          <span>{{ ui.t("diet.kitchen") }}</span>
          <strong>{{ current.tag }}</strong>
          <small>{{ current.label }}</small>
        </div>
        <div class="kpi">
          <span>{{ ui.t("diet.cost") }}</span>
          <strong>{{ current.weeklyCost ? money(current.weeklyCost) : ui.t("diet.free") }}</strong>
          <small>{{ ui.t("cash.perWeek") }}</small>
        </div>
        <div class="kpi">
          <span>{{ ui.t("diet.fitness") }}</span>
          <strong>+{{ current.fitness }}</strong>
          <small>{{ ui.t("diet.perDay") }}</small>
        </div>
      </template>
    </DeskHead>
    <ConsultantNotes desk="nutrition" @follow="followDiet" />
    <p v-if="save.error" class="error">{{ save.error }}</p>
    <ProposalPanel kind="nutrition" />
    <h2 class="desk-section">{{ ui.t("diet.menus") }}</h2>
    <div class="player-grid">
      <article
        v-for="p in menus"
        :key="p.id"
        class="player-card"
        :class="{ 'player-card--xi': club.nutritionPlan === p.id }"
      >
        <header class="player-card__top">
          <span class="player-card__pos">{{ p.tag.slice(0, 3).toUpperCase() }}</span>
          <div>
            <strong>{{ p.label }}</strong>
            <p>{{ p.tag }} kitchen</p>
          </div>
          <span v-if="club.nutritionPlan === p.id" class="badge">{{ ui.t("common.live") }}</span>
        </header>
        <div class="player-card__ovr">
          <span>{{ ui.t("sponsor.week") }}</span>
          <strong>{{ p.weeklyCost ? Math.round(p.weeklyCost / 1000) + "k" : "0" }}</strong>
          <em>{{ p.weeklyCost ? money(p.weeklyCost) : ui.t("diet.included") }}</em>
        </div>
        <dl class="player-card__meta">
          <div><dt>{{ ui.t("diet.fitness") }}</dt><dd>+{{ p.fitness }}</dd></div>
          <div><dt>{{ ui.t("diet.injury") }}</dt><dd>×{{ p.injuryMod }}</dd></div>
          <div><dt>{{ ui.t("diet.sharp") }}</dt><dd>{{ p.sharpness ? "+" + p.sharpness : "—" }}</dd></div>
        </dl>
        <button
          class="btn"
          type="button"
          :disabled="save.busy || club.nutritionPlan === p.id"
          @click="consult(p.id)"
        >
          {{ club.nutritionPlan === p.id ? ui.t("common.current") : ui.t("diet.send") }}
        </button>
      </article>
    </div>
  </section>
</template>
