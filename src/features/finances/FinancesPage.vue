<script setup lang="ts">
import { computed } from "vue";
import { useRouter } from "vue-router";
import ConsultantNotes from "../../components/ConsultantNotes.vue";
import DeskHead from "../../components/DeskHead.vue";
import { clubDefaults, financeHealth, nutritionMeta, staffWageBill, userWageBill, weeklySponsorIncome, type StaffAdvice } from "../../engine";
import { money } from "../../lib/format";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";

const save = useSaveStore();
const ui = useUiStore();
const router = useRouter();
const club = computed(() => (save.userClub ? clubDefaults(save.userClub) : null));
const wages = computed(() => (save.state ? userWageBill(save.state) : 0));
const staffPay = computed(() => (save.state ? staffWageBill(save.state) : 0));
const sponsors = computed(() => (save.state ? weeklySponsorIncome(save.state) : 0));
const kitchen = computed(() => nutritionMeta(club.value?.nutritionPlan, save.state ?? undefined).weeklyCost);
const weeklyNet = computed(() => sponsors.value - wages.value - kitchen.value);
const health = computed(() => (save.state ? financeHealth(save.state) : null));
const ledger = computed(() => save.state?.ledger ?? []);

const ledgerRows = computed(() => {
  let bal = club.value?.balance ?? 0;
  return ledger.value.map((row) => {
    const entry = {
      ...row,
      inflow: row.amount > 0 ? row.amount : 0,
      outflow: row.amount < 0 ? -row.amount : 0,
      balance: bal,
    };
    bal -= row.amount;
    return entry;
  });
});

const ledgerTotals = computed(() => {
  let inflow = 0;
  let outflow = 0;
  for (const row of ledger.value) {
    if (row.amount > 0) inflow += row.amount;
    else outflow += -row.amount;
  }
  return { inflow, outflow, net: inflow - outflow };
});

const books = computed(() => [
  { pos: "BAL", name: ui.t("cash.balanceName"), note: ui.t("cash.inBankNote"), ovr: money(club.value?.balance ?? 0), a: ui.t("cash.title"), b: ui.t("cash.now"), c: "—" },
  {
    pos: "NET",
    name: ui.t("cash.weeklyNet"),
    note: ui.t("cash.exGate"),
    ovr: money(weeklyNet.value),
    a: weeklyNet.value >= 0 ? ui.t("cash.surplus") : ui.t("cash.hole"),
    b: ui.t("cash.wagesKitchen"),
    c: ui.t("cash.sponsors"),
  },
  { pos: "WAG", name: ui.t("cash.wages"), note: ui.t("cash.totalBill"), ovr: money(wages.value), a: ui.t("cash.perWeek"), b: "auto", c: "Mon" },
  { pos: "STF", name: ui.t("cash.staff"), note: ui.t("cash.staffBill"), ovr: money(staffPay.value), a: ui.t("cash.perWeek"), b: "heads", c: "Mon" },
  { pos: "SPR", name: ui.t("cash.sponsors"), note: ui.t("cash.sponsorNote"), ovr: money(sponsors.value), a: ui.t("cash.perWeek"), b: "deals", c: "live" },
  {
    pos: "KIT",
    name: ui.t("cash.kitchen"),
    note: nutritionMeta(club.value?.nutritionPlan, save.state ?? undefined).label,
    ovr: kitchen.value ? money(kitchen.value) : ui.t("diet.free"),
    a: ui.t("cash.perWeek"),
    b: "diet",
    c: club.value?.nutritionPlan ?? "standard",
  },
]);

function kindPos(kind: string) {
  const map: Record<string, string> = {
    wage: "WAG",
    staff: "STF",
    ticket: "GAT",
    sponsor: "SPR",
    stadium: "STD",
    marketing: "PRM",
    nutrition: "KIT",
    transfer_in: "IN",
    transfer_out: "OUT",
    release: "CUT",
    loan: "LOA",
    merch: "SHT",
    prize: "PRZ",
    sponsor_bonus: "BON",
  };
  return map[kind] ?? kind.slice(0, 3).toUpperCase();
}

function kindLabel(kind: string) {
  const key = `cash.kind.${kind}`;
  const label = ui.t(key);
  return label === key ? kind.replace(/_/g, " ") : label;
}

async function followFinance(note: StaffAdvice) {
  if (note.action === "ticket" && note.suggestedTicketPrice != null) {
    await ui.commit({
      title: ui.t("confirm.followTitle"),
      body: ui.adviceText(note, "detail"),
      success: ui.t("toast.tickets"),
      fn: () => save.changeTicketPrice(note.suggestedTicketPrice!),
    });
    return;
  }
  if (note.action === "sponsor" || (note.action === "buy" && note.suggestedSlot)) {
    await ui.commit({
      title: ui.t("confirm.followTitle"),
      body: ui.adviceText(note, "detail"),
      success: ui.t("toast.followed"),
      fn: () => router.push({ name: "sponsorship" }),
    });
    return;
  }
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
  if (note.action === "save" && note.summaryKey === "advice.finance.kitchen") {
    await ui.commit({
      title: ui.t("confirm.followTitle"),
      body: ui.adviceText(note, "detail"),
      success: ui.t("toast.followed"),
      fn: () => router.push({ name: "nutrition" }),
    });
  }
}
</script>

