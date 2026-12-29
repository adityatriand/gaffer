<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import ComboBox from "../../components/ComboBox.vue";
import HeadToHeadCard from "../../components/HeadToHeadCard.vue";
import MatchScene from "../../components/three/MatchScene.vue";
import { useNight } from "../../three/useNight";
import {
  adviceNeedsAction,
  competitionLabel,
  dugoutAdvice,
  FORMATIONS,
  canMakeChanges,
  clockLabel,
  displayOvr,
  fixtureScheduledDay,
  headToHead,
  shirtLabel,
  isHome,
  isLeagueFixture,
  possessionPct,
  userBench,
  userPitch,
  type Formation,
} from "../../engine";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";

const save = useSaveStore();
const ui = useUiStore();
const speedMs = ref(400);
const timer = ref<number | null>(null);
const offId = ref<string | null>(null);
const onId = ref<string | null>(null);
const logEl = ref<HTMLElement | null>(null);

const live = computed(() => save.liveMatch);
const night = useNight();
const KEY_MOMENTS = new Set(["shot", "goal", "save", "miss", "corner"]);
// The newest key moment for the 3D view to act out.
const lastMoment = computed(() => {
  const m = live.value;
  if (!m) return undefined;
  const ev = [...m.events].reverse().find((e) => KEY_MOMENTS.has(e.kind));
  if (!ev) return undefined;
  return { id: ev.id, kind: ev.kind, side: ev.clubId === m.homeClubId ? ("home" as const) : ("away" as const) };
});
const playing = computed(() => live.value?.status === "live");
const stoppage = computed(() => live.value?.status === "dead" || live.value?.status === "ht");

const homeClub = computed(() =>
  save.state?.clubs.find((c) => c.id === (live.value?.homeClubId ?? save.upcoming?.homeClubId)),
);
const awayClub = computed(() =>
  save.state?.clubs.find((c) => c.id === (live.value?.awayClubId ?? save.upcoming?.awayClubId)),
);

const poss = computed(() => (live.value ? possessionPct(live.value) : { home: 50, away: 50 }));
const pitch = computed(() => (save.state && live.value ? userPitch(save.state, live.value) : []));
const bench = computed(() => (save.state && live.value ? userBench(save.state, live.value) : []));
const userFormation = computed(() => {
  if (!live.value) return save.userClub?.formation ?? "4-3-3";
  return live.value.userClubId === live.value.homeClubId
    ? live.value.homeFormation
    : live.value.awayFormation;
});

const headline = computed(() => {
  const st = save.state;
  if (!st) return "";
  if (live.value) {
    const h = homeClub.value?.name ?? ui.t("office.home");
    const a = awayClub.value?.name ?? ui.t("office.away");
    return `${h} vs ${a}`;
  }
  if (save.matchDay && save.upcoming) {
    const venue = isHome(st, save.upcoming) ? ui.t("office.home") : ui.t("office.away");
    return ui.t("match.vsMd", { venue, opp: save.opponentName(), md: save.upcoming.matchday });
  }
  const last = [...st.fixtures]
    .filter((f) => f.played && (f.homeClubId === st.userClubId || f.awayClubId === st.userClubId))
    .sort((a, b) => b.matchday - a.matchday)[0];
  if (last) {
    const home = st.clubs.find((c) => c.id === last.homeClubId);
    const away = st.clubs.find((c) => c.id === last.awayClubId);
    return ui.t("match.last", { line: `${home?.shortName} ${last.homeGoals}–${last.awayGoals} ${away?.shortName}` });
  }
  return ui.t("match.noFixture");
});

const previewFx = computed(() => {
  if (live.value) return null;
  return save.upcoming ?? null;
});

const h2h = computed(() => {
  const st = save.state;
  const fx = previewFx.value;
  if (!st || !fx) return null;
  return headToHead(st, fx.homeClubId, fx.awayClubId);
});

const previewComp = computed(() => {
  const st = save.state;
  const fx = previewFx.value;
  if (!st || !fx) return "";
  if (isLeagueFixture(fx)) return ui.t("h2h.leagueMd", { n: fx.matchday });
  return `${competitionLabel(st, fx.competitionId)} ${fx.cupRound ?? ""}`.trim();
});

const previewVenue = computed(() => {
  const st = save.state;
  const fx = previewFx.value;
  if (!st || !fx) return "";
  return isHome(st, fx) ? ui.t("office.home") : ui.t("office.away");
});

const dugoutTip = computed(() =>
  save.state && live.value ? dugoutAdvice(save.state, live.value) : null,
);

const attention = computed(() => {
  if (!live.value?.needsAttention) return "";
  const p = save.state?.players.find((x) => x.id === live.value?.attentionPlayerId);
  if (live.value.needsAttention === "injury") {
    return `Injury — ${p?.name ?? "a player"} is down. Sub now or play on with ten fit.`;
  }
  return `Red card — ${p?.name ?? "a player"} is off. You cannot replace them. Play on.`;
});

