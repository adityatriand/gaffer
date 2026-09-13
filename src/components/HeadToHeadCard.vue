<script setup lang="ts">
import { computed } from "vue";
import { competitionLabel, type HeadToHead } from "../engine";
import { useSaveStore } from "../store/saveStore";
import { useUiStore } from "../store/uiStore";

const props = defineProps<{
  h2h: HeadToHead;
  venue: string;
  competition: string;
}>();

const save = useSaveStore();
const ui = useUiStore();

const meetingRows = computed(() =>
  props.h2h.meetings.map((m) => {
    const home = save.state?.clubs.find((c) => c.id === m.homeClubId);
    const away = save.state?.clubs.find((c) => c.id === m.awayClubId);
    const comp = competitionLabel(save.state ?? { competitions: [] }, m.competitionId);
    const label = m.cupRound ? `${comp} ${m.cupRound}` : comp;
    return {
      ...m,
      line: `${home?.shortName ?? "H"} ${m.homeGoals}–${m.awayGoals} ${away?.shortName ?? "A"}`,
      label,
    };
  }),
);

function formClass(letter: string) {
  if (letter === "W") return "h2h-form--w";
  if (letter === "L") return "h2h-form--l";
  return "h2h-form--d";
}

function posLabel(pos: number | null) {
  if (pos == null) return ui.t("h2h.guest");
  return ui.t("h2h.pos", { n: pos });
}
</script>

<template>
  <article class="card h2h">
    <header class="h2h__head">
      <div>
        <p class="office__kicker">{{ ui.t("h2h.kicker") }}</p>
        <h2>{{ competition }} · {{ venue }}</h2>
      </div>
      <p class="h2h__record">
        {{ ui.t("h2h.record", { w: h2h.homeWins, d: h2h.draws, l: h2h.awayWins }) }}
        <small>{{ ui.t("h2h.goals", { home: h2h.homeGf, away: h2h.awayGf }) }}</small>
      </p>
    </header>

    <div class="h2h__sides">
      <div class="h2h-side">
        <div class="scoreboard__club">
          <span class="swatch" :style="{ background: h2h.home.color }" />
          <div>
            <strong>{{ h2h.home.shortName }}</strong>
            <small>{{ h2h.home.name }}</small>
          </div>
        </div>
        <p class="h2h-side__pos">{{ posLabel(h2h.home.tablePos) }}<template v-if="h2h.home.pts != null"> · {{ h2h.home.pts }} pts</template></p>
        <div class="h2h-form">
          <span v-for="(letter, i) in h2h.home.form" :key="`h-${i}`" :class="formClass(letter)">{{ letter }}</span>
          <span v-if="!h2h.home.form.length" class="h2h-form__empty">{{ ui.t("h2h.noForm") }}</span>
        </div>
      </div>
      <p class="h2h__vs">{{ ui.t("h2h.vs") }}</p>
      <div class="h2h-side h2h-side--away">
        <div class="scoreboard__club scoreboard__club--right">
          <div>
            <strong>{{ h2h.away.shortName }}</strong>
            <small>{{ h2h.away.name }}</small>
          </div>
          <span class="swatch" :style="{ background: h2h.away.color }" />
        </div>
        <p class="h2h-side__pos">{{ posLabel(h2h.away.tablePos) }}<template v-if="h2h.away.pts != null"> · {{ h2h.away.pts }} pts</template></p>
        <div class="h2h-form h2h-form--right">
          <span v-for="(letter, i) in h2h.away.form" :key="`a-${i}`" :class="formClass(letter)">{{ letter }}</span>
          <span v-if="!h2h.away.form.length" class="h2h-form__empty">{{ ui.t("h2h.noForm") }}</span>
        </div>
      </div>
    </div>

    <div class="h2h-compare">
      <div>
        <span>{{ ui.t("h2h.xi") }}</span>
        <strong>{{ h2h.home.xiOvr }}</strong>
        <em>{{ h2h.away.xiOvr }}</em>
      </div>
      <div>
        <span>{{ ui.t("h2h.fit") }}</span>
        <strong>{{ h2h.home.fitness }}</strong>
        <em>{{ h2h.away.fitness }}</em>
      </div>
      <div>
        <span>{{ ui.t("h2h.injured") }}</span>
        <strong>{{ h2h.home.injured }}</strong>
        <em>{{ h2h.away.injured }}</em>
      </div>
      <div>
        <span>{{ ui.t("h2h.star") }}</span>
        <strong>{{ h2h.home.starName }} · {{ h2h.home.starOvr }}</strong>
        <em>{{ h2h.away.starName }} · {{ h2h.away.starOvr }}</em>
      </div>
    </div>

    <div class="h2h-meetings">
      <h3>{{ ui.t("h2h.meetings") }}</h3>
      <p v-if="!meetingRows.length" class="lede" style="margin: 0">{{ ui.t("h2h.noMeetings") }}</p>
      <ul v-else class="eval-list">
        <li v-for="row in meetingRows" :key="row.fixtureId">
          {{ row.line }}
          <small> · {{ row.label }} · {{ ui.t("cups.day", { n: row.scheduledDay }) }}</small>
        </li>
      </ul>
    </div>
  </article>
</template>
