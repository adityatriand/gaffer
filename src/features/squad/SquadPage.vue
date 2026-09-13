<script setup lang="ts">
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import ComboBox from "../../components/ComboBox.vue";
import ConsultantNotes from "../../components/ConsultantNotes.vue";
import {
  askingFee,
  displayOvr,
  displayPotential,
  isOutOfContract,
  overall,
  releaseSettlement,
  remainingContractYears,
  shirtLabel,
  starterIdsAfterSwap,
  type Player,
  type StaffAdvice,
} from "../../engine";
import { money } from "../../lib/format";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";

const save = useSaveStore();
const ui = useUiStore();
const router = useRouter();
const query = ref("");
const pos = ref("");
const group = ref("all");

const posOptions = computed(() => [
  { value: "", label: ui.t("squad.allPos") },
  { value: "GK", label: ui.t("squad.gk") },
  { value: "DF", label: ui.t("squad.df") },
  { value: "MF", label: ui.t("squad.mf") },
  { value: "FW", label: ui.t("squad.fw") },
]);

const groupOptions = computed(() => [
  { value: "all", label: ui.t("squad.whole") },
  { value: "xi", label: ui.t("squad.xi") },
  { value: "bench", label: ui.t("squad.bench") },
  { value: "inj", label: ui.t("squad.inj") },
]);

const glossary = computed(() => [
  { key: "OVR", name: ui.t("glossary.ovr.name"), body: ui.t("glossary.ovr.body") },
  { key: "FIT", name: ui.t("glossary.fit.name"), body: ui.t("glossary.fit.body") },
  { key: "MOR", name: ui.t("glossary.mor.name"), body: ui.t("glossary.mor.body") },
  { key: "FORM", name: ui.t("glossary.form.name"), body: ui.t("glossary.form.body") },
  { key: "PA", name: ui.t("glossary.pa.name"), body: ui.t("glossary.pa.body") },
]);

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  return save.userPlayers.filter((p) => {
    if (pos.value && p.position !== pos.value) return false;
    if (group.value === "xi" && !p.isStarter) return false;
    if (group.value === "bench" && p.isStarter) return false;
    if (group.value === "inj" && p.injuredDays <= 0) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.position.toLowerCase().includes(q) ||
      p.nationality.toLowerCase().includes(q) ||
      String(p.shirtNumber ?? "").includes(q)
    );
  });
});

async function listForSale(id: string) {
  const player = save.userPlayers.find((p) => p.id === id);
  if (!player || !save.state) return;
  await ui.commit({
    title: ui.t("confirm.listTitle"),
    body: `${player.name} · ${money(askingFee(player))}`,
    success: ui.t("toast.listed"),
    fn: () => save.listForSale(id, askingFee(player)),
  });
}

async function unlist(id: string) {
  await ui.commit({
    title: ui.t("confirm.unlistTitle"),
    body: ui.t("confirm.body"),
    success: ui.t("toast.unlisted"),
    fn: () => save.unlist(id),
  });
}

async function release(id: string) {
  const player = save.userPlayers.find((p) => p.id === id);
  await ui.commit({
    title: ui.t("confirm.releaseTitle"),
    body: player && save.state ? ui.t("squad.confirmCut", { amount: money(releaseSettlement(player, save.state)) }) : ui.t("confirm.releaseBody"),
    danger: true,
    success: ui.t("toast.released"),
    fn: () => save.release(id),
  });
}

async function followPlayerAdvice(note: StaffAdvice) {
  if (!save.state) return;
  if (note.action === "start" && note.suggestedOffId && note.suggestedOnId) {
    await ui.commit({
      title: ui.t("confirm.followTitle"),
      body: note.summary,
      success: ui.t("toast.followed"),
      fn: async () => {
        const ids = starterIdsAfterSwap(save.state!, note.suggestedOffId!, note.suggestedOnId!);
        await save.setTactics(save.userClub?.formation ?? "4-3-3", ids, save.userClub?.tactics);
      },
    });
    return;
  }
}

async function followMarketingAdvice(note: StaffAdvice) {
  if (!save.state) return;
  if (note.action === "sell" && note.suggestedPlayerId) {
    await ui.commit({
      title: ui.t("confirm.followTitle"),
      body: ui.adviceText(note, "detail"),
      success: ui.t("toast.listed"),
      fn: async () => {
        await save.listForSale(note.suggestedPlayerId!, note.suggestedFee);
        await router.push({ name: "transfers", query: { listed: note.suggestedPlayerId } });
      },
    });
    return;
  }
  if (note.action === "hold") {
    await ui.commit({
      title: ui.t("confirm.followTitle"),
      body: note.summary,
      success: ui.t("toast.followed"),
      fn: () => router.push({ name: "transfers" }),
    });
  }
}

function contractLine(p: Player) {
  if (!save.state) return "—";
  if (isOutOfContract(p, save.state)) return ui.t("squad.outOfContract");
  const n = remainingContractYears(p, save.state);
  return ui.t("squad.yearsLeft", { n, season: p.contractEndSeason ?? save.state.season });
}

function tone(n: number, max = 100) {
  const pct = (n / max) * 100;
  if (pct >= 75) return "ok";
  if (pct >= 50) return "";
  return "warn";
}

