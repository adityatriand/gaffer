<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router";
import AssistantBriefModal from "./components/AssistantBriefModal.vue";
import InboxModal from "./components/InboxModal.vue";
import DayBriefingModal from "./components/DayBriefingModal.vue";
import ConfirmDialog from "./components/ConfirmDialog.vue";
import LanguageSwitch from "./components/LanguageSwitch.vue";
import UpdateButton from "./components/UpdateButton.vue";
import ThemeSwitch from "./components/ThemeSwitch.vue";
import { NAV, groupFor } from "./navigation";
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
const settingsOpen = ref(false);

const activeGroup = computed(() => groupFor(route.path));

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
  void ui.loadTheme();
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
      <RouterLink class="rail__logo" to="/" title="Gaffer"><img src="/logo.svg" alt="Gaffer" /></RouterLink>
      <nav class="rail__nav">
        <RouterLink
          v-for="group in NAV"
          :key="group.id"
          :to="group.pages[0].path"
          :title="ui.t(group.label)"
          :class="{ 'is-active': activeGroup?.id === group.id, 'rail--alert': group.id === 'pitch' && save.matchDay && !save.liveMatch }"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" :d="group.icon" /></svg>
          <span>{{ ui.t(group.label) }}</span>
        </RouterLink>
      </nav>
      <button class="rail__exit" type="button" :title="ui.t('settings.title')" @click="settingsOpen = !settingsOpen">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.8 7.8 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.5h-4L10.7 6a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.8 7.8 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.3 2.5h4l.3-2.5a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4ZM12 15.5A3.5 3.5 0 1 1 15.5 12 3.5 3.5 0 0 1 12 15.5Z"/></svg>
        <span>{{ ui.t("settings.title") }}</span>
      </button>
      <button
        class="rail__exit"
        :title="ui.t('rail.exit')"
        :disabled="matchLock"
        @click="leaveSave"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 17v-3H3v-4h7V7l7 5-7 5Zm9-14H5a2 2 0 0 0-2 2v4h2V5h14v14H5v-4H3v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Z"/></svg>
        <span>{{ ui.t("rail.exit") }}</span>
      </button>
      <div v-if="settingsOpen" class="rail__settings card">
        <ThemeSwitch />
        <LanguageSwitch />
      </div>
    </aside>

    <div class="workspace">
      <header v-if="inSave && save.userClub && save.state" class="topbar">
        <div class="topbar__area">
          <h1 class="topbar__title">{{ activeGroup ? ui.t(activeGroup.label) : "" }}</h1>
          <nav v-if="activeGroup && activeGroup.pages.length > 1" class="subtabs">
            <RouterLink v-for="page in activeGroup.pages" :key="page.path" :to="page.path">{{ ui.t(page.label) }}</RouterLink>
          </nav>
        </div>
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
        </div>
      </header>
      <header v-else class="topbar topbar--lobby">
        <strong class="topbar__wordmark">Gaffer</strong>
        <div class="topbar__meta">
          <UpdateButton v-if="desktop" />
          <ThemeSwitch />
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
