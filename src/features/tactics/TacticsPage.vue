<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import ComboBox from "../../components/ComboBox.vue";
import ConsultantNotes from "../../components/ConsultantNotes.vue";
import {
  FORMATIONS,
  MENTALITIES,
  PRESSING,
  TEMPOS,
  WIDTHS,
  clubDefaults,
  displayOvr,
  formationModifier,
  formationSlots,
  overall,
  shirtLabel,
  starterIdsAfterSwap,
  tacticsOf,
  type Formation,
  type Mentality,
  type Pressing,
  type StaffAdvice,
  type Tempo,
  type Width,
} from "../../engine";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";

const save = useSaveStore();
const ui = useUiStore();
const club = computed(() => (save.userClub ? clubDefaults(save.userClub) : null));

const formation = ref<Formation>(save.userClub?.formation ?? "4-3-3");
const starterIds = ref<string[]>([]);
const slotXY = ref<{ x: number; y: number }[]>([]);
const mentality = ref<Mentality>("balanced");
const pressing = ref<Pressing>("medium");
const width = ref<Width>("normal");
const tempo = ref<Tempo>("normal");
const captainId = ref("");
const penaltyId = ref("");
const freeKickId = ref("");
const cornerId = ref("");
const query = ref("");
const dragging = ref<number | null>(null);
const dragOrigin = ref<{ x: number; y: number } | null>(null);
const didDrag = ref(false);
const pickSlot = ref<number | null>(null);
const pickBench = ref<string | null>(null);
const savedNote = ref("");

const pitchEl = ref<HTMLElement | null>(null);
const formationOptions = FORMATIONS.map((f) => ({ value: f, label: f }));

function syncFromSave() {
  const c = club.value;
  if (!c) return;
  formation.value = c.formation;
  const t = tacticsOf(c.tactics);
  mentality.value = t.mentality;
  pressing.value = t.pressing;
  width.value = t.width;
  tempo.value = t.tempo;
  captainId.value = t.captainId ?? "";
  penaltyId.value = t.penaltyId ?? "";
  freeKickId.value = t.freeKickId ?? "";
  cornerId.value = t.cornerId ?? "";
  const ids = save.userPlayers
    .filter((p) => p.isStarter)
    .sort((a, b) => a.squadOrder - b.squadOrder)
    .map((p) => p.id);
  starterIds.value =
    ids.length === 11
      ? ids
      : save.userPlayers
          .filter((p) => p.injuredDays <= 0)
          .slice()
          .sort((a, b) => overall(b) - overall(a))
          .slice(0, 11)
          .map((p) => p.id);
  const defaults = formationSlots(formation.value).map((s) => ({ x: s.x, y: s.y }));
  slotXY.value = (t.slotXY?.length === 11 ? t.slotXY : defaults).map((p) => ({ ...p }));
}

watch(
  () => save.userClub?.id,
  () => syncFromSave(),
  { immediate: true },
);

const slots = computed(() => formationSlots(formation.value));

const bench = computed(() => {
  const q = query.value.trim().toLowerCase();
  return save.userPlayers.filter((p) => {
    if (starterIds.value.includes(p.id)) return false;
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.position.toLowerCase().includes(q);
  });
});

