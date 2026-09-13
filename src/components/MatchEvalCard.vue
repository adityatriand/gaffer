<script setup lang="ts">
import { computed } from "vue";
import { possFromStats, statsFromEvents, type MatchReport, type SideStats } from "../engine";
import { useSaveStore } from "../store/saveStore";

const props = defineProps<{
  report: MatchReport;
  commentary?: boolean;
  embedded?: boolean;
}>();

const save = useSaveStore();
const home = computed(() => save.state?.clubs.find((c) => c.id === props.report.homeClubId));
const away = computed(() => save.state?.clubs.find((c) => c.id === props.report.awayClubId));
const sides = computed((): { home: SideStats; away: SideStats } => {
  const live = props.report.homeStats.shots + props.report.awayStats.shots
    + props.report.homeStats.fouls + props.report.awayStats.fouls;
  if (live > 0) return { home: props.report.homeStats, away: props.report.awayStats };
  return statsFromEvents(props.report.events, props.report.homeClubId, props.report.awayClubId);
});
const poss = computed(() => possFromStats(sides.value.home, sides.value.away));
const motm = computed(() =>
  props.report.playerRatings.find((r) => r.playerId === props.report.motmId),
);
</script>

<template>
  <article v-if="home && away" class="eval-card" :class="{ card: !embedded }">
    <h2 v-if="!embedded">Match evaluation · MD{{ report.matchday }}</h2>
    <p class="lede">{{ report.summary }}</p>
    <div class="scoreboard__row">
      <div class="scoreboard__club">
        <span class="swatch" :style="{ background: home.color }" />
        <strong>{{ home.shortName }}</strong>
      </div>
      <div class="scoreboard__score">{{ report.homeGoals }}–{{ report.awayGoals }}</div>
      <div class="scoreboard__club scoreboard__club--right">
        <strong>{{ away.shortName }}</strong>
        <span class="swatch" :style="{ background: away.color }" />
      </div>
    </div>
    <div class="poss-bar">
      <div class="poss-bar__home" :style="{ flexGrow: poss.home, flexBasis: 0 }" />
      <div class="poss-bar__away" :style="{ flexGrow: poss.away, flexBasis: 0 }" />
    </div>
    <p class="poss-label">Possession {{ poss.home }}% – {{ poss.away }}%</p>
    <div class="stat-grid">
      <div><span>Shots</span><strong>{{ sides.home.shots }}–{{ sides.away.shots }}</strong></div>
      <div><span>On target</span><strong>{{ sides.home.shotsOnTarget }}–{{ sides.away.shotsOnTarget }}</strong></div>
      <div><span>Corners</span><strong>{{ sides.home.corners }}–{{ sides.away.corners }}</strong></div>
      <div><span>Fouls</span><strong>{{ sides.home.fouls }}–{{ sides.away.fouls }}</strong></div>
      <div><span>Yellow</span><strong>{{ sides.home.yellows }}–{{ sides.away.yellows }}</strong></div>
      <div><span>Red</span><strong>{{ sides.home.reds }}–{{ sides.away.reds }}</strong></div>
    </div>
    <p v-if="motm" class="motm">Man of the match · {{ motm.name }} · {{ motm.rating.toFixed(1) }}</p>
    <ul class="eval-list">
      <li v-for="(line, i) in report.analysis" :key="i">{{ line }}</li>
    </ul>
    <table v-if="report.playerRatings.length" class="table">
      <thead>
        <tr>
          <th>Player</th>
          <th>Pos</th>
          <th>Rating</th>
          <th>Note</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in report.playerRatings" :key="r.playerId" :class="{ highlight: r.playerId === report.motmId }">
          <td>{{ r.name }}</td>
          <td>{{ r.position }}</td>
          <td>{{ r.rating.toFixed(1) }}</td>
          <td>{{ r.note }}</td>
        </tr>
      </tbody>
    </table>
    <div v-if="commentary && report.events.length" class="match-log" style="margin-top: 1rem">
      <div
        v-for="ev in report.events"
        :key="ev.id"
        :class="{ goal: ev.kind === 'goal', injury: ev.kind === 'injury' || ev.kind === 'red' }"
      >
        {{ ev.text }}
      </div>
    </div>
  </article>
</template>