<template>
  <section v-if="club && save.state">
    <DeskHead :title="ui.t('cash.title')" :lede="ui.t('cash.lede')">
      <template #stats>
        <div class="kpi">
          <span>{{ ui.t("cash.health") }}</span>
          <strong v-if="health" :class="health.grade === 'healthy' ? 'ok' : health.grade === 'crisis' ? 'error' : 'warn'">
            {{ ui.t(`cash.health.${health.grade}`) }}
          </strong>
          <small v-if="health">{{ ui.t("cash.runway", { n: health.weeks }) }}</small>
        </div>
        <div class="kpi">
          <span>{{ ui.t("office.balance") }}</span>
          <strong>{{ money(club.balance) }}</strong>
          <small>{{ ui.t("cash.inBank") }}</small>
        </div>
        <div class="kpi">
          <span>{{ ui.t("cash.weeklyNet") }}</span>
          <strong :class="weeklyNet >= 0 ? 'ok' : 'error'">{{ money(weeklyNet) }}</strong>
          <small>{{ ui.t("cash.exGate") }}</small>
        </div>
        <div class="kpi">
          <span>{{ ui.t("cash.wages") }}</span>
          <strong>{{ money(wages) }}</strong>
          <small>{{ ui.t("cash.perWeek") }}</small>
        </div>
      </template>
    </DeskHead>
    <ConsultantNotes desk="finance" @follow="followFinance" />
    <p v-if="save.error" class="error">{{ save.error }}</p>
    <h2 class="desk-section">{{ ui.t("cash.books") }}</h2>
    <div class="player-grid">
      <article v-for="row in books" :key="row.pos" class="player-card">
        <header class="player-card__top">
          <span class="player-card__pos">{{ row.pos }}</span>
          <div>
            <strong>{{ row.name }}</strong>
            <p>{{ row.note }}</p>
          </div>
        </header>
        <div class="player-card__ovr">
          <span>{{ ui.t("cash.now") }}</span>
          <strong :class="row.pos === 'NET' ? (weeklyNet >= 0 ? 'ok' : 'error') : undefined">{{ row.ovr }}</strong>
        </div>
        <dl class="player-card__meta">
          <div><dt>{{ ui.t("cash.kind") }}</dt><dd>{{ row.a }}</dd></div>
          <div><dt>{{ ui.t("cash.via") }}</dt><dd>{{ row.b }}</dd></div>
          <div><dt>{{ ui.t("cash.tag") }}</dt><dd>{{ row.c }}</dd></div>
        </dl>
      </article>
    </div>
    <h2 class="desk-section">{{ ui.t("cash.ledger") }}</h2>
    <p v-if="!ledger.length" class="lede">{{ ui.t("cash.empty") }}</p>
    <div v-else class="card ledger-table">
      <div class="ledger-table__kpis">
        <div class="kpi">
          <span>{{ ui.t("cash.inflow") }}</span>
          <strong class="ok">{{ money(ledgerTotals.inflow) }}</strong>
        </div>
        <div class="kpi">
          <span>{{ ui.t("cash.outflow") }}</span>
          <strong class="error">{{ money(ledgerTotals.outflow) }}</strong>
        </div>
        <div class="kpi">
          <span>{{ ui.t("cash.net") }}</span>
          <strong :class="ledgerTotals.net >= 0 ? 'ok' : 'error'">{{ money(ledgerTotals.net) }}</strong>
        </div>
      </div>
      <table class="table table--ledger">
        <thead>
          <tr>
            <th>{{ ui.t("cash.colDay") }}</th>
            <th>{{ ui.t("cash.colAccount") }}</th>
            <th>{{ ui.t("cash.colMemo") }}</th>
            <th class="num">{{ ui.t("cash.colIn") }}</th>
            <th class="num">{{ ui.t("cash.colOut") }}</th>
            <th class="num">{{ ui.t("cash.colBalance") }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in ledgerRows" :key="row.id">
            <td class="ledger-table__day">D{{ row.day }}</td>
            <td>
              <span class="ledger-table__account">
                <span class="player-card__pos">{{ kindPos(row.kind) }}</span>
                {{ kindLabel(row.kind) }}
              </span>
            </td>
            <td class="ledger-table__memo">{{ row.note }}</td>
            <td class="num">
              <span v-if="row.inflow" class="ok">{{ money(row.inflow) }}</span>
              <span v-else class="ledger-table__dash">—</span>
            </td>
            <td class="num">
              <span v-if="row.outflow" class="error">{{ money(row.outflow) }}</span>
              <span v-else class="ledger-table__dash">—</span>
            </td>
            <td class="num">{{ money(row.balance) }}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th colspan="3">{{ ui.t("cash.totals") }}</th>
            <th class="num ok">{{ money(ledgerTotals.inflow) }}</th>
            <th class="num error">{{ money(ledgerTotals.outflow) }}</th>
            <th class="num">{{ money(club.balance) }}</th>
          </tr>
        </tfoot>
      </table>
    </div>
  </section>
</template>
