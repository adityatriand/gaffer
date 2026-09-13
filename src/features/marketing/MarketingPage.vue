<script setup lang="ts">
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import ComboBox from "../../components/ComboBox.vue";
import ConsultantNotes from "../../components/ConsultantNotes.vue";
import DeskHead from "../../components/DeskHead.vue";
import ProposalPanel from "../../components/ProposalPanel.vue";
import {
  adviseProposal,
  clubDefaults,
  incomingOffers,
  livePromoCatalog,
  merchBoard,
  merchSeasonTotal,
  pendingProposals,
  promoConsultantNotes,
  shirtLabel,
  type StaffAdvice,
} from "../../engine";
import { money } from "../../lib/format";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";

const save = useSaveStore();
const ui = useUiStore();
const router = useRouter();
const club = computed(() => (save.userClub ? clubDefaults(save.userClub) : null));
const offers = computed(() => (save.state ? incomingOffers(save.state, "marketing") : []));
const fileOpen = computed(() =>
  save.state ? pendingProposals(save.state).some((p) => p.kind === "marketing") : false,
);
const shop = computed(() => (save.state ? merchBoard(save.state) : []));
const shopTotal = computed(() => (save.state ? merchSeasonTotal(save.state) : { units: 0, income: 0 }));
const askById = ref<Record<string, string>>({});

function listedCost(p: (typeof offers.value)[number]) {
  return p.status === "counter" ? (p.counterCost ?? p.cost ?? 0) : (p.cost ?? 0);
}

const campaigns = computed(() => (save.state ? livePromoCatalog(save.state) : []));

function campaignName(id?: string) {
  return campaigns.value.find((c) => c.id === id)?.name ?? id ?? "Agency";
}

function inboundAskOptions(p: (typeof offers.value)[number]) {
  const base = listedCost(p);
  return [1, 0.92, 0.85, 0.75, 0.65].map((m) => {
    const n = Math.round(base * m);
    return {
      value: String(n),
      label: `${money(n)}${m === 1 ? " · their fee" : m <= 0.75 ? " · hard cut" : " · shave"}`,
    };
  });
}

function tipFor(id: string) {
  const offer = offers.value.find((p) => p.id === id);
  if (!save.state || !offer) return null;
  return adviseProposal(save.state, offer);
}

async function accept(id: string) {
  const note = tipFor(id);
  await ui.commit({
    title: ui.t("confirm.acceptTitle"),
    body: note ? ui.adviceText(note, "detail") : ui.t("confirm.body"),
    success: ui.t("toast.accepted"),
    fn: () => save.acceptOffer(id),
  });
}

async function reject(id: string) {
  const note = tipFor(id);
  await ui.commit({
    title: ui.t("confirm.rejectTitle"),
    body: note ? ui.adviceText(note, "detail") : ui.t("confirm.rejectBody"),
    danger: true,
    success: ui.t("toast.rejected"),
    fn: () => save.declineOffer(id),
  });
}

async function recut(id: string) {
  const offer = offers.value.find((p) => p.id === id);
  if (!offer) return;
  const note = tipFor(id);
  const want = Number(askById.value[id] || note?.suggestedCost || listedCost(offer));
  if (want >= listedCost(offer)) {
    await accept(id);
    return;
  }
  await ui.commit({
    title: ui.t("confirm.pitchTitle"),
    body: note ? ui.adviceText(note, "detail") : ui.t("confirm.body"),
    success: ui.t("toast.pitched"),
    fn: () => save.renegotiateOffer(id, { cost: want }),
  });
}

async function followPromo(note: StaffAdvice) {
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
  const id = note.suggestedProposalId;
  if (note.action === "hold") return;
  if (note.action === "promo" && note.suggestedCampaignId) {
    await ui.commit({
      title: ui.t("confirm.followTitle"),
      body: ui.adviceText(note, "detail"),
      success: ui.t("toast.pitched"),
      fn: () => save.proposeCampaign(note.suggestedCampaignId!),
    });
    return;
  }
  if (!id) return;
  if (note.action === "approve") {
    await accept(id);
    return;
  }
  if (note.action === "reject") {
    await reject(id);
    return;
  }
  if (note.action === "renegotiate" && note.suggestedCost != null) {
    askById.value = { ...askById.value, [id]: String(note.suggestedCost) };
    await recut(id);
  }
}

async function pitch(id: string) {
  const note = save.state
    ? promoConsultantNotes(save.state).find((n) => n.suggestedCampaignId === id) ??
      promoConsultantNotes(save.state).find((n) => n.action === "hold")
    : null;
  await ui.commit({
    title: ui.t("confirm.pitchTitle"),
    body: note ? ui.adviceText(note, "detail") : ui.t("confirm.body"),
    success: ui.t("toast.pitched"),
    fn: () => save.proposeCampaign(id),
  });
}
</script>

