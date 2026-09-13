<script setup lang="ts">
import { computed, ref } from "vue";
import ComboBox from "../../components/ComboBox.vue";
import { isLeagueFixture, leaguePrizeForPlace, relegationSpotsFor, possFromStats, type RoundResult } from "../../engine";
import { money } from "../../lib/format";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";

const save = useSaveStore();
const ui = useUiStore();
const view = ref("table");
const md = ref("");

const viewOptions = computed(() => [
  { value: "table", label: ui.t("league.table") },
  { value: "results", label: ui.t("league.allResults") },
]);

const dropFrom = computed(() =>
  save.state ? save.table.length - relegationSpotsFor(save.table.length, save.state.leagueId) : 0,
);

const leagueFixtures = computed(() => (save.state?.fixtures ?? []).filter(isLeagueFixture));

const matchdays = computed(() => {
  const set = new Set((save.state?.roundResults ?? []).filter((r) => {
    const fx = save.state?.fixtures.find((f) => f.id === r.fixtureId);
    return fx && isLeagueFixture(fx);
  }).map((r) => r.matchday));
  for (const fx of leagueFixtures.value.filter((f) => f.played)) set.add(fx.matchday);
  return [...set].sort((a, b) => b - a);
});

const mdOptions = computed(() => [
  { value: "", label: ui.t("league.allMd") },
  ...matchdays.value.map((n) => ({ value: String(n), label: ui.t("league.md", { n }) })),
]);

const rounds = computed(() => {
  const rows = (save.state?.roundResults ?? []).filter((r) => {
    const fx = save.state?.fixtures.find((f) => f.id === r.fixtureId);
    return fx && isLeagueFixture(fx);
  });
  const filtered = md.value ? rows.filter((r) => r.matchday === Number(md.value)) : rows;
  return [...filtered].sort((a, b) => b.matchday - a.matchday || a.headline.localeCompare(b.headline));
});

function clubName(id: string) {
  return save.state?.clubs.find((c) => c.id === id)?.name ?? id;
}

function possLabel(row: RoundResult) {
  const p = possFromStats(row.homeStats, row.awayStats);
  return `${p.home}%–${p.away}%`;
}
</script>

<template>
  <section v-if="save.state" class="league-page">
    <h1 class="page-title">{{ save.state.leagueName ?? ui.t("rail.league") }}</h1>
    <p class="lede">
      {{
        ui.t("league.lede", {
          season: save.state.season,
          clubs: save.table.length,
          played: leagueFixtures.filter((f) => f.played).length,
          total: leagueFixtures.length,
          drop: relegationSpotsFor(save.table.length, save.state.leagueId),
        })
      }}
    </p>
    <p class="lede">{{ ui.t("league.prizeNote") }}</p>
    <div class="league-page__tools">
      <ComboBox v-model="view" :label="ui.t('league.view')" :options="viewOptions" :searchable="false" />
      <ComboBox v-if="view === 'results'" v-model="md" :label="ui.t('league.matchday')" :options="mdOptions" :searchable="false" />
    </div>

    <div v-if="view === 'table'" class="card league-page__table">
      <table class="table">
        <thead>
          <tr>
            <th>#</th>
            <th>{{ ui.t("league.club") }}</th>
            <th>P</th>
            <th>W</th>
            <th>D</th>
            <th>L</th>
            <th>GF</th>
            <th>GA</th>
            <th>GD</th>
            <th>Pts</th>
            <th>{{ ui.t("league.prize") }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(row, i) in save.table"
            :key="row.clubId"
            :class="{
              highlight: row.clubId === save.state?.userClubId,
              'table-drop': i >= dropFrom,
            }"
          >
            <td>{{ i + 1 }}</td>
            <td>{{ row.name }}</td>
            <td>{{ row.played }}</td>
            <td>{{ row.won }}</td>
            <td>{{ row.drawn }}</td>
            <td>{{ row.lost }}</td>
            <td>{{ row.gf }}</td>
            <td>{{ row.ga }}</td>
            <td>{{ row.gd }}</td>
            <td><strong>{{ row.pts }}</strong></td>
            <td>{{ money(leaguePrizeForPlace(i + 1, save.table.length, save.state.leagueId)) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-else-if="view === 'results'" class="league-page__results">
      <p v-if="!rounds.length" class="lede">{{ ui.t("league.noResults") }}</p>
      <article v-for="row in rounds" :key="row.fixtureId" class="card">
        <h2>
          MD{{ row.matchday }} · {{ row.headline }}
          <span
            v-if="row.homeClubId === save.state.userClubId || row.awayClubId === save.state.userClubId"
            class="badge"
          >{{ ui.t("league.you") }}</span>
        </h2>
        <p class="lede">{{ clubName(row.homeClubId) }} vs {{ clubName(row.awayClubId) }}</p>
        <div class="stat-grid">
          <div><span>{{ ui.t("league.shots") }}</span><strong>{{ row.homeStats.shots }}–{{ row.awayStats.shots }}</strong></div>
          <div><span>{{ ui.t("league.onTarget") }}</span><strong>{{ row.homeStats.shotsOnTarget }}–{{ row.awayStats.shotsOnTarget }}</strong></div>
          <div>
            <span>{{ ui.t("league.poss") }}</span>
            <strong>{{ possLabel(row) }}</strong>
          </div>
          <div><span>{{ ui.t("league.cards") }}</span><strong>{{ row.homeStats.yellows + row.homeStats.reds }}–{{ row.awayStats.yellows + row.awayStats.reds }}</strong></div>
        </div>
        <ul v-if="row.keyEvents.length" class="eval-list">
          <li v-for="(line, i) in row.keyEvents" :key="i">{{ line }}</li>
        </ul>
      </article>
    </div>
  </section>
</template>
