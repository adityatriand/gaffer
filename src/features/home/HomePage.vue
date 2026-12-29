<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import Modal from "../../components/Modal.vue";
import LobbyScene from "../../components/three/LobbyScene.vue";
import { useNight } from "../../three/useNight";
import { LEAGUES, SEED_CLUBS, leagueById, leagueStartProfile } from "../../engine";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";

const router = useRouter();
const save = useSaveStore();
const ui = useUiStore();
const newOpen = ref(false);
const managerName = ref("Aditya");
const clubId = ref(SEED_CLUBS[0].id);
const leagueId = ref(LEAGUES[0].id);
const query = ref("");
const difficulty = ref<"easy" | "normal" | "hard">("normal");
const DIFFICULTIES = ["easy", "normal", "hard"] as const;

const league = computed(() => leagueById(leagueId.value));
const startProfile = computed(() => leagueStartProfile(leagueId.value));
const clubs = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return SEED_CLUBS;
  return SEED_CLUBS.filter(
    (c) => c.name.toLowerCase().includes(q) || c.shortName.toLowerCase().includes(q),
  );
});

/** Most recently updated save first (Rust list order may already be sorted). */
const careerSlots = computed(() =>
  [...save.saves].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))),
);

// The backdrop wears the latest career's colours; night under the dark theme.
const sceneColor = computed(() => (careerSlots.value[0] ? clubColor(careerSlots.value[0].userClubId) : "#1f9d55"));
const night = useNight();

function clubShort(id: string) {
  return SEED_CLUBS.find((c) => c.id === id)?.shortName ?? id.slice(0, 3).toUpperCase();
}

function clubColor(id: string) {
  return SEED_CLUBS.find((c) => c.id === id)?.color ?? "#c9a227";
}

function crestInk(id: string) {
  const hex = clubColor(id).replace("#", "");
  if (hex.length !== 6) return "#f4efe4";
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.55 ? "#0b1218" : "#f4efe4";
}

onMounted(() => {
  void save.refreshSaves();
});

async function openSave(id: string) {
  const ok = await ui.commit({
    title: ui.t("confirm.loadTitle"),
    body: ui.t("confirm.body"),
    success: ui.t("toast.loaded"),
    fn: () => save.load(id),
  });
  if (ok) await router.push("/office");
}

async function remove(id: string) {
  await ui.commit({
    title: ui.t("confirm.deleteTitle"),
    body: ui.t("confirm.deleteBody"),
    danger: true,
    confirmLabel: ui.t("home.delete"),
    success: ui.t("toast.deleted"),
    fn: () => save.remove(id),
  });
}

async function start() {
  const ok = await ui.commit({
    title: ui.t("confirm.startTitle"),
    body: ui.t("confirm.body"),
    success: ui.t("toast.started"),
    fn: () =>
      save.newGame({
        userClubId: clubId.value,
        managerName: managerName.value,
        leagueId: leagueId.value,
        difficulty: difficulty.value,
      }),
  });
  if (ok) {
    newOpen.value = false;
    await router.push("/office");
  }
}
</script>

