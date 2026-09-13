<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, useRouter } from "vue-router";
import {
  activeSponsors,
  clubDefaults,
  competitionLabel,
  displayOvr,
  fixtureScheduledDay,
  isHome,
  isLeagueFixture,
  nutritionMeta,
  shirtLabel,
  userWageBill,
} from "../../engine";
import { money } from "../../lib/format";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";

const router = useRouter();
const save = useSaveStore();
const ui = useUiStore();

const club = computed(() => (save.userClub ? clubDefaults(save.userClub) : null));

const daysToMatch = computed(() => {
  const fx = save.upcoming;
  if (!fx) return null;
  return Math.max(0, fixtureScheduledDay(fx) - (save.state?.day ?? 0));
});

const nextCompLabel = computed(() => {
  const fx = save.upcoming;
  const st = save.state;
  if (!fx || !st) return "";
  if (isLeagueFixture(fx)) return `MD${fx.matchday}`;
  return `${competitionLabel(st, fx.competitionId)} ${fx.cupRound ?? ""}`.trim();
});

const nextVenue = computed(() => {
  if (!save.state || !save.upcoming) return "";
  return isHome(save.state, save.upcoming) ? ui.t("office.home") : ui.t("office.away");
});

const oppClub = computed(() => {
  const fx = save.upcoming;
  const st = save.state;
  if (!fx || !st) return null;
  const id = fx.homeClubId === st.userClubId ? fx.awayClubId : fx.homeClubId;
  return st.clubs.find((c) => c.id === id) ?? null;
});

const lastReport = computed(() => save.state?.lastMatchReport ?? null);

const lastLine = computed(() => {
  const r = lastReport.value;
  const st = save.state;
  if (!r || !st) return null;
  const home = st.clubs.find((c) => c.id === r.homeClubId)?.shortName ?? "H";
  const away = st.clubs.find((c) => c.id === r.awayClubId)?.shortName ?? "A";
  const us = r.homeClubId === st.userClubId ? r.homeGoals : r.awayGoals;
  const them = r.homeClubId === st.userClubId ? r.awayGoals : r.homeGoals;
  const mark = us > them ? "W" : us < them ? "L" : "D";
  return { mark, score: `${home} ${r.homeGoals}–${r.awayGoals} ${away}`, summary: r.summary };
});

const tablePos = computed(() => {
  const i = save.table.findIndex((r) => r.clubId === save.state?.userClubId);
  if (i < 0) return null;
  return { rank: i + 1, row: save.table[i], neighbours: save.table.slice(Math.max(0, i - 1), i + 2) };
});

const squadPulse = computed(() => {
  const players = save.userPlayers;
  if (!players.length) return { fit: 0, injured: 0, morale: 0, form: 0 };
  const fit = Math.round(players.reduce((s, p) => s + p.fitness, 0) / players.length);
  const morale = Math.round(players.reduce((s, p) => s + p.morale, 0) / players.length);
  const form = Math.round((players.reduce((s, p) => s + p.form, 0) / players.length) * 10) / 10;
  return { fit, injured: players.filter((p) => p.injuredDays > 0).length, morale, form };
});

const xi = computed(() =>
  save.userPlayers
    .filter((p) => p.isStarter)
    .slice()
    .sort((a, b) => a.squadOrder - b.squadOrder)
    .slice(0, 11),
);

const wages = computed(() => (save.state ? userWageBill(save.state) : 0));
const sponsors = computed(() => (save.state ? activeSponsors(save.state).length : 0));
const kitchen = computed(() => nutritionMeta(club.value?.nutritionPlan, save.state ?? undefined).label);