function formLabel(n: number) {
  if (n >= 16) return ui.t("squad.hot");
  if (n >= 12) return ui.t("squad.good");
  if (n >= 8) return ui.t("squad.okay");
  return ui.t("squad.cold");
}
</script>

<template>
  <section v-if="save.state" class="squad">
    <header class="office__head">
      <div>
        <p class="office__kicker">{{ ui.t("squad.registered", { n: save.userPlayers.length }) }}</p>
        <h1 class="page-title">{{ ui.t("squad.title") }}</h1>
      </div>
    </header>
    <p class="lede">
      {{ ui.t("squad.lede") }}
    </p>
    <ConsultantNotes :kinds="['start']" @follow="followPlayerAdvice" />
    <ConsultantNotes desk="marketing" :kinds="['sell', 'hold']" @follow="followMarketingAdvice" />
    <p v-if="save.error" class="error">{{ save.error }}</p>

    <div class="glossary">
      <article v-for="g in glossary" :key="g.key" class="glossary__item">
        <strong>{{ g.key }}</strong>
        <span>{{ g.name }}</span>
        <p>{{ g.body }}</p>
      </article>
    </div>

    <div class="squad__filters">
      <div class="field" style="margin: 0">
        <label>{{ ui.t("common.search") }}</label>
        <input v-model="query" type="search" :placeholder="ui.t('squad.searchPh')" />
      </div>
      <ComboBox v-model="pos" :label="ui.t('squad.position')" :options="posOptions" :searchable="false" />
      <ComboBox v-model="group" :label="ui.t('squad.group')" :options="groupOptions" :searchable="false" />
    </div>

    <p v-if="!filtered.length" class="lede">{{ ui.t("squad.empty") }}</p>
    <div v-else class="player-grid">
      <article
        v-for="p in filtered"
        :key="p.id"
        class="player-card"
        :class="{
          'player-card--xi': p.isStarter,
          'player-card--inj': p.injuredDays > 0,
          'player-card--tired': p.injuredDays <= 0 && p.fitness < 65,
        }"
      >
        <header class="player-card__top">
          <span class="player-card__pos" :class="`player-card__pos--${p.position.toLowerCase()}`">{{ p.position }}</span>
          <div>
            <strong><span class="shirt-no">{{ shirtLabel(p) }}</span> {{ p.name }}</strong>
            <p>{{ p.age }} · {{ p.nationality }}</p>
          </div>
          <span v-if="p.isStarter" class="badge">XI</span>
          <span v-if="p.listedForSale" class="badge">{{ ui.t("squad.listed") }}</span>
          <span v-if="p.injuredDays > 0" class="badge warn">{{ ui.t("tactics.inj", { n: p.injuredDays }) }}</span>
          <span v-else-if="p.fitness < 65" class="badge warn">{{ ui.t("tactics.tired", { n: Math.round(p.fitness) }) }}</span>
        </header>

        <div class="player-card__ovr">
          <span>OVR</span>
          <strong>{{ displayOvr(p) }}</strong>
          <em>PA {{ displayPotential(p) }} · CA {{ overall(p) }}/20</em>
        </div>

        <div class="player-card__bars">
          <div>
            <span title="How fresh the body is for 90 minutes">FIT {{ Math.round(p.fitness) }}</span>
            <div class="pulse__bar"><i :class="tone(p.fitness)" :style="{ width: Math.round(p.fitness) + '%' }" /></div>
          </div>
          <div>
            <span title="Dressing-room mood. Wins lift it, losses drop it">MOR {{ Math.round(p.morale) }}</span>
            <div class="pulse__bar"><i :class="tone(p.morale)" :style="{ width: Math.round(p.morale) + '%' }" /></div>
          </div>
          <div>
            <span title="Recent performances, 1–20">FORM {{ p.form }} · {{ formLabel(p.form) }}</span>
            <div class="pulse__bar"><i :class="tone(p.form, 20)" :style="{ width: Math.round((p.form / 20) * 100) + '%' }" /></div>
          </div>
        </div>

        <dl class="player-card__meta">
          <div><dt>{{ ui.t("squad.wage") }}</dt><dd>{{ money(p.wage) }}</dd></div>
          <div><dt>{{ ui.t("squad.value") }}</dt><dd>{{ money(p.value) }}</dd></div>
          <div><dt>{{ ui.t("squad.contract") }}</dt><dd>{{ contractLine(p) }}</dd></div>
          <div><dt>{{ ui.t("diet.sharp") }}</dt><dd>{{ Math.round(p.sharpness) }}</dd></div>
        </dl>
        <div class="player-card__actions">
          <button
            v-if="!p.listedForSale && !p.loanedFromClubId"
            class="btn"
            type="button"
            :disabled="save.busy"
            @click="listForSale(p.id)"
          >
            {{ ui.t("squad.trySell") }}
          </button>
          <button
            v-else-if="p.listedForSale"
            class="btn secondary"
            type="button"
            :disabled="save.busy"
            @click="unlist(p.id)"
          >
            {{ ui.t("squad.unlist") }}
          </button>
          <button
            class="btn danger"
            type="button"
            :disabled="save.busy"
            @click="release(p.id)"
          >
            {{ ui.t("squad.release") }}
          </button>
        </div>
      </article>
    </div>
  </section>
</template>