const dugoutHint = computed(() => {
  if (!live.value) return "";
  if (live.value.status === "ft") return "Full time. Save the result to unlock the club.";
  if (live.value.status === "ht") return "Half time — ball is dead. Sub or change shape, then kick off the second half.";
  if (live.value.status === "dead") return "Ball is dead. Confirm a sub or play on.";
  if (live.value.queuedOffId) return "Sub queued — it will go through at the next dead ball.";
  return "Clock is running. Queue a sub; it applies at the next foul, corner, goal, or half-time.";
});

function stopTimer() {
  if (timer.value != null) {
    window.clearInterval(timer.value);
    timer.value = null;
  }
}

function startTimer() {
  stopTimer();
  timer.value = window.setInterval(() => {
    const next = save.tickLive(1);
    if (!next || next.status !== "live") stopTimer();
  }, speedMs.value);
}

async function kickOff() {
  await ui.commit({
    title: ui.t("confirm.kickTitle"),
    body: ui.t("confirm.body"),
    success: ui.t("toast.kick"),
    fn: () => {
      save.beginLiveMatch();
      startTimer();
    },
  });
}

function playOn() {
  save.resumeLive();
  startTimer();
}

async function confirmSub() {
  if (!offId.value || !onId.value) return;
  await ui.commit({
    title: ui.t("confirm.subTitle"),
    body: ui.t("confirm.body"),
    success: ui.t("toast.sub"),
    fn: () => {
      save.subLive(offId.value!, onId.value!);
      offId.value = null;
      onId.value = null;
    },
  });
}

async function followDugout() {
  const tip = dugoutTip.value;
  if (!tip) return;
  if (tip.action === "shape" && tip.suggestedFormation) {
    const ok = await ui.commit({
      title: ui.t("confirm.followTitle"),
      body: ui.adviceText(tip, "detail"),
      success: ui.t("toast.tactics"),
      fn: () => {
        save.shapeLive(tip.suggestedFormation, {
          mentality: tip.suggestedMentality,
          pressing: tip.suggestedPressing,
          width: tip.suggestedWidth,
          tempo: tip.suggestedTempo,
        });
      },
    });
    if (ok) await save.passAdvice(tip);
    return;
  }
  if (!tip.suggestedOffId || !tip.suggestedOnId) return;
  const ok = await ui.commit({
    title: ui.t("confirm.followTitle"),
    body: tip.summary,
    success: ui.t("toast.sub"),
    fn: () => {
      offId.value = tip.suggestedOffId!;
      onId.value = tip.suggestedOnId!;
      save.subLive(tip.suggestedOffId!, tip.suggestedOnId!);
    },
  });
  if (ok) await save.passAdvice(tip);
}

async function passDugout() {
  const tip = dugoutTip.value;
  if (!tip) return;
  await save.passAdvice(tip);
}

const formationOptions = FORMATIONS.map((f) => ({ value: f, label: f }));
const speedOptions = [
  { value: "700", label: "Slow" },
  { value: "400", label: "Normal" },
  { value: "160", label: "Fast" },
];

function onSpeed(value: string) {
  speedMs.value = Number(value);
  if (playing.value) startTimer();
}

function onLiveFormation(value: string) {
  save.formationLive(value as Formation);
}

async function wrapUp() {
  await ui.commit({
    title: ui.t("confirm.dealTitle"),
    body: ui.t("confirm.body"),
    success: ui.t("toast.ok"),
    fn: async () => {
      stopTimer();
      await save.completeLive();
    },
  });
}

async function instant() {
  await ui.commit({
    title: ui.t("confirm.skipTitle"),
    body: ui.t("confirm.body"),
    success: ui.t("toast.skip"),
    fn: async () => {
      stopTimer();
      await save.instantResult();
    },
  });
}

watch(
  () => save.matchLog.length,
  async () => {
    await nextTick();
    if (logEl.value) logEl.value.scrollTop = logEl.value.scrollHeight;
  },
);

watch(
  () => live.value?.status,
  (status) => {
    if (status === "live" && timer.value == null) startTimer();
    if (status && status !== "live") stopTimer();
  },
);

onUnmounted(stopTimer);
</script>

