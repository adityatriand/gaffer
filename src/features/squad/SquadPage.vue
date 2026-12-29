<script setup lang="ts">
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import ComboBox from "../../components/ComboBox.vue";
import ConsultantNotes from "../../components/ConsultantNotes.vue";
import FigureScene from "../../components/three/FigureScene.vue";
import { useNight } from "../../three/useNight";
import {
  askingFee,
  displayOvr,
  displayPotential,
  isOutOfContract,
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

const night = useNight();

// Column headers carry the old glossary text as tooltips.
type SortKey = "shirt" | "name" | "position" | "age" | "ovr" | "pa" | "fitness" | "morale" | "form" | "value" | "wage";
const columns = computed<{ key: SortKey; label: string; tip?: string; num?: boolean }[]>(() => [
  { key: "shirt", label: "#", num: true },
  { key: "name", label: ui.t("squad.col.name") },
  { key: "position", label: ui.t("squad.col.pos") },
  { key: "age", label: ui.t("squad.col.age"), num: true },
  { key: "ovr", label: "OVR", tip: ui.t("glossary.ovr.body"), num: true },
  { key: "pa", label: "PA", tip: ui.t("glossary.pa.body"), num: true },
  { key: "fitness", label: "FIT", tip: ui.t("glossary.fit.body"), num: true },
  { key: "morale", label: "MOR", tip: ui.t("glossary.mor.body"), num: true },
  { key: "form", label: "FORM", tip: ui.t("glossary.form.body"), num: true },
  { key: "value", label: ui.t("squad.value"), num: true },
  { key: "wage", label: ui.t("squad.wage"), num: true },
]);
const sortKey = ref<SortKey>("ovr");
const sortDesc = ref(true);
const POS_ORDER = { GK: 0, DF: 1, MF: 2, FW: 3 };

function sortValue(p: Player, key: SortKey): number | string {
  switch (key) {
    case "shirt": return p.shirtNumber ?? 99;
    case "name": return p.name;
    case "position": return POS_ORDER[p.position];
    case "ovr": return displayOvr(p);
    case "pa": return displayPotential(p);
    default: return p[key];
  }
}

function sortBy(key: SortKey) {
  if (sortKey.value === key) sortDesc.value = !sortDesc.value;
  else {
    sortKey.value = key;
    sortDesc.value = !["shirt", "name", "position"].includes(key);
  }
}

const selectedId = ref<string>();
const selected = computed(() => save.userPlayers.find((p) => p.id === selectedId.value) ?? sorted.value[0]);

const attributes = computed(() => {
  const p = selected.value;
  if (!p) return [];
  const keys = (p.position === "GK"
    ? ["goalkeeping", "physical", "passing", "pace", "defending", "dribbling"]
    : ["pace", "shooting", "passing", "dribbling", "defending", "physical"]) as (keyof Player)[];
  return keys.map((key) => ({ key, label: ui.t(`squad.attr.${key}`), value: Number(p[key]) }));
});

// A stable look per player, so the same man keeps his face.
function seedOf(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

const sorted = computed(() =>
  [...filtered.value].sort((a, b) => {
    const x = sortValue(a, sortKey.value);
    const y = sortValue(b, sortKey.value);
    const cmp = typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number);
    return sortDesc.value ? -cmp : cmp;
  }),
);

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
    <ConsultantNotes :kinds="['start']" @follow="followPlayerAdvice" />
    <ConsultantNotes desk="marketing" :kinds="['sell', 'hold']" @follow="followMarketingAdvice" />
    <p v-if="save.error" class="error">{{ save.error }}</p>

    <div class="toolbar">
      <input v-model="query" class="toolbar__search" type="search" :placeholder="ui.t('squad.searchPh')" :aria-label="ui.t('common.search')" />
      <ComboBox v-model="pos" :label="ui.t('squad.position')" :options="posOptions" :searchable="false" />
      <ComboBox v-model="group" :label="ui.t('squad.group')" :options="groupOptions" :searchable="false" />
      <span class="toolbar__count">{{ ui.t("squad.registered", { n: save.userPlayers.length }) }}</span>
    </div>

    <div class="squad__layout">
      <div class="card squad__table">
        <p v-if="!sorted.length" class="lede">{{ ui.t("squad.empty") }}</p>
        <table v-else class="table table--sortable">
          <thead>
            <tr>
              <th
                v-for="col in columns"
                :key="col.key"
                :class="{ num: col.num, 'is-sorted': sortKey === col.key }"
                :title="col.tip"
                @click="sortBy(col.key)"
              >
                {{ col.label }}<span v-if="sortKey === col.key" class="sort-mark">{{ sortDesc ? "▾" : "▴" }}</span>
              </th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="p in sorted"
              :key="p.id"
              :class="{ 'is-selected': selected?.id === p.id }"
              @click="selectedId = p.id"
            >
              <td class="num muted">{{ shirtLabel(p) }}</td>
              <td><strong>{{ p.name }}</strong></td>
              <td><span class="pos-chip" :class="`pos-chip--${p.position.toLowerCase()}`">{{ p.position }}</span></td>
              <td class="num">{{ p.age }}</td>
              <td class="num"><strong>{{ displayOvr(p) }}</strong></td>
              <td class="num muted">{{ displayPotential(p) }}</td>
              <td class="num"><span class="meter"><i :class="tone(p.fitness)" :style="{ width: Math.round(p.fitness) + '%' }" /></span>{{ Math.round(p.fitness) }}</td>
              <td class="num"><span class="meter"><i :class="tone(p.morale)" :style="{ width: Math.round(p.morale) + '%' }" /></span>{{ Math.round(p.morale) }}</td>
              <td class="num">{{ p.form }}</td>
              <td class="num">{{ money(p.value) }}</td>
              <td class="num muted">{{ money(p.wage) }}</td>
              <td class="squad__flags">
                <span v-if="p.isStarter" class="badge">XI</span>
                <span v-if="p.listedForSale" class="badge">{{ ui.t("squad.listed") }}</span>
                <span v-if="p.injuredDays > 0" class="badge warn">{{ ui.t("tactics.inj", { n: p.injuredDays }) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <aside v-if="selected" class="card squad__detail">
        <div class="squad__figure">
          <FigureScene
            :look="{ shirt: selected.position === 'GK' ? '#e8b923' : save.userClub?.color ?? '#1f9d55', shorts: selected.position === 'GK' ? '#1b1f26' : '#ffffff' }"
            :seed="seedOf(selected.id)"
            :night="night"
          />
          <span class="squad__shirt">{{ shirtLabel(selected) }}</span>
        </div>
        <header class="squad__who">
          <span class="pos-chip" :class="`pos-chip--${selected.position.toLowerCase()}`">{{ selected.position }}</span>
          <div>
            <h2>{{ selected.name }}</h2>
            <p>{{ selected.age }} · {{ selected.nationality }} · {{ contractLine(selected) }}</p>
          </div>
          <div class="squad__ovr"><strong>{{ displayOvr(selected) }}</strong><span>PA {{ displayPotential(selected) }}</span></div>
        </header>

        <h3>{{ ui.t("squad.attributes") }}</h3>
        <ul class="attr-list">
          <li v-for="a in attributes" :key="a.key">
            <span>{{ a.label }}</span>
            <span class="attr-list__bar"><i :class="tone(a.value, 20)" :style="{ width: (a.value / 20) * 100 + '%' }" /></span>
            <strong>{{ a.value }}</strong>
          </li>
        </ul>

        <h3>{{ ui.t("squad.condition") }}</h3>
        <dl class="squad__facts">
          <div><dt>FIT</dt><dd>{{ Math.round(selected.fitness) }}</dd></div>
          <div><dt>MOR</dt><dd>{{ Math.round(selected.morale) }}</dd></div>
          <div><dt>FORM</dt><dd>{{ selected.form }} · {{ formLabel(selected.form) }}</dd></div>
          <div><dt>{{ ui.t("diet.sharp") }}</dt><dd>{{ Math.round(selected.sharpness) }}</dd></div>
          <div><dt>{{ ui.t("squad.value") }}</dt><dd>{{ money(selected.value) }}</dd></div>
          <div><dt>{{ ui.t("squad.wage") }}</dt><dd>{{ money(selected.wage) }}</dd></div>
        </dl>

        <div class="squad__actions">
          <button v-if="!selected.listedForSale && !selected.loanedFromClubId" class="btn" type="button" :disabled="save.busy" @click="listForSale(selected.id)">
            {{ ui.t("squad.trySell") }}
          </button>
          <button v-else-if="selected.listedForSale" class="btn secondary" type="button" :disabled="save.busy" @click="unlist(selected.id)">
            {{ ui.t("squad.unlist") }}
          </button>
          <button class="btn danger" type="button" :disabled="save.busy" @click="release(selected.id)">{{ ui.t("squad.release") }}</button>
        </div>
      </aside>
    </div>
  </section>
</template>
