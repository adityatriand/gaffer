<script setup lang="ts">
import { RouterLink } from "vue-router";
import Modal from "./Modal.vue";
import { useSaveStore } from "../store/saveStore";
import { useUiStore } from "../store/uiStore";
import type { BriefingLine } from "../engine";

const save = useSaveStore();
const ui = useUiStore();

function go() {
  save.dismissBriefing();
}

function deskLabel(desk: BriefingLine["desk"]) {
  return ui.t(`briefing.desk.${desk}`);
}
</script>

<template>
  <Modal
    :open="Boolean(save.briefing)"
    :title="save.briefing ? ui.t('briefing.title', { day: save.briefing.day }) : ui.t('briefing.fallback')"
    @close="go"
  >
    <div v-if="save.briefing" class="briefing">
      <section>
        <p class="desk-head__kicker">{{ ui.t("briefing.happened") }}</p>
        <ul class="briefing__list">
          <li v-for="(row, i) in save.briefing.happened" :key="'h' + i">
            <RouterLink :to="row.route" @click="go">
              <span class="player-card__pos">{{ deskLabel(row.desk) }}</span>
              <div>
                <strong>{{ row.title }}</strong>
                <p>{{ row.body }}</p>
              </div>
            </RouterLink>
          </li>
        </ul>
      </section>
      <section>
        <p class="desk-head__kicker">{{ ui.t("briefing.todo") }}</p>
        <p v-if="!save.briefing.todos.length" class="lede">{{ ui.t("briefing.todoEmpty") }}</p>
        <ul v-else class="briefing__list">
          <li v-for="(row, i) in save.briefing.todos" :key="'t' + i">
            <RouterLink :to="row.route" @click="go">
              <span class="player-card__pos">{{ deskLabel(row.desk) }}</span>
              <div>
                <strong>{{ row.title }}</strong>
                <p>{{ row.body }}</p>
              </div>
            </RouterLink>
          </li>
        </ul>
      </section>
      <section>
        <p class="desk-head__kicker">{{ ui.t("briefing.news") }}</p>
        <p v-if="!save.briefing.news.length" class="lede">{{ ui.t("briefing.newsEmpty") }}</p>
        <ul v-else class="briefing__list">
          <li v-for="(row, i) in save.briefing.news" :key="'n' + i">
            <RouterLink :to="row.route" @click="go">
              <span class="player-card__pos">{{ deskLabel(row.desk) }}</span>
              <div>
                <strong>{{ row.title }}</strong>
                <p>{{ row.body }}</p>
              </div>
            </RouterLink>
          </li>
        </ul>
      </section>
      <p class="briefing__ok">
        <button class="btn" type="button" @click="go">{{ ui.t("briefing.gotIt") }}</button>
      </p>
    </div>
  </Modal>
</template>
