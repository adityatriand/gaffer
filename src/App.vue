<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router";
import AssistantBriefModal from "./components/AssistantBriefModal.vue";
import InboxModal from "./components/InboxModal.vue";
import DayBriefingModal from "./components/DayBriefingModal.vue";
import ConfirmDialog from "./components/ConfirmDialog.vue";
import LanguageSwitch from "./components/LanguageSwitch.vue";
import UpdateButton from "./components/UpdateButton.vue";
import ToastHost from "./components/ToastHost.vue";
import SplashScreen from "./components/SplashScreen.vue";
import { assistantBrief, pendingProposals } from "./engine";
import { isHome } from "./engine/calendar";
import { isTauri } from "./lib/tauri";
import { useSaveStore } from "./store/saveStore";
import { useUiStore } from "./store/uiStore";

const desktop = isTauri();
const route = useRoute();
const router = useRouter();
const save = useSaveStore();
const ui = useUiStore();
const assistantOpen = ref(false);
const inboxOpen = ref(false);

const matchLock = computed(() => Boolean(save.liveMatch));
const inSave = computed(() => Boolean(save.state) && route.name !== "home");
const briefCount = computed(() => (save.state ? assistantBrief(save.state).length : 0));
const inboxCount = computed(() => (save.state ? pendingProposals(save.state).length : 0));

const nextHint = computed(() => {
  if (!save.state || !save.upcoming) return "";
  const venue = isHome(save.state, save.upcoming) ? ui.t("office.home") : ui.t("office.away");
  return `${venue} vs ${save.opponentName()}`;
});

const kickOffLabel = computed(() =>
  nextHint.value ? ui.t("office.kickOffVs", { fixture: nextHint.value }) : ui.t("office.kickOff"),
);

onMounted(() => {
  void ui.loadLocale();
  if (desktop) void save.refreshSaves();
});

async function leaveSave() {
  const ok = await ui.commit({
    title: ui.t("confirm.leaveTitle"),
    body: ui.t("confirm.leaveBody"),
    danger: true,
    confirmLabel: ui.t("rail.exit"),
    success: ui.t("toast.left"),
    fn: () => {
      save.close();
    },
  });
  if (ok) await router.push("/");
}

async function advance() {
  let result: "ok" | "needs_match" | "season_over" | undefined;
  const ok = await ui.commit({
    title: ui.t("confirm.advanceTitle"),
    body: ui.t("confirm.body"),
    success: ui.t("toast.advanced"),
    fn: async () => {
      result = await save.stepDay();
    },
  });
  if (ok && result === "needs_match") await router.push("/match");
}

async function nextSeason() {
  await ui.commit({
    title: ui.t("confirm.seasonTitle"),
    body: ui.t("confirm.body"),
    success: ui.t("toast.season"),
    fn: () => save.rollSeason(),
  });
}
</script>