<template>
  <section v-if="club">
    <DeskHead :title="ui.t('promo.title')" :lede="ui.t('promo.lede')">
      <template #stats>
        <div class="kpi">
          <span>{{ ui.t("promo.campaign") }}</span>
          <strong v-if="club.marketingBoostDays">+{{ club.marketingBoostPct }}%</strong>
          <strong v-else>{{ ui.t("common.idle") }}</strong>
          <small v-if="club.marketingBoostDays">{{ ui.t("promo.daysLeft", { n: club.marketingBoostDays }) }}</small>
          <small v-else>{{ ui.t("promo.noBoost") }}</small>
        </div>
        <div class="kpi">
          <span>{{ ui.t("promo.shop") }}</span>
          <strong>{{ money(shopTotal.income) }}</strong>
          <small>{{ ui.t("promo.shirtsSold", { n: shopTotal.units }) }}</small>
        </div>
        <div class="kpi">
          <span>{{ ui.t("promo.inbox") }}</span>
          <strong>{{ offers.length }}</strong>
          <small>{{ ui.t("promo.inboundN") }}</small>
        </div>
      </template>
    </DeskHead>
    <ConsultantNotes desk="marketing" pack="promo" @follow="followPromo" />
    <p v-if="save.error" class="error">{{ save.error }}</p>
    <h2 class="desk-section">{{ ui.t("promo.shopBoard") }}</h2>
    <p v-if="!shopTotal.units" class="lede">{{ ui.t("promo.shopEmpty") }}</p>
    <div v-else class="card ledger-table">
      <table class="table table--ledger">
        <thead>
          <tr>
            <th>{{ ui.t("promo.colShirt") }}</th>
            <th>{{ ui.t("promo.colPlayer") }}</th>
            <th>{{ ui.t("xfer.position") }}</th>
            <th class="num">{{ ui.t("promo.colSold") }}</th>
            <th class="num">{{ ui.t("promo.colTake") }}</th>
            <th class="num">{{ ui.t("cash.wages") }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in shop" :key="row.playerId">
            <td class="ledger-table__day">{{ row.shirtNumber ? shirtLabel({ shirtNumber: row.shirtNumber }) : "—" }}</td>
            <td>
              <strong>{{ row.name }}</strong>
              <span v-if="row.starter" class="badge" style="margin-left: 0.4rem">XI</span>
            </td>
            <td>{{ row.position }}</td>
            <td class="num">{{ row.units.toLocaleString() }}</td>
            <td class="num ok">{{ row.income ? money(row.income) : "—" }}</td>
            <td class="num">{{ money(row.wage) }}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th colspan="3">{{ ui.t("cash.totals") }}</th>
            <th class="num">{{ shopTotal.units.toLocaleString() }}</th>
            <th class="num ok">{{ money(shopTotal.income) }}</th>
            <th></th>
          </tr>
        </tfoot>
      </table>
    </div>
    <ProposalPanel kind="marketing" :incoming="false" />
    <h2 class="desk-section">{{ ui.t("promo.inbound") }}</h2>
    <p v-if="!offers.length" class="lede">{{ ui.t("promo.inboundEmpty") }}</p>
    <div v-else class="player-grid">
      <article
        v-for="o in offers"
        :key="o.id"
        class="player-card"
        :class="{ 'player-card--xi': o.status === 'counter' }"
      >
        <header class="player-card__top">
          <span class="player-card__pos">IN</span>
          <div>
            <strong>{{ campaignName(o.campaignId) }}</strong>
            <p>{{ o.note }}</p>
          </div>
          <span class="badge" :class="o.status">{{ o.status }}</span>
        </header>
        <div class="player-card__ovr">
          <span>{{ o.status === "counter" ? ui.t("sponsor.floor") : ui.t("promo.fee") }}</span>
          <strong>{{ money(listedCost(o)) }}</strong>
          <em>+{{ o.boostPct ?? 0 }}% · D{{ o.resolveOnDay }}</em>
        </div>
        <ComboBox
          :model-value="askById[o.id] || String(listedCost(o))"
          :options="inboundAskOptions(o)"
          :label="ui.t('promo.recut')"
          :searchable="false"
          @update:model-value="(v) => (askById = { ...askById, [o.id]: v })"
        />
        <div class="xfer-card-actions">
          <button class="btn" type="button" :disabled="save.busy" @click="accept(o.id)">{{ ui.t("common.accept") }}</button>
          <button class="btn secondary" type="button" :disabled="save.busy" @click="recut(o.id)">{{ ui.t("sponsor.reneg") }}</button>
          <button class="btn secondary" type="button" :disabled="save.busy" @click="reject(o.id)">{{ ui.t("common.reject") }}</button>
        </div>
      </article>
    </div>
    <h2 class="desk-section">{{ ui.t("promo.pitch") }}</h2>
    <div class="player-grid">
      <article v-for="c in campaigns" :key="c.id" class="player-card">
        <header class="player-card__top">
          <span class="player-card__pos">AD</span>
          <div>
            <strong>{{ c.name }}</strong>
            <p>{{ c.days }}-day slot</p>
          </div>
        </header>
        <div class="player-card__ovr">
          <span>{{ ui.t("promo.cost") }}</span>
          <strong>{{ Math.round(c.cost / 1000) }}k</strong>
          <em>{{ money(c.cost) }}</em>
        </div>
        <dl class="player-card__meta">
          <div><dt>{{ ui.t("promo.fill") }}</dt><dd>+{{ c.boostPct }}%</dd></div>
          <div><dt>{{ ui.t("promo.rep") }}</dt><dd>+{{ c.rep }}</dd></div>
          <div><dt>{{ ui.t("promo.days") }}</dt><dd>{{ c.days }}</dd></div>
        </dl>
        <button class="btn" type="button" :disabled="save.busy || fileOpen" @click="pitch(c.id)">
          {{ fileOpen ? ui.t("promo.fileOpen") : ui.t("promo.pitchBtn") }}
        </button>
      </article>
    </div>
  </section>
</template>