<template>
  <section class="lobby">
    <LobbyScene :color="sceneColor" :capacity="16000" :night="night" />
    <div class="lobby__shade" />
    <aside class="lobby-panel">
      <div class="lobby-panel__brand">
        <img src="/logo.svg" alt="" />
        <div>
          <strong>GAFFER</strong>
          <span>{{ ui.t("splash.tagline") }}</span>
        </div>
      </div>

      <div class="lobby-panel__head">
        <h1>{{ ui.t("home.title") }}</h1>
        <p>{{ careerSlots.length ? ui.t("home.lede") : ui.t("home.empty") }}</p>
      </div>

      <p v-if="save.error" class="error">{{ save.error }}</p>

      <ul v-if="careerSlots.length" class="career-list" role="list">
        <li v-for="(slot, index) in careerSlots" :key="slot.id" class="career-row">
          <button
            class="career-row__hit"
            type="button"
            :disabled="save.busy"
            :aria-label="`${ui.t('home.load')} ${slot.userClubName}`"
            @click="openSave(slot.id)"
          >
            <span class="career-row__crest" :style="{ background: clubColor(slot.userClubId), color: crestInk(slot.userClubId) }">
              {{ clubShort(slot.userClubId) }}
            </span>
            <span class="career-row__text">
              <strong>{{ slot.userClubName }}</strong>
              <small>{{ slot.managerName }} · {{ ui.t("home.seasonDay", { season: slot.season, day: slot.day }) }}</small>
            </span>
            <span class="career-row__go" :class="{ 'is-primary': index === 0 }">
              {{ index === 0 ? ui.t("home.continue") : ui.t("home.load") }}
            </span>
          </button>
          <button
            class="career-row__delete"
            type="button"
            :disabled="save.busy"
            :title="ui.t('home.delete')"
            :aria-label="`${ui.t('home.delete')} ${slot.userClubName}`"
            @click="remove(slot.id)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M9 3h6l1 2h4v2H4V5h4l1-2Zm1 6h2v9h-2V9Zm4 0h2v9h-2V9ZM7 9h2v9H7V9Zm-1 12h12l1-11H5l1 11Z" />
            </svg>
          </button>
        </li>
      </ul>

      <button class="btn lobby-panel__new" type="button" @click="newOpen = true">{{ ui.t("home.newCareer") }}</button>
    </aside>

    <Modal :open="newOpen" :title="ui.t('home.modalTitle')" @close="newOpen = false">
      <div class="career-form">
        <div class="field">
          <label>{{ ui.t("home.managerName") }}</label>
          <input v-model="managerName" maxlength="40" />
        </div>
        <div class="career-form__block">
          <p class="lede">{{ ui.t("home.league") }}</p>
          <div class="league-pick">
            <button
              v-for="item in LEAGUES"
              :key="item.id"
              type="button"
              class="league-chip"
              :class="{ 'is-selected': leagueId === item.id }"
              @click="leagueId = item.id"
            >
              <strong>{{ item.name }}</strong>
              <span>{{ ui.t("home.clubsDrop", { size: item.size, drop: item.relegationSpots }) }}</span>
              <small>{{ item.blurb }}</small>
            </button>
          </div>
        </div>
        <div class="career-form__block">
          <p class="lede">{{ ui.t("home.difficulty") }}</p>
          <div class="league-pick">
            <button
              v-for="level in DIFFICULTIES"
              :key="level"
              type="button"
              class="league-chip"
              :class="{ 'is-selected': difficulty === level }"
              @click="difficulty = level"
            >
              <strong>{{ ui.t(`difficulty.${level}`) }}</strong>
              <small>{{ ui.t(`difficulty.${level}Note`) }}</small>
            </button>
          </div>
        </div>
        <div class="field">
          <label>{{ ui.t("home.searchClubs") }}</label>
          <input v-model="query" type="search" :placeholder="ui.t('home.searchPlaceholder')" />
        </div>
        <p class="lede">{{ ui.t("home.leagueAround", { name: league.name, size: league.size }) }}</p>
        <p class="lede home-equal-note">{{ ui.t("home.equalStartNote") }}</p>
        <div class="grid grid-2 club-pick">
          <button
            v-for="club in clubs"
            :key="club.id"
            type="button"
            class="club-chip"
            :class="{ 'is-selected': clubId === club.id }"
            @click="clubId = club.id"
          >
            <span class="swatch" :style="{ background: club.color }" />
            <span>
              <strong>{{ club.name }}</strong><br />
              <small class="lede" style="margin: 0">
                {{ ui.t("home.equalStart", { rep: startProfile.reputation, seats: startProfile.stadiumCapacity.toLocaleString() }) }}
              </small>
            </span>
          </button>
        </div>
        <p v-if="save.error" class="error">{{ save.error }}</p>
        <p>
          <button class="btn" type="button" :disabled="save.busy || !managerName.trim()" @click="start">
            {{ ui.t("home.sign") }}
          </button>
        </p>
      </div>
    </Modal>
  </section>
</template>