const feed = computed(() =>
  (save.state?.news ?? []).slice(0, 14).map((item) => {
    const title = item.title;
    const score = title.match(/^([A-Z]{2,4})\s+(\d+)[–-](\d+)\s+([A-Z]{2,4})$/);
    const kind = score
      ? "result"
      : /withdrawn|rejected/i.test(title)
        ? "alert"
        : /approved|signed|signs/i.test(title)
          ? "ok"
          : /proposal|consult|board|agency/i.test(title)
            ? "deal"
            : /around the league|injury|sold/i.test(title)
              ? "world"
              : "note";
    const route =
      kind === "result"
        ? "/history"
        : kind === "deal" || kind === "alert"
          ? /sponsor/i.test(title)
            ? "/sponsorship"
            : /kitchen|diet|medical/i.test(title)
              ? "/nutrition"
              : /stadium|stand|training/i.test(title)
                ? "/stadium"
                : "/office"
          : kind === "world"
            ? "/league"
            : undefined;
    return { ...item, kind, route, score };
  }),
);

function barClass(n: number) {
  if (n >= 75) return "ok";
  if (n >= 55) return "";
  return "warn";
}
</script>

<template>
  <section v-if="save.state && club" class="office">
    <header class="office__head">
      <div>
        <p class="office__kicker">{{ ui.t("office.seasonDay", { season: save.state.season, day: save.state.day }) }}</p>
        <h1 class="page-title">{{ club.name }}</h1>
      </div>
    </header>
    <p v-if="save.error" class="error">{{ save.error }}</p>

    <div class="office__kpis">
      <RouterLink class="kpi" to="/league">
        <span>{{ ui.t("office.league") }}</span>
        <strong v-if="tablePos">{{ tablePos.rank }}<small>/{{ save.table.length }}</small></strong>
        <strong v-else>—</strong>
        <em v-if="tablePos">{{ ui.t("ptsPlayed", { pts: tablePos.row.pts, played: tablePos.row.played }) }}</em>
      </RouterLink>
      <RouterLink class="kpi" to="/finances">
        <span>{{ ui.t("office.balance") }}</span>
        <strong>{{ money(club.balance) }}</strong>
        <em>{{ ui.t("office.wages", { amount: money(wages) }) }}</em>
      </RouterLink>
      <RouterLink class="kpi" to="/squad">
        <span>{{ ui.t("office.fitness") }}</span>
        <strong>{{ squadPulse.fit }}</strong>
        <em>{{ ui.t("office.injuredMorale", { n: squadPulse.injured, morale: squadPulse.morale }) }}</em>
      </RouterLink>
      <RouterLink class="kpi" to="/sponsorship">
        <span>{{ ui.t("office.reputation") }}</span>
        <strong>{{ club.reputation }}</strong>
        <em>{{ ui.t("office.sponsorsKitchen", { n: sponsors, kitchen }) }}</em>
      </RouterLink>
    </div>

    <div class="grid grid-2 office__hub">
      <RouterLink class="card hub-card" to="/stadium">
        <h2>{{ ui.t("ground.title") }}</h2>
        <div class="stat-row"><span>{{ ui.t("club.capacity") }}</span><strong>{{ club.stadiumCapacity.toLocaleString() }}</strong></div>
        <div class="stat-row"><span>{{ ui.t("club.ticket") }}</span><strong>{{ money(club.ticketPrice) }}</strong></div>
        <div class="stat-row"><span>{{ ui.t("club.training") }}</span><strong>Lv {{ club.trainingGroundLevel }}</strong></div>
        <p class="hub-card__go">{{ ui.t("club.goGround") }}</p>
      </RouterLink>
      <RouterLink class="card hub-card" to="/finances">
        <h2>{{ ui.t("cash.title") }}</h2>
        <div class="stat-row"><span>{{ ui.t("club.balance") }}</span><strong>{{ money(club.balance) }}</strong></div>
        <div class="stat-row"><span>{{ ui.t("club.wages") }}</span><strong>{{ money(wages) }}</strong></div>
        <p class="hub-card__go">{{ ui.t("club.goCash") }}</p>
      </RouterLink>
      <RouterLink class="card hub-card" to="/sponsorship">
        <h2>{{ ui.t("sponsor.title") }}</h2>
        <div class="stat-row"><span>{{ ui.t("club.deals") }}</span><strong>{{ sponsors }}</strong></div>
        <p class="hub-card__go">{{ ui.t("club.goSponsor") }}</p>
      </RouterLink>
      <RouterLink class="card hub-card" to="/marketing">
        <h2>{{ ui.t("promo.title") }}</h2>
        <div class="stat-row">
          <span>{{ ui.t("club.campaign") }}</span>
          <strong v-if="club.marketingBoostDays">+{{ club.marketingBoostPct }}% · {{ club.marketingBoostDays }}d</strong>
          <strong v-else>{{ ui.t("common.idle") }}</strong>
        </div>
        <p class="hub-card__go">{{ ui.t("club.goPromo") }}</p>
      </RouterLink>
      <RouterLink class="card hub-card" to="/nutrition">
        <h2>{{ ui.t("diet.title") }}</h2>
        <div class="stat-row"><span>{{ ui.t("club.plan") }}</span><strong>{{ kitchen }}</strong></div>
        <p class="hub-card__go">{{ ui.t("club.goDiet") }}</p>
      </RouterLink>
      <RouterLink class="card hub-card" to="/staff">
        <h2>{{ ui.t("staffPage.title") }}</h2>
        <div class="stat-row"><span>{{ ui.t("club.wages") }}</span><strong>{{ money(wages) }}</strong></div>
        <p class="lede" style="margin: 0">{{ ui.t("staffPage.hubLede") }}</p>
        <p class="hub-card__go">{{ ui.t("club.goStaff") }}</p>
      </RouterLink>
      <RouterLink class="card hub-card" to="/transfers">
        <h2>{{ ui.t("xfer.title") }}</h2>
        <p class="lede" style="margin: 0">{{ ui.t("club.xferLede") }}</p>
        <p class="hub-card__go">{{ ui.t("club.goXfer") }}</p>
      </RouterLink>
    </div>

    <div class="office__grid">
      <article class="card fixture-hero" :class="{ 'fixture-hero--live': save.matchDay }">
        <p class="office__kicker">{{ save.matchDay ? ui.t("office.today") : ui.t("office.nextFixture") }}</p>
        <template v-if="save.upcoming && oppClub">
          <h2>{{ nextCompLabel }} · {{ nextVenue }}</h2>
          <p class="fixture-hero__vs">
            <span class="swatch" :style="{ background: club.color }" />
            {{ club.shortName }}
            <span>vs</span>
            <span class="swatch" :style="{ background: oppClub.color }" />
            {{ oppClub.name }}
          </p>
          <p class="lede" style="margin-bottom: 0.8rem">
            <template v-if="save.matchDay">{{ ui.t("office.whistle") }}</template>
            <template v-else-if="daysToMatch === 0">{{ ui.t("office.matchdayBlocked") }}</template>
            <template v-else>{{ ui.t("office.daysOut", { n: daysToMatch ?? 0, day: fixtureScheduledDay(save.upcoming) }) }}</template>
          </p>
          <div class="office__actions">
            <button v-if="save.matchDay" class="btn" type="button" @click="router.push('/match')">{{ ui.t("office.goMatch") }}</button>
            <RouterLink class="btn secondary" to="/tactics">{{ ui.t("office.tactics") }}</RouterLink>
            <RouterLink class="btn secondary" to="/squad">{{ ui.t("office.squad") }}</RouterLink>
          </div>
        </template>
        <p v-else class="lede">{{ ui.t("office.seasonDone") }}</p>
      </article>

      <article class="card">
        <div class="card__row">
          <h2>{{ ui.t("office.lastResult") }}</h2>
          <RouterLink class="inline-link" to="/history">{{ ui.t("office.history") }}</RouterLink>
        </div>
        <template v-if="lastLine">
          <p class="last-score">
            <span class="badge" :class="lastLine.mark === 'W' ? 'approved' : lastLine.mark === 'L' ? 'rejected' : 'pending'">
              {{ lastLine.mark }}
            </span>
            {{ lastLine.score }}
          </p>
          <p class="lede">{{ lastLine.summary }}</p>
          <ul v-if="lastReport?.analysis.length" class="eval-list">
            <li>{{ lastReport.analysis[0] }}</li>
          </ul>
          <RouterLink class="hub-card__go" to="/history">{{ ui.t("office.openEval") }}</RouterLink>
        </template>
        <p v-else class="lede">{{ ui.t("office.noResult") }}</p>
      </article>

      <article class="card">
        <div class="card__row">
          <h2>{{ ui.t("office.xi") }}</h2>
          <RouterLink class="inline-link" to="/tactics">{{ ui.t("office.edit") }}</RouterLink>
        </div>
        <p class="lede">{{ ui.t("office.form", { formation: club.formation, form: squadPulse.form }) }}</p>
        <ul class="xi-mini">
          <li v-for="p in xi" :key="p.id">
            <span>{{ shirtLabel(p) }} {{ p.position }} {{ p.name }}</span>
            <small>{{ ui.t("office.ovrFit", { ovr: displayOvr(p), fit: Math.round(p.fitness) }) }}</small>
          </li>
        </ul>
      </article>

      <article class="card">
        <div class="card__row">
          <h2>{{ ui.t("office.table") }}</h2>
          <RouterLink class="inline-link" to="/league">{{ ui.t("office.full") }}</RouterLink>
        </div>
        <table class="table">
          <tbody>
            <tr
              v-for="(row, i) in save.table.slice(0, 8)"
              :key="row.clubId"
              :class="{ highlight: row.clubId === save.state.userClubId }"
            >
              <td>{{ i + 1 }}</td>
              <td>{{ row.name }}</td>
              <td>{{ row.pts }}</td>
            </tr>
          </tbody>
        </table>
      </article>

      <article class="card">
        <div class="card__row">
          <h2>{{ ui.t("office.pulse") }}</h2>
          <RouterLink class="inline-link" to="/squad">{{ ui.t("office.squad") }}</RouterLink>
        </div>
        <div class="pulse">
          <div>
            <span>{{ ui.t("office.fitness") }}</span>
            <div class="pulse__bar"><i :class="barClass(squadPulse.fit)" :style="{ width: squadPulse.fit + '%' }" /></div>
          </div>
          <div>
            <span>{{ ui.t("office.morale") }}</span>
            <div class="pulse__bar"><i :class="barClass(squadPulse.morale)" :style="{ width: squadPulse.morale + '%' }" /></div>
          </div>
        </div>
        <div class="stat-row"><span>{{ ui.t("office.injured") }}</span><strong>{{ squadPulse.injured }}</strong></div>
        <div class="stat-row"><span>{{ ui.t("office.training") }}</span><strong>Lv {{ club.trainingGroundLevel }}</strong></div>
        <div class="stat-row"><span>{{ ui.t("office.kitchen") }}</span><strong>{{ kitchen }}</strong></div>
      </article>

      <article class="card office__span">
        <div class="card__row">
          <h2>{{ ui.t("office.newsroom") }}</h2>
          <RouterLink class="inline-link" to="/league">{{ ui.t("office.results") }}</RouterLink>
        </div>
        <div class="news-feed">
          <component
            :is="item.route ? 'RouterLink' : 'div'"
            v-for="item in feed"
            :key="item.id"
            class="news-row"
            :class="`news-row--${item.kind}`"
            :to="item.route"
          >
            <span class="news-row__day">D{{ item.day }}</span>
            <div>
              <strong>{{ item.title }}</strong>
              <p>{{ item.body }}</p>
            </div>
          </component>
        </div>
      </article>
    </div>
  </section>
</template>
