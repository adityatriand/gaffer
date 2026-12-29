<script setup lang="ts">
import { computed, ref } from "vue";
import ComboBox from "../../components/ComboBox.vue";
import ConsultantNotes from "../../components/ConsultantNotes.vue";
import DeskHead from "../../components/DeskHead.vue";
import ProposalPanel from "../../components/ProposalPanel.vue";
import StadiumScene from "../../components/three/StadiumScene.vue";
import { useNight } from "../../three/useNight";
import {
  canDoGroundWorks,
  canExpandStadium,
  clubDefaults,
  MAX_TRAINING_LEVEL,
  stadiumCapacityCap,
  stadiumConsultantNotes,
  stadiumUpgradeCost,
  type StaffAdvice,
} from "../../engine";
import { money } from "../../lib/format";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";

const save = useSaveStore();
const ui = useUiStore();
const club = computed(() => (save.userClub ? clubDefaults(save.userClub) : null));
const expandCost = computed(() => (club.value ? stadiumUpgradeCost(club.value) : 0));
const trainCost = computed(() => (club.value ? 150000 * (club.value.trainingGroundLevel ?? 1) : 0));
const trainMax = computed(() => (club.value?.trainingGroundLevel ?? 1) >= MAX_TRAINING_LEVEL);
const worksOpen = computed(() => (save.state ? canDoGroundWorks(save.state) : false));
const expandOk = computed(() =>
  save.state && club.value ? canExpandStadium(save.state, club.value) : false,
);
const capacityCap = computed(() => (club.value ? stadiumCapacityCap(club.value) : 0));
const notes = computed(() => (save.state ? stadiumConsultantNotes(save.state) : []));
const night = useNight();
// Toggle to see the ground after the next expansion (+2,000 seats) before pitching it to the board.
const preview = ref(false);
const shownCapacity = computed(() => (club.value ? club.value.stadiumCapacity + (preview.value ? 2000 : 0) : 0));

function tip(action: StaffAdvice["action"]) {
  return notes.value.find((n) => n.action === action);
}

const priceOptions = computed(() => {
  if (!club.value) return [];
  const lo = Math.max(10, club.value.ticketPrice - 15);
  const hi = Math.min(200, club.value.ticketPrice + 15);
  const set = new Set<number>();
  for (let n = lo; n <= hi; n += 5) set.add(n);
  set.add(club.value.ticketPrice);
  const rec = tip("ticket")?.suggestedTicketPrice;
  if (rec != null && rec >= lo && rec <= hi) set.add(rec);
  return [...set]
    .sort((a, b) => a - b)
    .map((n) => ({ value: String(n), label: money(n) }));
});

async function onPrice(value: string) {
  const next = Number(value);
  if (next === club.value?.ticketPrice) return;
  const note = tip("ticket");
  await ui.commit({
    title: ui.t("confirm.ticketsTitle"),
    body: note ? ui.adviceText(note, "detail") : ui.t("confirm.body"),
    success: ui.t("toast.tickets"),
    fn: () => save.changeTicketPrice(next),
  });
}

async function expand() {
  const note = tip("expand") ?? tip("hold");
  await ui.commit({
    title: ui.t("confirm.pitchTitle"),
    body: note ? ui.adviceText(note, "detail") : ui.t("confirm.body"),
    success: ui.t("toast.pitched"),
    fn: () => save.proposeGround(),
  });
}

async function train() {
  const note = tip("train") ?? tip("hold");
  await ui.commit({
    title: ui.t("confirm.pitchTitle"),
    body: note ? ui.adviceText(note, "detail") : ui.t("confirm.body"),
    success: ui.t("toast.pitched"),
    fn: () => save.proposeTrain(),
  });
}

async function followGround(note: StaffAdvice) {
  if (note.action === "ticket" && note.suggestedTicketPrice != null) {
    await ui.commit({
      title: ui.t("confirm.followTitle"),
      body: ui.adviceText(note, "detail"),
      success: ui.t("toast.tickets"),
      fn: () => save.changeTicketPrice(note.suggestedTicketPrice!),
    });
    return;
  }
  if (note.action === "expand") {
    await expand();
    return;
  }
  if (note.action === "train") {
    await train();
  }
}
</script>

