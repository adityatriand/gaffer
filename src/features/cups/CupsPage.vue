<script setup lang="ts">
import { computed, ref } from "vue";
import ComboBox from "../../components/ComboBox.vue";
import {
  cupCompetitionView,
  cupFixturesForCompetition,
  userStillInCup,
} from "../../engine";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";
import CupBracket from "./CupBracket.vue";
import CupGroupCard from "./CupGroupCard.vue";

const save = useSaveStore();
const ui = useUiStore();
const selectedComp = ref("");

const cups = computed(() => save.state?.competitions?.filter((c) => c.kind !== "league") ?? []);

const compOptions = computed(() =>
  cups.value.map((c) => ({ value: c.id, label: c.name })),
);

const activeCompId = computed(() => selectedComp.value || cups.value[0]?.id || "");

const activeComp = computed(() => cups.value.find((c) => c.id === activeCompId.value));

const view = computed(() =>
  save.state && activeCompId.value ? cupCompetitionView(save.state, activeCompId.value) : null,
);

const qualifyCount = computed(() => {
  if (!view.value?.groups.length) return 2;
  if (view.value.groups.length >= 4) return 2;
  if (view.value.groups.length === 1) return 2;
  return 2;
});

const userIn = computed(() =>
  save.state && activeCompId.value ? userStillInCup(save.state, activeCompId.value) : false,
);

const nextUserCup = computed(() => {
  if (!save.state || !activeCompId.value) return undefined;
  return cupFixturesForCompetition(save.state, activeCompId.value).find(
    (f) =>
      !f.played &&
      f.homeClubId !== f.awayClubId &&
      (f.homeClubId === save.state!.userClubId || f.awayClubId === save.state!.userClubId),
  );
});

function clubName(id: string) {
  return save.state?.clubs.find((c) => c.id === id)?.shortName ?? id;
}

function tieLabel(fx: {
  homeClubId: string;
  awayClubId: string;
  homeGoals: number | null;
  awayGoals: number | null;
  played: boolean;
}) {
  if (fx.homeClubId === fx.awayClubId) return `${clubName(fx.homeClubId)} (${ui.t("cups.bye")})`;
  if (!fx.played) return `${clubName(fx.homeClubId)} vs ${clubName(fx.awayClubId)}`;
  return `${clubName(fx.homeClubId)} ${fx.homeGoals}–${fx.awayGoals} ${clubName(fx.awayClubId)}`;
}

function roundLabel(round: string) {
  const key = `cups.round.${round}` as const;
  const translated = ui.t(key);
  return translated !== key ? translated : round;
}

function dayLabel(n: number) {
  return ui.t("cups.day", { n });
}
</script>

<template>
  <section v-if="save.state" class="league-page cups-page">
    <h1 class="page-title">{{ ui.t("cups.title") }}</h1>
    <p class="lede">{{ ui.t("cups.lede") }}</p>

    <div v-if="!cups.length" class="card">
      <p class="lede">{{ ui.t("cups.none") }}</p>
    </div>

    <template v-else>
      <div class="league-page__tools">
        <ComboBox
          :model-value="activeCompId"
          :label="ui.t('cups.competition')"
          :options="compOptions"
          :searchable="false"
          @update:model-value="selectedComp = $event"
        />
      </div>

      <div v-if="activeComp" class="card cups-status">
        <div class="kpi">
          <span>{{ ui.t("cups.status") }}</span>
          <strong>{{ userIn ? ui.t("cups.stillIn") : ui.t("cups.out") }}</strong>
        </div>
        <div v-if="nextUserCup" class="kpi">
          <span>{{ ui.t("cups.nextTie") }}</span>
          <strong>{{ roundLabel(nextUserCup.cupRound ?? "") }}</strong>
          <small>{{ dayLabel(nextUserCup.scheduledDay ?? nextUserCup.matchday) }} · {{ tieLabel(nextUserCup) }}</small>
        </div>
        <div v-if="view?.groupStageStarted" class="kpi">
          <span>{{ ui.t("cups.groupStage") }}</span>
          <strong>{{ view.groupStageComplete ? ui.t("cups.complete") : ui.t("cups.inProgress") }}</strong>
        </div>
      </div>

      <div v-if="view?.groupStageStarted" class="cups-section">
        <h2 class="cups-section__title">{{ ui.t("cups.groups") }}</h2>
        <p v-if="!view.groupStageComplete" class="cups-section__lede">{{ ui.t("cups.groupsLede") }}</p>
        <div class="cup-groups-grid">
          <CupGroupCard
            v-for="group in view.groups"
            :key="group.groupId"
            :group-id="group.groupId"
            :rows="group.rows"
            :user-club-id="save.state.userClubId"
            :qualify-count="qualifyCount"
            :group-label="ui.t('cups.groupLetter', { letter: group.groupId })"
            :you-label="ui.t('league.you')"
            :club-label="ui.t('league.club')"
          />
        </div>
      </div>

      <div v-if="view?.knockoutRounds.length" class="cups-section">
        <h2 class="cups-section__title">{{ ui.t("cups.knockout") }}</h2>
        <p class="cups-section__lede">{{ ui.t("cups.knockoutLede") }}</p>
        <div class="card cups-bracket-wrap">
          <CupBracket
            :rounds="view.knockoutRounds"
            :user-club-id="save.state.userClubId"
            :club-name="clubName"
            :round-label="roundLabel"
            :day-label="dayLabel"
            :you-label="ui.t('league.you')"
            :bye-label="ui.t('cups.bye')"
            :tbd-label="ui.t('cups.tbd')"
          />
        </div>
      </div>

      <div
        v-if="view && !view.groupStageStarted && !view.knockoutRounds.length"
        class="card"
      >
        <p class="lede">{{ ui.t("cups.noneFixtures") }}</p>
      </div>
    </template>
  </section>
</template>

<style scoped>
.cups-status {
  display: flex;
  flex-wrap: wrap;
  gap: 1.5rem;
  margin-bottom: 1rem;
}

.cups-section {
  margin-top: 1rem;
}

.cups-section__title {
  margin: 0 0 0.35rem;
  font-size: 0.95rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  opacity: 0.85;
}

.cups-section__lede {
  margin: 0 0 0.75rem;
  font-size: 0.88rem;
  opacity: 0.72;
}

.cup-groups-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 0.85rem;
}

.cups-bracket-wrap {
  overflow-x: auto;
  padding: 1rem 0.75rem;
}
</style>
