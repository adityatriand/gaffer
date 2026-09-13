<script setup lang="ts">
import { computed, ref } from "vue";
import ComboBox from "../../components/ComboBox.vue";
import ConsultantNotes from "../../components/ConsultantNotes.vue";
import DeskHead from "../../components/DeskHead.vue";
import ProposalPanel from "../../components/ProposalPanel.vue";
import {
  activeSponsors,
  adviseProposal,
  clubDefaults,
  dealSlot,
  firstOpenSlot,
  incomingOffers,
  listedWeeklyForSlot,
  liveSponsorMarket,
  offerSlot,
  openSlots,
  pendingProposals,
  sectorCap,
  sectorIsFull,
  sponsorInventoryMax,
  dealsOnSector,
  dealSector,
  weeklySponsorIncome,
  type SponsorSlot,
  type StaffAdvice,
} from "../../engine";
import { money } from "../../lib/format";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";

const save = useSaveStore();
const ui = useUiStore();
const club = computed(() => (save.userClub ? clubDefaults(save.userClub) : null));
const deals = computed(() => (save.state ? activeSponsors(save.state) : []));
const weekly = computed(() => (save.state ? weeklySponsorIncome(save.state) : 0));
const offers = computed(() => (save.state ? incomingOffers(save.state, "sponsor") : []));
const market = computed(() => (save.state ? liveSponsorMarket(save.state) : []));
const taken = computed(() => new Set(deals.value.map((d) => d.name)));
const fileOpen = computed(() =>
  save.state ? pendingProposals(save.state).some((p) => p.kind === "sponsor") : false,
);
const askById = ref<Record<string, string>>({});
const pitchKey = ref("");
const weeklyAsk = ref("");
const pitchSlot = ref<SponsorSlot>("banner");
const inventoryMax = computed(() => sponsorInventoryMax());

const slotOptions = computed(() => {
  if (!save.state) return [];
  return openSlots(save.state).map((slot) => ({
    value: slot,
    label: ui.t(`sponsor.slot.${slot}`),
  }));
});

function listedWeekly(p: (typeof offers.value)[number]) {
  return p.status === "counter" ? (p.counterWeekly ?? p.weeklyIncome ?? 0) : (p.weeklyIncome ?? 0);
}

function sectorLine(sector: string) {
  if (!save.state || !sector) return "—";
  return `${dealsOnSector(save.state, sector).length}/${sectorCap(sector)}`;
}

function sectorBlocked(sector: string) {
  return save.state ? sectorIsFull(save.state, sector) : false;
}

function inboundAskOptions(p: (typeof offers.value)[number]) {
  const base = listedWeekly(p);
  return [1, 1.08, 1.15, 1.25, 1.4].map((m) => {
    const n = Math.round(base * m);
    return {
      value: String(n),
      label: `${money(n)}/wk${m === 1 ? " · their offer" : m >= 1.25 ? " · stretch" : " · push"}`,
    };
  });
}

const selectedPitch = computed(() => market.value.find((o) => o.key === pitchKey.value) ?? market.value[0]);

const pitchAskOptions = computed(() => {
  if (!selectedPitch.value) return [];
  const base = listedWeeklyForSlot(selectedPitch.value, pitchSlot.value);
  return [0.8, 0.9, 1, 1.1, 1.25].map((m) => {
    const n = Math.round(base * m);
    return { value: String(n), label: `${money(n)}/wk${m === 1 ? " · listed" : m > 1 ? " · ambitious" : " · friendly"}` };
  });
});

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
  const want = Number(askById.value[id] || note?.suggestedWeekly || listedWeekly(offer));
  if (want <= listedWeekly(offer)) {
    await accept(id);
    return;
  }
  await ui.commit({
    title: ui.t("confirm.pitchTitle"),
    body: note ? ui.adviceText(note, "detail") : ui.t("confirm.body"),
    success: ui.t("toast.pitched"),
    fn: () => save.renegotiateOffer(id, { weeklyIncome: want }),
  });
}