<template>
  <section v-if="club">
    <DeskHead :title="ui.t('ground.title')" :lede="ui.t('ground.lede')">
      <template #stats>
        <div class="kpi">
          <span>{{ ui.t("ground.capacity") }}</span>
          <strong>{{ club.stadiumCapacity.toLocaleString() }}</strong>
          <small>/ {{ capacityCap.toLocaleString() }}</small>
        </div>
        <div class="kpi">
          <span>{{ ui.t("ground.ticket") }}</span>
          <strong>{{ money(club.ticketPrice) }}</strong>
          <small>{{ ui.t("ground.matchday") }}</small>
        </div>
        <div class="kpi">
          <span>{{ ui.t("ground.training") }}</span>
          <strong>Lv {{ club.trainingGroundLevel }}</strong>
          <small>/ {{ MAX_TRAINING_LEVEL }}</small>
        </div>
      </template>
    </DeskHead>
    <div class="scene-card card">
      <StadiumScene :color="save.userClub?.color ?? '#1f9d55'" :capacity="shownCapacity" :night="night" />
      <div class="scene-card__bar">
        <span>{{ preview ? ui.t("ground.previewing", { seats: shownCapacity.toLocaleString() }) : ui.t("ground.today", { seats: shownCapacity.toLocaleString() }) }}</span>
        <button class="btn secondary" type="button" :disabled="!preview && club.stadiumCapacity + 2000 > capacityCap" @click="preview = !preview">
          {{ preview ? ui.t("ground.showToday") : ui.t("ground.showAfter") }}
        </button>
      </div>
    </div>
    <p v-if="!worksOpen" class="lede">{{ ui.t("ground.windowClosed") }}</p>
    <ConsultantNotes desk="stadium" @follow="followGround" />
    <p v-if="save.error" class="error">{{ save.error }}</p>
    <ProposalPanel kind="stadium" />
    <ProposalPanel kind="training" />
    <h2 class="desk-section">{{ ui.t("ground.works") }}</h2>
    <div class="player-grid">
      <article class="player-card">
        <header class="player-card__top">
          <span class="player-card__pos">TIX</span>
          <div>
            <strong>{{ ui.t("ground.ticketName") }}</strong>
            <p>{{ ui.t("ground.ticketNote") }}</p>
          </div>
        </header>
        <div class="player-card__ovr">
          <span>{{ ui.t("ground.price") }}</span>
          <strong>{{ club.ticketPrice }}</strong>
          <em>{{ money(club.ticketPrice) }}</em>
        </div>
        <dl class="player-card__meta">
          <div><dt>{{ ui.t("ground.capacity") }}</dt><dd>{{ club.stadiumCapacity.toLocaleString() }}</dd></div>
          <div><dt>{{ ui.t("ground.rep") }}</dt><dd>{{ club.reputation }}</dd></div>
          <div><dt>{{ ui.t("promo.fill") }}</dt><dd>gate</dd></div>
        </dl>
        <ComboBox
          :model-value="String(club.ticketPrice)"
          :options="priceOptions"
          :label="ui.t('ground.setPrice')"
          :searchable="false"
          :disabled="!worksOpen || save.busy"
          @update:model-value="onPrice"
        />
      </article>
      <article class="player-card">
        <header class="player-card__top">
          <span class="player-card__pos">STD</span>
          <div>
            <strong>{{ ui.t("ground.expandName") }}</strong>
            <p>{{ ui.t("ground.expandNote") }}</p>
          </div>
        </header>
        <div class="player-card__ovr">
          <span>{{ ui.t("ground.ask") }}</span>
          <strong>{{ Math.round(expandCost / 1000) }}k</strong>
          <em>{{ money(expandCost) }}</em>
        </div>
        <dl class="player-card__meta">
          <div><dt>{{ ui.t("ground.now") }}</dt><dd>{{ club.stadiumCapacity.toLocaleString() }}</dd></div>
          <div><dt>{{ ui.t("ground.after") }}</dt><dd>{{ (club.stadiumCapacity + 2000).toLocaleString() }}</dd></div>
          <div><dt>{{ ui.t("ground.ceiling") }}</dt><dd>{{ capacityCap.toLocaleString() }}</dd></div>
        </dl>
        <button class="btn" type="button" :disabled="save.busy || !expandOk" @click="expand">
          {{ expandOk ? ui.t("ground.proposeExpand") : ui.t("ground.expandBlocked") }}
        </button>
      </article>
      <article class="player-card" :class="{ 'player-card--xi': trainMax }">
        <header class="player-card__top">
          <span class="player-card__pos">TG</span>
          <div>
            <strong>{{ ui.t("ground.tgName") }}</strong>
            <p>{{ ui.t("ground.tgNote") }}</p>
          </div>
        </header>
        <div class="player-card__ovr">
          <span>{{ ui.t("ground.level") }}</span>
          <strong>{{ club.trainingGroundLevel }}</strong>
          <em>/ {{ MAX_TRAINING_LEVEL }}</em>
        </div>
        <dl class="player-card__meta">
          <div><dt>{{ ui.t("ground.cost") }}</dt><dd>{{ trainMax ? "—" : money(trainCost) }}</dd></div>
          <div><dt>{{ ui.t("ground.next") }}</dt><dd>{{ trainMax ? ui.t("common.maxed") : `Lv ${(club.trainingGroundLevel ?? 1) + 1}` }}</dd></div>
          <div><dt>{{ ui.t("ground.fit") }}</dt><dd>+{{ Math.floor((club.trainingGroundLevel ?? 1) / 2) }}</dd></div>
        </dl>
        <button class="btn" type="button" :disabled="save.busy || trainMax || !worksOpen" @click="train">
          {{ trainMax ? ui.t("common.maxed") : ui.t("ground.proposeUpgrade") }}
        </button>
      </article>
    </div>
  </section>
</template>
