<script setup lang="ts">
import { computed, ref } from "vue";
import MatchEvalCard from "../../components/MatchEvalCard.vue";
import Modal from "../../components/Modal.vue";
import type { MatchReport } from "../../engine";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";

const save = useSaveStore();
const ui = useUiStore();
const query = ref("");
const selectedId = ref<string | null>(null);

const reports = computed(() =>
  [...(save.state?.matchReports ?? [])].sort((a, b) => b.matchday - a.matchday),
);

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return reports.value;
  return reports.value.filter((r) => {
    const home = save.state?.clubs.find((c) => c.id === r.homeClubId);
    const away = save.state?.clubs.find((c) => c.id === r.awayClubId);
    return (
      `md${r.matchday}`.includes(q) ||
      (home?.name ?? "").toLowerCase().includes(q) ||
      (away?.name ?? "").toLowerCase().includes(q) ||
      (home?.shortName ?? "").toLowerCase().includes(q) ||
      (away?.shortName ?? "").toLowerCase().includes(q) ||
      r.summary.toLowerCase().includes(q)
    );
  });
});

const selected = computed(
  () => reports.value.find((r) => r.fixtureId === selectedId.value) ?? null,
);

const record = computed(() => {
  const uid = save.state?.userClubId;
  let w = 0;
  let d = 0;
  let l = 0;
  for (const r of reports.value) {
    const us = r.homeClubId === uid ? r.homeGoals : r.awayGoals;
    const them = r.homeClubId === uid ? r.awayGoals : r.homeGoals;
    if (us > them) w += 1;
    else if (us < them) l += 1;
    else d += 1;
  }
  return { w, d, l, n: reports.value.length };
});

function resultOf(r: MatchReport) {
  const uid = save.state?.userClubId;
  const us = r.homeClubId === uid ? r.homeGoals : r.awayGoals;
  const them = r.homeClubId === uid ? r.awayGoals : r.homeGoals;
  const mark = us > them ? "W" : us < them ? "L" : "D";
  return { mark, us, them, venue: r.homeClubId === uid ? "H" : "A" };
}

function club(id: string) {
  return save.state?.clubs.find((c) => c.id === id);
}

function openReport(id: string) {
  selectedId.value = id;
}

function closeModal() {
  selectedId.value = null;
}
</script>

<template>
  <section v-if="save.state" class="history">
    <header class="office__head">
      <div>
        <p class="office__kicker">{{ ui.t("history.archive") }}</p>
        <h1 class="page-title">{{ ui.t("history.title") }}</h1>
      </div>
      <p class="lede" style="margin: 0">
        {{ ui.t("history.record", { n: record.n, w: record.w, d: record.d, l: record.l }) }}
      </p>
    </header>

    <div v-if="!reports.length" class="card">
      {{ ui.t("history.empty") }}
    </div>

    <template v-else>
      <div class="field" style="margin-bottom: 1rem; max-width: 420px">
        <label>{{ ui.t("history.search") }}</label>
        <input v-model="query" type="search" :placeholder="ui.t('history.searchPh')" />
      </div>

      <div class="history-grid">
        <button
          v-for="r in filtered"
          :key="r.fixtureId"
          type="button"
          class="card history-card"
          :class="`history-card--${resultOf(r).mark.toLowerCase()}`"
          @click="openReport(r.fixtureId)"
        >
          <div class="history-card__top">
            <span class="office__kicker">MD{{ r.matchday }} · {{ resultOf(r).venue }}</span>
            <span class="badge" :class="resultOf(r).mark === 'W' ? 'ok' : resultOf(r).mark === 'L' ? 'warn' : ''">
              {{ resultOf(r).mark }}
            </span>
          </div>
          <div class="history-card__score">
            <span class="swatch" :style="{ background: club(r.homeClubId)?.color }" />
            <strong>{{ club(r.homeClubId)?.shortName }}</strong>
            <em>{{ r.homeGoals }}–{{ r.awayGoals }}</em>
            <strong>{{ club(r.awayClubId)?.shortName }}</strong>
            <span class="swatch" :style="{ background: club(r.awayClubId)?.color }" />
          </div>
          <p>{{ r.summary }}</p>
          <p v-if="r.playerRatings[0]" class="history-card__motm">
            MOTM {{ (r.playerRatings.find((x) => x.playerId === r.motmId) ?? r.playerRatings[0]).name }}
            · {{ (r.playerRatings.find((x) => x.playerId === r.motmId) ?? r.playerRatings[0]).rating.toFixed(1) }}
          </p>
          <span class="history-card__go">{{ ui.t("history.openEval") }}</span>
        </button>
      </div>
      <p v-if="!filtered.length" class="lede">{{ ui.t("history.none") }}</p>
    </template>

    <Modal
      :open="Boolean(selected)"
      :title="selected ? ui.t('history.evalTitle', { md: selected.matchday }) : ui.t('history.eval')"
      @close="closeModal"
    >
      <MatchEvalCard v-if="selected" :report="selected" commentary embedded />
    </Modal>
  </section>
</template>