<template>
  <section v-if="save.state && save.userClub" class="match-day">
    <header class="office__head">
      <div>
        <p class="office__kicker">{{ live ? ui.t("match.live") : save.matchDay ? ui.t("match.kickoff") : ui.t("match.debrief") }}</p>
        <h1 class="page-title">{{ ui.t("match.title") }}</h1>
      </div>
      <p v-if="!live && !h2h" class="lede" style="margin: 0">
        {{ headline }}
        <RouterLink v-if="!save.liveMatch" to="/history" class="inline-link">{{ ui.t("match.historyLink") }}</RouterLink>
      </p>
    </header>

    <div v-if="!live && !save.matchDay && !save.matchLog.length && !previewFx" class="card">
      {{ ui.t("match.nextFixture", { day: (save.upcoming?.matchday ?? 1) * 7 }) }}
    </div>

    <HeadToHeadCard
      v-if="!live && h2h && previewFx"
      :h2h="h2h"
      :venue="previewVenue"
      :competition="previewComp"
    />

    <div v-if="!live && save.matchDay" class="match-kick">
      <button class="card match-kick__opt" type="button" :disabled="save.busy" @click="kickOff">
        <p class="office__kicker">{{ ui.t("match.realtime") }}</p>
        <h2>{{ ui.t("match.watch") }}</h2>
        <p>{{ ui.t("match.watchBody") }}</p>
      </button>
      <button class="card match-kick__opt" type="button" :disabled="save.busy" @click="instant">
        <p class="office__kicker">{{ ui.t("match.instant") }}</p>
        <h2>{{ ui.t("match.skip") }}</h2>
        <p>{{ ui.t("match.skipBody") }}</p>
      </button>
    </div>

    <div v-if="!live && !save.matchDay && previewFx && !h2h" class="card">
      {{ ui.t("match.nextFixture", { day: fixtureScheduledDay(previewFx) }) }}
    </div>

    <template v-if="live && homeClub && awayClub">
      <article class="card scoreboard scoreboard--live">
        <div class="scoreboard__row">
          <div class="scoreboard__club">
            <span class="swatch" :style="{ background: homeClub.color }" />
            <div>
              <strong>{{ homeClub.shortName }}</strong>
              <small>{{ homeClub.name }}</small>
            </div>
          </div>
          <div class="scoreboard__score">
            {{ live.homeGoals }}–{{ live.awayGoals }}
            <div class="scoreboard__clock">{{ clockLabel(live) }}</div>
          </div>
          <div class="scoreboard__club scoreboard__club--right">
            <div>
              <strong>{{ awayClub.shortName }}</strong>
              <small>{{ awayClub.name }}</small>
            </div>
            <span class="swatch" :style="{ background: awayClub.color }" />
          </div>
        </div>
        <div class="poss-bar" :title="`Possession ${poss.home}%–${poss.away}%`">
          <div class="poss-bar__home" :style="{ flexGrow: poss.home, flexBasis: 0 }" />
          <div class="poss-bar__away" :style="{ flexGrow: poss.away, flexBasis: 0 }" />
        </div>
        <p class="poss-label">{{ ui.t("match.possession", { home: poss.home, away: poss.away }) }}</p>
        <div class="stat-grid">
          <div><span>{{ ui.t("league.shots") }}</span><strong>{{ live.homeStats.shots }}–{{ live.awayStats.shots }}</strong></div>
          <div><span>{{ ui.t("league.onTarget") }}</span><strong>{{ live.homeStats.shotsOnTarget }}–{{ live.awayStats.shotsOnTarget }}</strong></div>
          <div><span>{{ ui.t("match.corners") }}</span><strong>{{ live.homeStats.corners }}–{{ live.awayStats.corners }}</strong></div>
          <div><span>{{ ui.t("match.fouls") }}</span><strong>{{ live.homeStats.fouls }}–{{ live.awayStats.fouls }}</strong></div>
          <div><span>{{ ui.t("match.yellow") }}</span><strong>{{ live.homeStats.yellows }}–{{ live.awayStats.yellows }}</strong></div>
          <div><span>{{ ui.t("match.red") }}</span><strong>{{ live.homeStats.reds }}–{{ live.awayStats.reds }}</strong></div>
        </div>
      </article>

      <div class="scene-card card match-scene">
        <MatchScene
          :home-color="homeClub.color"
          :away-color="awayClub.color"
          :home-formation="live.homeFormation"
          :away-formation="live.awayFormation"
          :capacity="homeClub.stadiumCapacity"
          :night="night"
          :event="lastMoment"
        />
      </div>
      <p v-if="attention" class="banner-alert">{{ attention }}</p>
      <article v-if="dugoutTip" class="card staff-card" style="margin-bottom: 0.85rem">
        <p class="desk-head__kicker">{{ dugoutTip.staffTitle }} · {{ dugoutTip.staffName }}</p>
        <p class="staff-tip">
          <span class="badge" :class="dugoutTip.action">{{ ui.t(`staff.action.${dugoutTip.action}`) }}</span>
          {{ ui.adviceText(dugoutTip, "summary") }}
        </p>
        <p class="lede" style="margin: 0.35rem 0 0.7rem">{{ ui.adviceText(dugoutTip, "detail") }}</p>
        <div v-if="adviceNeedsAction(dugoutTip)" class="advice-card__actions">
          <button
            v-if="dugoutTip.action === 'sub' && dugoutTip.suggestedOffId && dugoutTip.suggestedOnId"
            class="btn"
            type="button"
            :disabled="live.status === 'ft' || live.userSubsUsed >= live.maxSubs"
            @click="followDugout"
          >
            {{ ui.t("staff.followSub") }}
          </button>
          <button
            v-else-if="dugoutTip.action === 'shape' && dugoutTip.suggestedFormation"
            class="btn"
            type="button"
            :disabled="live.status === 'ft'"
            @click="followDugout"
          >
            {{ ui.t("staff.follow") }}
          </button>
          <button class="btn secondary" type="button" :disabled="save.busy" @click="passDugout">
            {{ ui.t("staff.dismiss") }}
          </button>
        </div>
      </article>
      <p v-if="save.error" class="error">{{ save.error }}</p>

      <p class="match-controls">
        <span class="match-phase">{{ dugoutHint }}</span>
        <button v-if="stoppage && live.status !== 'ft'" class="btn" type="button" @click="playOn">
          {{ live.status === "ht" ? ui.t("match.secondHalf") : ui.t("match.playOn") }}
        </button>
        <button v-if="live.status === 'ft'" class="btn" type="button" :disabled="save.busy" @click="wrapUp">
          {{ ui.t("match.saveResult") }}
        </button>
        <div v-if="live.status !== 'ft'" class="speed">
          <ComboBox
            :model-value="String(speedMs)"
            :options="speedOptions"
            :label="ui.t('match.speed')"
            :searchable="false"
            :disabled="!playing"
            @update:model-value="onSpeed"
          />
        </div>
      </p>

      <div class="match-live-grid">
        <article class="card">
          <h2>{{ ui.t("match.commentary") }}</h2>
          <div ref="logEl" class="match-log match-log--tall">
            <div
              v-for="ev in save.matchLog"
              :key="ev.id"
              :class="{
                goal: ev.kind === 'goal',
                injury: ev.kind === 'injury' || ev.kind === 'red',
                sub: ev.kind === 'sub' || ev.kind === 'formation',
              }"
            >
              {{ ev.text }}
            </div>
          </div>
        </article>

        <article class="card">
          <h2>{{ ui.t("match.dugout", { used: live.userSubsUsed, max: live.maxSubs }) }}</h2>
          <p class="lede">{{ dugoutHint }}</p>
          <ComboBox
            :model-value="userFormation"
            :options="formationOptions"
            :label="ui.t('match.formation')"
            :searchable="false"
            :disabled="live.status === 'ft'"
            @update:model-value="onLiveFormation"
          />
          <h3>{{ ui.t("match.onPitch") }}</h3>
          <ul class="xi-list">
            <li
              v-for="p in pitch"
              :key="p.id"
              :class="{
                selected: offId === p.id || live.queuedOffId === p.id,
                inj: live.injuredIds.includes(p.id),
                card: live.yellowIds.includes(p.id),
              }"
              @click="offId = p.id"
            >
              <span>{{ shirtLabel(p) }} {{ p.position }} {{ p.name }}</span>
              <small>
                {{ displayOvr(p) }} · Fit {{ Math.round(p.fitness) }} · {{ live.minutesPlayed[p.id] ?? 0 }}'
                <template v-if="live.playerStats[p.id]?.goals"> · G {{ live.playerStats[p.id].goals }}</template>
              </small>
            </li>
          </ul>
          <h3>{{ ui.t("match.bench") }}</h3>
          <ul class="xi-list">
            <li
              v-for="p in bench"
              :key="p.id"
              :class="{ selected: onId === p.id || live.queuedOnId === p.id, inj: live.injuredIds.includes(p.id) }"
              @click="onId = p.id"
            >
              <span>{{ shirtLabel(p) }} {{ p.position }} {{ p.name }}</span>
              <small>{{ displayOvr(p) }} · Fit {{ Math.round(p.fitness) }}</small>
            </li>
          </ul>
          <button
            class="btn"
            type="button"
            :disabled="!offId || !onId || live.status === 'ft' || live.userSubsUsed >= live.maxSubs"
            @click="confirmSub"
          >
            {{ canMakeChanges(live) ? ui.t("match.confirmSub") : ui.t("match.queueSub") }}
          </button>
        </article>
      </div>
    </template>

    <article v-if="!live && save.matchLog.length" class="card" style="margin-top: 1rem">
      <h2>{{ ui.t("match.lastCommentary") }}</h2>
      <div class="match-log">
        <div
          v-for="ev in save.matchLog"
          :key="ev.id"
          :class="{ goal: ev.kind === 'goal', injury: ev.kind === 'injury' }"
        >
          {{ ev.text }}
        </div>
      </div>
    </article>
  </section>
</template>