<template>
  <div v-if="!desktop" class="gate">
    <article class="card gate__card">
      <p class="gate__mark">Gaffer</p>
      <h1 class="page-title">{{ ui.t("gate.title") }}</h1>
      <p class="lede">
        {{ ui.t("gate.body") }}
      </p>
      <code class="gate__cmd">cd explores/gaffer && npm run dev:app</code>
    </article>
  </div>

  <div v-else class="app-shell" :class="{ 'app-shell--game': inSave, 'app-shell--lobby': !inSave }">
    <aside v-if="inSave" class="rail" :class="{ 'rail--locked': matchLock }">
      <RouterLink class="rail__logo" to="/" title="Gaffer">G</RouterLink>
      <nav class="rail__nav">
        <div class="rail__group">
          <p class="rail__label">{{ ui.t("rail.sec.office") }}</p>
          <RouterLink to="/office" :title="ui.t('rail.home')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 4 3 12h3v8h5v-5h2v5h5v-8h3z"/></svg>
            <span>{{ ui.t("rail.home") }}</span>
          </RouterLink>
        </div>

        <div class="rail__group">
          <p class="rail__label">{{ ui.t("rail.sec.pitch") }}</p>
          <RouterLink to="/squad" :title="ui.t('rail.squad')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm0 2c-4 0-8 2-8 5v1h16v-1c0-3-4-5-8-5Z"/></svg>
            <span>{{ ui.t("rail.squad") }}</span>
          </RouterLink>
          <RouterLink to="/tactics" :title="ui.t('rail.tactics')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 4h16v4H4zm0 6h10v4H4zm0 6h16v4H4z"/></svg>
            <span>{{ ui.t("rail.tactics") }}</span>
          </RouterLink>
          <RouterLink to="/match" :title="ui.t('rail.match')" :class="{ 'rail--alert': save.matchDay && !save.liveMatch }">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm1 15h-2v-2h2Zm0-4h-2V7h2Z"/></svg>
            <span>{{ ui.t("rail.match") }}</span>
          </RouterLink>
          <RouterLink to="/history" :title="ui.t('rail.hist')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 4a8 8 0 1 1-8 8h2a6 6 0 1 0 6-6V4Zm-1 3h2v5l3 2-1 1.7L11 12Z"/></svg>
            <span>{{ ui.t("rail.hist") }}</span>
          </RouterLink>
        </div>

        <div class="rail__group">
          <p class="rail__label">{{ ui.t("rail.sec.comp") }}</p>
          <RouterLink to="/league" :title="ui.t('rail.league')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 4h14v2H5zm0 4h14v2H5zm0 4h9v2H5zm0 4h14v2H5z"/></svg>
            <span>{{ ui.t("rail.league") }}</span>
          </RouterLink>
          <RouterLink to="/cups" :title="ui.t('rail.cups')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 3h14l1 5-8 13L4 8l1-5Zm7 3.5L8.2 8h7.6L12 6.5ZM6.5 10l5.5 9.2L17.5 10H6.5Z"/></svg>
            <span>{{ ui.t("rail.cups") }}</span>
          </RouterLink>
        </div>

        <div class="rail__group">
          <p class="rail__label">{{ ui.t("rail.sec.market") }}</p>
          <RouterLink to="/staff" :title="ui.t('rail.staff')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm-6 9v-1c0-2.5 3.1-4 6-4s6 1.5 6 4v1H6Zm10-9a3 3 0 1 0-3-3 3 3 0 0 0 3 3Zm2.5 9c0-1.7-1.2-3.1-3-3.7 2.2.3 4.5 1.4 4.5 3.7v1h-1.5Z"/></svg>
            <span>{{ ui.t("rail.staff") }}</span>
          </RouterLink>
          <RouterLink to="/transfers" :title="ui.t('rail.xfer')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 7h10v2H7zm-2 4h14v2H5zm2 4h10v2H7z"/></svg>
            <span>{{ ui.t("rail.xfer") }}</span>
          </RouterLink>
        </div>

        <div class="rail__group">
          <p class="rail__label">{{ ui.t("rail.sec.club") }}</p>
          <RouterLink to="/stadium" :title="ui.t('rail.ground')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 18V8l9-4 9 4v10h-5v-5H8v5Z"/></svg>
            <span>{{ ui.t("rail.ground") }}</span>
          </RouterLink>
          <RouterLink to="/finances" :title="ui.t('rail.cash')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm1 14h-2v-1.2A3.5 3.5 0 0 1 8 12h2a1.5 1.5 0 0 0 1.5 1.5H13A1.5 1.5 0 0 0 13 10h-1V8h1a1.5 1.5 0 0 1 0 3h-1v2h1a3.5 3.5 0 0 1-3 3.3V16Z"/></svg>
            <span>{{ ui.t("rail.cash") }}</span>
          </RouterLink>
          <RouterLink to="/sponsorship" :title="ui.t('rail.sponsor')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 6h16v3H4zm0 5h10v3H4zm0 5h16v3H4z"/></svg>
            <span>{{ ui.t("rail.sponsor") }}</span>
          </RouterLink>
          <RouterLink to="/marketing" :title="ui.t('rail.promo')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 10v4h4l6 4V6L8 10Zm14 1a3 3 0 0 1 0 2v-2Z"/></svg>
            <span>{{ ui.t("rail.promo") }}</span>
          </RouterLink>
          <RouterLink to="/nutrition" :title="ui.t('rail.diet')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3c4 4 7 7.5 7 11a7 7 0 0 1-14 0c0-3.5 3-7 7-11Z"/></svg>
            <span>{{ ui.t("rail.diet") }}</span>
          </RouterLink>
        </div>
      </nav>
      <button
        class="rail__exit"
        :title="ui.t('rail.exit')"
        :disabled="matchLock"
        @click="leaveSave"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 17v-3H3v-4h7V7l7 5-7 5Zm9-14H5a2 2 0 0 0-2 2v4h2V5h14v14H5v-4H3v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Z"/></svg>
        <span>{{ ui.t("rail.exit") }}</span>
      </button>
    </aside>

    <div class="workspace">
      <header v-if="inSave && save.userClub && save.state" class="topbar">
        <div class="topbar__club">
          <span class="swatch" :style="{ background: save.userClub.color }" />
          <div>
            <strong>{{ save.userClub.name }}</strong>
            <p>{{ save.state.managerName }}</p>
          </div>
        </div>
        <div class="topbar__meta">
          <button
            v-if="save.matchDay && !save.liveMatch"
            class="btn topbar__advance"
            type="button"
            @click="router.push('/match')"
          >
            {{ kickOffLabel }}
          </button>
          <button
            v-else-if="!save.finished"
            class="btn topbar__advance"
            type="button"
            :disabled="save.busy || matchLock"
            @click="advance"
          >
            {{ ui.t("office.advance") }}
          </button>
          <button
            v-if="save.finished"
            class="btn topbar__advance"
            type="button"
            :disabled="save.busy"
            @click="nextSeason"
          >
            {{ ui.t("office.nextSeason") }}
          </button>
          <button
            class="topbar__info"
            type="button"
            :title="ui.t('office.inbox')"
            :aria-label="ui.t('office.inbox')"
            @click="inboxOpen = true"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm0 2v.2l8 5 8-5V8H4Zm0 2.5V18h16v-7.5l-8 5-8-5Z"
              />
            </svg>
            <em v-if="inboxCount" class="topbar__info-dot">{{ inboxCount > 9 ? "9+" : inboxCount }}</em>
          </button>
          <button
            class="topbar__info"
            type="button"
            :title="ui.t('assistant.title')"
            :aria-label="ui.t('assistant.title')"
            @click="assistantOpen = true"
          >
            <span>i</span>
            <em v-if="briefCount" class="topbar__info-dot">{{ briefCount > 9 ? "9+" : briefCount }}</em>
          </button>
          <LanguageSwitch />
        </div>
      </header>
      <header v-else class="topbar topbar--lobby">
        <strong class="topbar__wordmark">Gaffer</strong>
        <div class="topbar__meta">
          <UpdateButton v-if="desktop" />
          <LanguageSwitch />
        </div>
      </header>
      <main class="workspace__main">
        <RouterView />
      </main>
    </div>
    <InboxModal :open="inboxOpen" @close="inboxOpen = false" />
    <AssistantBriefModal :open="assistantOpen" @close="assistantOpen = false" />
    <DayBriefingModal />
    <ConfirmDialog />
    <ToastHost />
    <SplashScreen />
  </div>
</template>
