<script setup lang="ts">
import { computed, ref } from "vue";
import DeskHead from "../../components/DeskHead.vue";
import FigureScene from "../../components/three/FigureScene.vue";
import { useNight } from "../../three/useNight";
import { hiredOf, STAFF_DESKS, STAFF_MARKET_PER_DESK, staffWageBill, type StaffDesk } from "../../engine";
import { money } from "../../lib/format";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";

const save = useSaveStore();
const ui = useUiStore();
const activeDesk = ref<StaffDesk>("assistant");
const night = useNight();

function seedOf(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

const hiredCount = computed(() => (save.state ? save.state.staff?.length ?? 0 : 0));
const bill = computed(() => (save.state ? staffWageBill(save.state) : 0));

const desks = computed(() => {
  if (!save.state) return [];
  return STAFF_DESKS.map((desk) => {
    const head = hiredOf(save.state!, desk);
    const market = (save.state!.staffMarket ?? [])
      .filter((c) => c.desk === desk)
      .slice()
      .sort((a, b) => a.wage - b.wage);
    return { desk, head, market };
  });
});

const selected = computed(() => desks.value.find((d) => d.desk === activeDesk.value) ?? desks.value[0]);

async function hire(id: string) {
  await ui.commit({
    title: ui.t("confirm.hireTitle"),
    body: ui.t("confirm.hireBody"),
    success: ui.t("toast.hired"),
    fn: () => save.hireHead(id),
  });
}

async function fire(desk: StaffDesk) {
  await ui.commit({
    title: ui.t("confirm.fireTitle"),
    body: ui.t("confirm.fireBody"),
    danger: true,
    success: ui.t("toast.fired"),
    fn: () => save.fireHead(desk),
  });
}
</script>

<template>
  <section v-if="save.state && selected" class="staff-page">
    <DeskHead :title="ui.t('staffPage.title')" :lede="ui.t('staffPage.lede')">
      <template #stats>
        <div class="kpi">
          <span>{{ ui.t("staffPage.heads") }}</span>
          <strong>{{ hiredCount }}/{{ STAFF_DESKS.length }}</strong>
        </div>
        <div class="kpi">
          <span>{{ ui.t("staffPage.bill") }}</span>
          <strong>{{ money(bill) }}</strong>
          <small>{{ ui.t("cash.perWeek") }}</small>
        </div>
        <div class="kpi">
          <span>{{ ui.t("staffPage.marketPool") }}</span>
          <strong>{{ STAFF_MARKET_PER_DESK }}</strong>
          <small>{{ ui.t("staffPage.perDeskDay") }}</small>
        </div>
      </template>
    </DeskHead>
    <p v-if="save.error" class="error">{{ save.error }}</p>

    <div class="staff-layout">
      <aside class="staff-roster" aria-label="Departments">
        <button
          v-for="row in desks"
          :key="row.desk"
          type="button"
          class="staff-roster__item"
          :class="{ 'is-active': row.desk === selected.desk }"
          @click="activeDesk = row.desk"
        >
          <span class="staff-roster__role">{{ ui.t(`staff.role.${row.desk}`) }}</span>
          <strong>{{ row.head?.name ?? ui.t("staffPage.vacant") }}</strong>
          <span class="staff-roster__meta">
            <template v-if="row.head">{{ money(row.head.wage ?? 0) }}/wk</template>
            <template v-else>{{ ui.t("staffPage.hireHint") }}</template>
          </span>
        </button>
      </aside>

      <article class="card staff-panel">
        <div v-if="selected.head" class="staff-panel__figure">
          <FigureScene
            :look="{ shirt: save.userClub?.color ?? '#1f9d55', role: selected.desk === 'assistant' || selected.desk === 'match' ? 'coach' : 'staff' }"
            :seed="seedOf(selected.head.id)"
            :night="night"
          />
        </div>
        <header class="staff-panel__head">
          <div>
            <p class="desk-head__kicker">{{ ui.t(`staff.role.${selected.desk}`) }}</p>
            <h2>{{ selected.head?.name ?? ui.t("staffPage.vacant") }}</h2>
            <p v-if="selected.head" class="lede">
              {{ ui.t("staffPage.wage") }} {{ money(selected.head.wage ?? 0) }}
              · {{ ui.t("staffPage.hiredDay", { day: selected.head.hiredDay ?? 1 }) }}
            </p>
            <p v-else class="lede">{{ ui.t("staffPage.noAdvice") }}</p>
          </div>
          <button
            v-if="selected.head && selected.desk !== 'assistant'"
            class="btn secondary"
            type="button"
            :disabled="save.busy"
            @click="fire(selected.desk)"
          >
            {{ ui.t("staffPage.fire") }}
          </button>
          <p v-else-if="selected.desk === 'assistant'" class="lede staff-panel__note">
            {{ ui.t("staffPage.keepAssistant") }}
          </p>
        </header>

        <div class="staff-panel__market">
          <div class="card__row">
            <h3>{{ ui.t("staffPage.market") }}</h3>
            <span class="badge pending">{{ ui.t("staffPage.marketCount", { n: selected.market.length }) }}</span>
          </div>
          <p class="lede">{{ ui.t("staffPage.marketLede") }}</p>
          <div v-if="selected.market.length" class="staff-cands">
            <div v-for="cand in selected.market" :key="cand.id" class="staff-cand">
              <div>
                <strong>{{ cand.name }}</strong>
                <p class="lede">{{ money(cand.wage) }}/wk</p>
              </div>
              <button class="btn" type="button" :disabled="save.busy" @click="hire(cand.id)">
                {{ selected.head ? ui.t("staffPage.replace") : ui.t("staffPage.hire") }}
              </button>
            </div>
          </div>
          <p v-else class="lede">{{ ui.t("staffPage.marketEmpty") }}</p>
        </div>
      </article>
    </div>
  </section>
</template>