const xiOptions = computed(() => [
  { value: "", label: "—" },
  ...starterIds.value
    .map((id) => save.userPlayers.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .map((p) => ({ value: p.id, label: `${shirtLabel(p)} ${p.position} ${p.name}` })),
]);

const shapeHint = computed(() =>
  formationModifier(formation.value, {
    mentality: mentality.value,
    pressing: pressing.value,
    width: width.value,
    tempo: tempo.value,
  }),
);

function resetShape() {
  slotXY.value = formationSlots(formation.value).map((s) => ({ x: s.x, y: s.y }));
}

function onFormation(value: string) {
  formation.value = value as Formation;
  resetShape();
}

function playerAt(i: number) {
  const id = starterIds.value[i];
  return save.userPlayers.find((p) => p.id === id);
}

function lastName(name: string) {
  return name.split(" ").slice(-1)[0] ?? name;
}

function posGroup(pos?: string) {
  const p = (pos ?? "").toUpperCase();
  if (p === "GK") return "gk";
  if (["DF", "CB", "LB", "RB", "LWB", "RWB", "WB"].includes(p)) return "df";
  if (["FW", "ST", "LW", "RW", "CF", "SS"].includes(p)) return "fw";
  return "mf";
}

function fitKind(p: { fitness: number; injuredDays: number }) {
  if (p.injuredDays > 0) return "inj";
  if (p.fitness < 45) return "exhausted";
  if (p.fitness < 65) return "tired";
  return "ok";
}

function fitLabel(p: { fitness: number; injuredDays: number }) {
  const n = Math.round(p.fitness);
  if (p.injuredDays > 0) return ui.t("tactics.inj", { n: p.injuredDays });
  if (p.fitness < 45) return ui.t("tactics.exhausted", { n });
  if (p.fitness < 65) return ui.t("tactics.tired", { n });
  return ui.t("tactics.fit", { n });
}

function pruneRoles() {
  const on = new Set(starterIds.value);
  if (!on.has(captainId.value)) captainId.value = "";
  if (!on.has(penaltyId.value)) penaltyId.value = "";
  if (!on.has(freeKickId.value)) freeKickId.value = "";
  if (!on.has(cornerId.value)) cornerId.value = "";
}

function swapSlots(a: number, b: number) {
  if (a === b) return;
  const ids = starterIds.value.slice();
  const tmp = ids[a];
  ids[a] = ids[b];
  ids[b] = tmp;
  starterIds.value = ids;
}

function onPitchDown(i: number, e: PointerEvent) {
  if (e.button !== 0) return;
  dragging.value = i;
  didDrag.value = false;
  dragOrigin.value = { ...(slotXY.value[i] ?? { x: 50, y: 50 }) };
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
}

function onPitchMove(e: PointerEvent) {
  if (dragging.value == null || !pitchEl.value) return;
  const box = pitchEl.value.getBoundingClientRect();
  const x = Math.min(92, Math.max(8, ((e.clientX - box.left) / box.width) * 100));
  const y = Math.min(94, Math.max(8, ((e.clientY - box.top) / box.height) * 100));
  const origin = dragOrigin.value;
  if (origin && Math.hypot(x - origin.x, y - origin.y) > 2.5) didDrag.value = true;
  const next = slotXY.value.slice();
  next[dragging.value] = { x, y };
  slotXY.value = next;
}

function nearestSlot(i: number) {
  const me = slotXY.value[i];
  let best = -1;
  let dist = 10;
  slotXY.value.forEach((p, j) => {
    if (j === i) return;
    const d = Math.hypot(p.x - me.x, p.y - me.y);
    if (d < dist) {
      dist = d;
      best = j;
    }
  });
  return best;
}

function onPitchUp() {
  if (dragging.value == null) return;
  const i = dragging.value;
  if (didDrag.value) {
    const swap = nearestSlot(i);
    if (swap >= 0) {
      swapSlots(i, swap);
      const next = slotXY.value.slice();
      if (dragOrigin.value) next[i] = dragOrigin.value;
      slotXY.value = next;
    }
  } else if (pickBench.value) {
    dropOnSlot(i, pickBench.value);
    pickBench.value = null;
    pickSlot.value = i;
  } else if (pickSlot.value != null && pickSlot.value !== i) {
    swapSlots(pickSlot.value, i);
    pickSlot.value = i;
  } else {
    pickSlot.value = pickSlot.value === i ? null : i;
  }
  dragging.value = null;
  dragOrigin.value = null;
  didDrag.value = false;
}

function dropOnSlot(slotIndex: number, playerId: string) {
  const player = save.userPlayers.find((p) => p.id === playerId);
  if (!player || player.injuredDays > 0) return;
  const next = starterIds.value.slice();
  const existing = next.indexOf(playerId);
  if (existing >= 0) {
    next[existing] = next[slotIndex];
  }
  next[slotIndex] = playerId;
  starterIds.value = next;
  pruneRoles();
}

function onBenchClick(playerId: string) {
  const player = save.userPlayers.find((p) => p.id === playerId);
  if (!player || player.injuredDays > 0) return;
  if (pickSlot.value != null) {
    dropOnSlot(pickSlot.value, playerId);
    pickBench.value = null;
    return;
  }
  pickBench.value = pickBench.value === playerId ? null : playerId;
}

function onSlotDrop(i: number, e: DragEvent) {
  e.preventDefault();
  const playerId = e.dataTransfer?.getData("text/player");
  if (playerId) dropOnSlot(i, playerId);
}

function onPitchDrop(e: DragEvent) {
  e.preventDefault();
  const playerId = e.dataTransfer?.getData("text/player");
  if (!playerId || !pitchEl.value) return;
  const box = pitchEl.value.getBoundingClientRect();
  const x = ((e.clientX - box.left) / box.width) * 100;
  const y = ((e.clientY - box.top) / box.height) * 100;
  let best = 0;
  let dist = Number.POSITIVE_INFINITY;
  slotXY.value.forEach((p, j) => {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < dist) {
      dist = d;
      best = j;
    }
  });
  dropOnSlot(best, playerId);
}