async function followSponsor(note: StaffAdvice) {
  const id = note.suggestedProposalId;
  if (!id || note.action === "hold") return;
  if (note.action === "approve") {
    await accept(id);
    return;
  }
  if (note.action === "reject") {
    await reject(id);
    return;
  }
  if (note.action === "renegotiate" && note.suggestedWeekly != null) {
    askById.value = { ...askById.value, [id]: String(note.suggestedWeekly) };
    await recut(id);
  }
}

async function pitch(key: string) {
  const offer = market.value.find((o) => o.key === key);
  if (!offer) return;
  if (pitchKey.value !== key) {
    pitchKey.value = key;
    const slot = save.state ? firstOpenSlot(save.state, offerSlot(offer)) ?? "banner" : offerSlot(offer);
    pitchSlot.value = slot;
    weeklyAsk.value = String(listedWeeklyForSlot(offer, slot));
    return;
  }
  await ui.commit({
    title: ui.t("confirm.pitchTitle"),
    body: ui.t("confirm.body"),
    success: ui.t("toast.pitched"),
    fn: () =>
      save.proposeSponsor(
        offer.key,
        Number(weeklyAsk.value || listedWeeklyForSlot(offer, pitchSlot.value)),
        pitchSlot.value,
      ),
  });
}
</script>