async function followXiAdvice(note: StaffAdvice) {
  if (!save.state || note.action !== "start" || !note.suggestedOffId || !note.suggestedOnId) return;
  const ok = await ui.commit({
    title: ui.t("confirm.followTitle"),
    body: ui.adviceText(note, "detail"),
    success: ui.t("toast.followed"),
    fn: async () => {
      starterIds.value = starterIdsAfterSwap(save.state!, note.suggestedOffId!, note.suggestedOnId!);
      await persistTactics();
    },
  });
  if (ok) savedNote.value = ui.t("tactics.consultantSwap");
}

async function followMatchAdvice(note: StaffAdvice) {
  if (note.action !== "shape") return;
  const ok = await ui.commit({
    title: ui.t("confirm.followTitle"),
    body: ui.adviceText(note, "detail"),
    success: ui.t("toast.tactics"),
    fn: async () => {
      if (note.suggestedFormation) {
        formation.value = note.suggestedFormation;
        resetShape();
      }
      if (note.suggestedMentality) mentality.value = note.suggestedMentality;
      if (note.suggestedPressing) pressing.value = note.suggestedPressing;
      if (note.suggestedWidth) width.value = note.suggestedWidth;
      if (note.suggestedTempo) tempo.value = note.suggestedTempo;
      await persistTactics();
    },
  });
  if (ok) savedNote.value = ui.t("tactics.consultantShape");
}

async function persistTactics() {
  await save.setTactics(formation.value, starterIds.value, {
    mentality: mentality.value,
    pressing: pressing.value,
    width: width.value,
    tempo: tempo.value,
    captainId: captainId.value || undefined,
    penaltyId: penaltyId.value || undefined,
    freeKickId: freeKickId.value || undefined,
    cornerId: cornerId.value || undefined,
    slotXY: slotXY.value,
  });
  savedNote.value = "Board saved.";
}

async function saveTactics() {
  await ui.commit({
    title: ui.t("confirm.tacticsTitle"),
    body: ui.t("confirm.body"),
    success: ui.t("toast.tactics"),
    fn: persistTactics,
  });
}

onBeforeUnmount(() => {
  dragging.value = null;
});
</script>

<template>
  <section v-if="save.state && club" class="tactics">
    <header class="office__head">
      <div>
        <p class="office__kicker">{{ ui.t("tactics.kicker") }}</p>
        <h1 class="page-title">{{ ui.t("tactics.title") }}</h1>
      </div>
      <div class="office__actions">
        <button class="btn secondary" type="button" @click="resetShape">{{ ui.t("tactics.reset") }}</button>
        <button class="btn" type="button" :disabled="save.busy" @click="saveTactics">{{ ui.t("tactics.save") }}</button>
      </div>
    </header>
    <p class="lede">
      Click a pitch slot, then a bench player to swap them in. Drag a chip to move its station.
      Attack {{ shapeHint.attack.toFixed(2) }} · Defence {{ shapeHint.defence.toFixed(2) }}
      <span v-if="savedNote" class="ok"> · {{ savedNote }}</span>
    </p>
    <p v-if="pickSlot != null || pickBench" class="tactics__hint">
      <template v-if="pickSlot != null && pickBench">Click the pitch again to confirm the swap.</template>
      <template v-else-if="pickSlot != null">
        Slot selected — click a bench player to bring them on (starter goes to the bench).
      </template>
      <template v-else>Bench player selected — click a pitch slot to replace that starter.</template>
    </p>
    <p v-if="save.error" class="error">{{ save.error }}</p>
    <ConsultantNotes desk="match" @follow="followMatchAdvice" />
    <ConsultantNotes :kinds="['start']" @follow="followXiAdvice" />

    <div class="tactics__grid">
      <article class="card tactics__pitch-wrap">
        <ComboBox
          :model-value="formation"
          label="Formation"
          :options="formationOptions"
          :searchable="false"
          @update:model-value="onFormation"
        />
        <div
          ref="pitchEl"
          class="pitch pitch--board"
          @pointermove="onPitchMove"
          @pointerup="onPitchUp"
          @pointercancel="onPitchUp"
          @dragover.prevent
          @drop="onPitchDrop"
        >
          <div class="pitch__lines" aria-hidden="true" />
          <button
            v-for="(slot, i) in slots"
            :key="`${formation}-${i}`"
            type="button"
            class="token"
            :class="{
              'token--drag': dragging === i,
              'token--empty': !playerAt(i),
              'token--captain': playerAt(i)?.id === captainId,
              'token--picked': pickSlot === i,
              [`token--${posGroup(playerAt(i)?.position ?? slot.label)}`]: true,
              'token--inj': (playerAt(i)?.injuredDays ?? 0) > 0,
              'token--tired': Boolean(playerAt(i) && fitKind(playerAt(i)!) === 'tired'),
              'token--exhausted': Boolean(playerAt(i) && fitKind(playerAt(i)!) === 'exhausted'),
            }"
            :style="{ left: (slotXY[i]?.x ?? slot.x) + '%', top: (slotXY[i]?.y ?? slot.y) + '%' }"
            @pointerdown="onPitchDown(i, $event)"
            @pointermove="onPitchMove"
            @pointerup="onPitchUp"
            @pointercancel="onPitchUp"
            @dragover.prevent
            @drop="onSlotDrop(i, $event)"
          >
            <small>{{ slot.label }}{{ playerAt(i)?.id === captainId ? " · C" : "" }}</small>
            <strong>{{ playerAt(i) ? `${shirtLabel(playerAt(i)!)} ${lastName(playerAt(i)!.name)}` : "Drop" }}</strong>
            <em v-if="playerAt(i)">{{ displayOvr(playerAt(i)!) }}</em>
            <span
              v-if="playerAt(i)"
              class="token__fit"
              :class="`token__fit--${fitKind(playerAt(i)!)}`"
            >{{ fitLabel(playerAt(i)!) }}</span>
          </button>
        </div>
      </article>

      <article class="card tactics__bench">
        <div class="card__row">
          <h2>{{ ui.t("tactics.bench") }}</h2>
          <span class="lede" style="margin: 0">{{ bench.length }} — click to swap with a selected slot</span>
        </div>
        <div class="field" style="margin-bottom: 0.65rem">
          <label>{{ ui.t("common.search") }}</label>
          <input v-model="query" type="search" placeholder="Name or position" />
        </div>
        <div class="bench-strip">
          <button
            v-for="p in bench"
            :key="p.id"
            type="button"
            class="bench-chip"
            :class="{
              'bench-chip--on': pickBench === p.id,
              'bench-chip--inj': p.injuredDays > 0,
              'bench-chip--tired': fitKind(p) === 'tired',
              'bench-chip--exhausted': fitKind(p) === 'exhausted',
            }"
            :disabled="p.injuredDays > 0"
            @click="onBenchClick(p.id)"
          >
            <span class="player-card__pos" :class="`player-card__pos--${posGroup(p.position)}`">{{ p.position }}</span>
            <span>
              <strong><span class="shirt-no">{{ shirtLabel(p) }}</span> {{ p.name }}</strong>
              <small>{{ displayOvr(p) }} · {{ fitLabel(p) }}</small>
            </span>
            <span v-if="p.injuredDays" class="badge warn">{{ ui.t("tactics.inj", { n: p.injuredDays }) }}</span>
            <span v-else-if="fitKind(p) !== 'ok'" class="badge warn">{{ fitKind(p) === "exhausted" ? ui.t("tactics.exhausted", { n: Math.round(p.fitness) }) : ui.t("tactics.tired", { n: Math.round(p.fitness) }) }}</span>
            <span v-else class="bench-chip__go">{{ pickSlot != null ? "In" : "Pick" }}</span>
          </button>
        </div>
      </article>

      <div class="tactics__side">
        <article class="card">
          <h2>{{ ui.t("tactics.instructions") }}</h2>
          <ComboBox
            :model-value="mentality"
            :options="MENTALITIES.map((m) => ({ value: m.id, label: m.label }))"
            label="Mentality"
            :searchable="false"
            @update:model-value="(v) => (mentality = v as Mentality)"
          />
          <ComboBox
            :model-value="pressing"
            :options="PRESSING.map((m) => ({ value: m.id, label: m.label }))"
            label="Pressing"
            :searchable="false"
            @update:model-value="(v) => (pressing = v as Pressing)"
          />
          <ComboBox
            :model-value="width"
            :options="WIDTHS.map((m) => ({ value: m.id, label: m.label }))"
            label="Width"
            :searchable="false"
            @update:model-value="(v) => (width = v as Width)"
          />
          <ComboBox
            :model-value="tempo"
            :options="TEMPOS.map((m) => ({ value: m.id, label: m.label }))"
            label="Tempo"
            :searchable="false"
            @update:model-value="(v) => (tempo = v as Tempo)"
          />
        </article>

        <article class="card">
          <h2>{{ ui.t("tactics.setPieces") }}</h2>
          <ComboBox v-model="captainId" :options="xiOptions" label="Captain" placeholder="Pick captain" />
          <ComboBox v-model="penaltyId" :options="xiOptions" label="Penalties" placeholder="Penalty taker" />
          <ComboBox v-model="freeKickId" :options="xiOptions" label="Free kicks" placeholder="Free-kick taker" />
          <ComboBox v-model="cornerId" :options="xiOptions" label="Corners" placeholder="Corner taker" />
        </article>

      </div>
    </div>
  </section>
</template>