<template>
  <section v-if="club">
    <DeskHead :title="ui.t('sponsor.title')" :lede="ui.t('sponsor.lede')">
      <template #stats>
        <div class="kpi">
          <span>{{ ui.t("sponsor.partners") }}</span>
          <strong>{{ deals.length }} / {{ inventoryMax }}</strong>
          <small>{{ ui.t("sponsor.active") }}</small>
        </div>
        <div class="kpi">
          <span>{{ ui.t("sponsor.income") }}</span>
          <strong>{{ money(weekly) }}</strong>
          <small>{{ ui.t("cash.perWeek") }}</small>
        </div>
        <div class="kpi">
          <span>{{ ui.t("sponsor.onBook") }}</span>
          <strong>{{ market.length }}</strong>
          <small>{{ ui.t("sponsor.meetings") }}</small>
        </div>
      </template>
    </DeskHead>
    <ConsultantNotes desk="sponsor" @follow="followSponsor" />
    <p v-if="save.error" class="error">{{ save.error }}</p>
    <ProposalPanel kind="sponsor" :incoming="false" />
    <h2 v-if="deals.length" class="desk-section">{{ ui.t("sponsor.inventory") }}</h2>
    <div v-if="deals.length" class="player-grid">
      <article v-for="d in deals" :key="d.id" class="player-card player-card--xi">
        <header class="player-card__top">
          <span class="player-card__pos">{{ dealSlot(d).slice(0, 3).toUpperCase() }}</span>
          <div>
            <strong>{{ d.name }}</strong>
            <p>{{ dealSector(d) || ui.t("sponsor.liveDeal") }} · {{ ui.t(`sponsor.slot.${dealSlot(d)}`) }}</p>
          </div>
          <span class="badge">{{ ui.t("common.signed") }}</span>
        </header>
        <div class="player-card__ovr">
          <span>{{ ui.t("sponsor.week") }}</span>
          <strong>{{ money(d.weeklyIncome) }}</strong>
          <em>{{ ui.t("sponsor.daysLeft", { n: d.remainingDays }) }}</em>
        </div>
        <ul v-if="d.objectives?.length" class="eval-list">
          <li v-for="(o, i) in d.objectives" :key="i">
            {{ ui.t(`sponsor.obj.${o.kind}`, { n: o.target }) }}
            · {{ ui.t("sponsor.progress", { done: o.progress, n: o.target }) }}
            · {{ money(o.reward) }}
            <span v-if="o.paid" class="badge">{{ ui.t("sponsor.bonusPaid") }}</span>
          </li>
        </ul>
      </article>
    </div>
    <h2 class="desk-section">{{ ui.t("sponsor.inbound") }}</h2>
    <p v-if="!offers.length" class="lede">{{ ui.t("sponsor.inboundEmpty") }}</p>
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
            <strong>{{ o.title }}</strong>
            <p>{{ o.note }}</p>
          </div>
          <span class="badge" :class="o.status">{{ o.status }}</span>
        </header>
        <div class="player-card__ovr">
          <span>{{ o.status === "counter" ? ui.t("sponsor.floor") : ui.t("sponsor.offer") }}</span>
          <strong>{{ money(listedWeekly(o)) }}</strong>
          <em>until D{{ o.resolveOnDay }}</em>
        </div>
        <ComboBox
          :model-value="askById[o.id] || String(listedWeekly(o))"
          :options="inboundAskOptions(o)"
          :label="ui.t('sponsor.recut')"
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
    <h2 class="desk-section">{{ ui.t("sponsor.pitch") }}</h2>
    <p v-if="!market.length" class="lede">{{ ui.t("sponsor.pitchEmpty") }}</p>
    <div v-else class="player-grid">
      <article
        v-for="o in market"
        :key="o.key"
        class="player-card"
        :class="{ 'player-card--xi': pitchKey === o.key }"
      >
        <header class="player-card__top">
          <span class="player-card__pos">{{ o.sector.slice(0, 3).toUpperCase() }}</span>
          <div>
            <strong>{{ o.name }}</strong>
            <p>{{ o.sector }} {{ sectorLine(o.sector) }} · {{ ui.t(`sponsor.slot.${offerSlot(o)}`) }} · {{ o.days }}-day term</p>
          </div>
        </header>
        <div class="player-card__ovr">
          <span>{{ ui.t("sponsor.listed") }}</span>
          <strong>{{ Math.round(listedWeeklyForSlot(o, pitchKey === o.key ? pitchSlot : offerSlot(o)) / 1000) }}k</strong>
          <em>{{ money(listedWeeklyForSlot(o, pitchKey === o.key ? pitchSlot : offerSlot(o))) }}/wk</em>
        </div>
        <dl class="player-card__meta">
          <div><dt>{{ ui.t("sponsor.sector") }}</dt><dd>{{ o.sector }} {{ sectorLine(o.sector) }}</dd></div>
          <div><dt>{{ ui.t("sponsor.minRep") }}</dt><dd>{{ o.minRep }}</dd></div>
          <div><dt>{{ ui.t("sponsor.until") }}</dt><dd>D{{ o.expiresOnDay }}</dd></div>
          <div><dt>{{ ui.t("sponsor.yours") }}</dt><dd>{{ club.reputation }}</dd></div>
        </dl>
        <ComboBox
          v-if="pitchKey === o.key"
          :model-value="pitchSlot"
          :options="slotOptions"
          :label="ui.t('sponsor.asset')"
          :searchable="false"
          @update:model-value="(v) => { pitchSlot = v as SponsorSlot; weeklyAsk = String(listedWeeklyForSlot(o, v as SponsorSlot)); }"
        />
        <ComboBox
          v-if="pitchKey === o.key"
          :model-value="weeklyAsk || String(listedWeeklyForSlot(o, pitchSlot))"
          :options="pitchAskOptions"
          :label="ui.t('sponsor.ask')"
          :searchable="false"
          @update:model-value="(v) => (weeklyAsk = v)"
        />
        <button
          class="btn"
          type="button"
          :disabled="save.busy || taken.has(o.name) || sectorBlocked(o.sector) || (fileOpen && pitchKey === o.key)"
          @click="pitch(o.key)"
        >
          {{
            taken.has(o.name)
              ? ui.t("sponsor.already")
              : sectorBlocked(o.sector)
                ? ui.t("sponsor.sectorFull")
              : fileOpen && pitchKey === o.key
                ? ui.t("sponsor.fileOpen")
                : pitchKey === o.key
                  ? ui.t("sponsor.send")
                  : ui.t("sponsor.select")
          }}
        </button>
      </article>
    </div>
  </section>
</template>
