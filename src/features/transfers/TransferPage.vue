<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import ComboBox from "../../components/ComboBox.vue";
import ConsultantNotes from "../../components/ConsultantNotes.vue";
import Modal from "../../components/Modal.vue";
import {
  adviseTransferDeal,
  askingFee,
  COMPARE_KEYS,
  dealAwaitingTable,
  deskUsage,
  displayOvr,
  displayPotential,
  liveIncomingDeals,
  liveOutgoingDeals,
  loanFee,
  overall,
  shirtLabel,
  transferList,
  transferWindow,
  windowSigningMax,
  windowSigningsUsed,
  type Player,
  type StaffAdvice,
  type TransferDeal,
  type TransferKind,
} from "../../engine";
import { money } from "../../lib/format";
import { useSaveStore } from "../../store/saveStore";
import { useUiStore } from "../../store/uiStore";

const save = useSaveStore();
const ui = useUiStore();
const route = useRoute();
const pos = ref("");
const marketQuery = ref("");
const squadQuery = ref("");
const compareIds = ref<string[]>([]);
const compareOpen = ref(false);

const talkOpen = ref(false);
const talkKind = ref<TransferKind>("buy");
const talkPlayerId = ref("");
const talkDealId = ref("");
const talkIncoming = ref(false);
const offerFee = ref(0);
const talkListedFee = ref(0);
const loanDays = ref("90");
const tradePieceId = ref("");

const posOptions = computed(() => [
  { value: "", label: ui.t("squad.allPos") },
  { value: "GK", label: "GK" },
  { value: "DF", label: "DF" },
  { value: "MF", label: "MF" },
  { value: "FW", label: "FW" },
]);

const loanOptions = computed(() => [
  { value: "90", label: ui.t("xfer.days90") },
  { value: "180", label: ui.t("xfer.days180") },
]);

const windowInfo = computed(() => (save.state ? transferWindow(save.state) : null));
const incoming = computed(() => (save.state ? liveIncomingDeals(save.state) : []));
const outgoing = computed(() => (save.state ? liveOutgoingDeals(save.state) : []));
const filesUsed = computed(() => (save.state ? deskUsage(save.state, "transfer").used : 0));
const filesMax = computed(() => (save.state ? deskUsage(save.state, "transfer").max : 3));
const signsUsed = computed(() => (save.state ? windowSigningsUsed(save.state) : 0));
const signsMax = computed(() => (save.state ? windowSigningMax(save.state) : 6));

function dealTip(d: TransferDeal) {
  return save.state ? adviseTransferDeal(save.state, d) : null;
}

function waiting(d: TransferDeal) {
  return save.state ? dealAwaitingTable(d, save.state.day) : false;
}

async function followMarketAdvice(note: StaffAdvice) {
  await ui.commit({
    title: ui.t("confirm.followTitle"),
    body: ui.adviceText(note, "detail"),
    success: ui.t("toast.followed"),
    fn: async () => {
      if (note.action === "buy") {
        pos.value = note.suggestedPosition ?? "";
        marketQuery.value = "";
        const targetId =
          note.suggestedBuyPlayerId
          ?? (save.state
            ? transferList(save.state, note.suggestedPosition).find((p) => p.clubId !== save.state!.userClubId)?.id
            : undefined);
        if (targetId) {
          compareIds.value = [targetId];
          openTalk("buy", targetId);
        }
        return;
      }
      if (note.action === "sell" && note.suggestedPlayerId) {
        const name = save.userPlayers.find((p) => p.id === note.suggestedPlayerId)?.name ?? "";
        squadQuery.value = name;
        await save.listForSale(note.suggestedPlayerId, note.suggestedFee);
        return;
      }
      if (note.action === "hold" && note.suggestedPlayerId) {
        const name = save.userPlayers.find((p) => p.id === note.suggestedPlayerId)?.name ?? "";
        squadQuery.value = name;
      }
    },
  });
}

function applyRouteFocus() {
  const listed = typeof route.query.listed === "string" ? route.query.listed : "";
  const buy = typeof route.query.buy === "string" ? route.query.buy : "";
  if (listed) {
    const p = save.userPlayers.find((x) => x.id === listed);
    if (p) squadQuery.value = p.name;
  }
  if (buy) openTalk("buy", buy);
}

function followIncomingAdvice(d: TransferDeal) {
  const tip = dealTip(d);
  if (!tip) return;
  if (tip.action === "approve") {
    void dealMove(d.id, "accept");
    return;
  }
  if (tip.action === "reject") {
    void dealMove(d.id, "reject");
    return;
  }
  if (tip.action === "renegotiate") {
    openTalk(d.kind, d.playerId, d.id, true, tip.suggestedFee);
  }
}

async function dealMove(id: string, kind: "accept" | "reject") {
  await ui.commit({
    title: kind === "accept" ? ui.t("confirm.dealTitle") : ui.t("confirm.rejectTitle"),
    body: kind === "accept" ? ui.t("confirm.body") : ui.t("confirm.rejectBody"),
    danger: kind === "reject",
    success: kind === "accept" ? ui.t("toast.deal") : ui.t("toast.rejected"),
    fn: () => (kind === "accept" ? save.acceptTransfer(id) : save.rejectTransfer(id)),
  });
}

const targets = computed(() => {
  if (!save.state) return [];
  const q = marketQuery.value.trim().toLowerCase();
  return transferList(save.state, pos.value || undefined).filter((p) => {
    if (p.loanedFromClubId) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.position.toLowerCase().includes(q) ||
      clubName(p.clubId).toLowerCase().includes(q)
    );
  });
});

const squadList = computed(() => {
  const q = squadQuery.value.trim().toLowerCase();
  return save.userPlayers.filter((p) => {
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.position.toLowerCase().includes(q);
  });
});

const tradeOptions = computed(() =>
  save.userPlayers
    .filter((p) => !p.loanedFromClubId)
    .map((p) => ({
      value: p.id,
      label: `${shirtLabel(p)} ${p.name} · ${p.position} · ${displayOvr(p)}`,
      searchText: p.position,
    })),
);

const talkPlayer = computed(() => save.state?.players.find((p) => p.id === talkPlayerId.value) ?? null);

const feeOptions = computed(() => {
  const base = talkListedFee.value || 10000;
  const marks: Array<[number, string]> = [
    [0.8, "low"],
    [0.9, "soft"],
    [1, talkIncoming.value ? "their bid" : "listed"],
    [1.08, "push"],
    [1.18, "stretch"],
    [1.32, "ambitious"],
  ];
  return marks.map(([m, tag]) => {
    const n = Math.max(0, Math.round(base * m));
    return { value: String(n), label: `${money(n)} · ${tag}` };
  });
});
const comparePlayers = computed(() => {
  if (!save.state) return [];
  return compareIds.value
    .map((id) => save.state!.players.find((p) => p.id === id))
    .filter((p): p is Player => Boolean(p));
});

function clubName(id: string) {
  if (id === "free-agent") return ui.t("xfer.freeAgent");
  return save.state?.clubs.find((c) => c.id === id)?.shortName ?? id;
}

function playerById(id: string) {
  return save.state?.players.find((p) => p.id === id);
}

function toggleCompare(id: string) {
  const has = compareIds.value.includes(id);
  if (has) compareIds.value = compareIds.value.filter((x) => x !== id);
  else if (compareIds.value.length < 2) compareIds.value = [...compareIds.value, id];
  else compareIds.value = [compareIds.value[1], id];
}

function openTalk(kind: TransferKind, playerId: string, dealId = "", incomingOffer = false, feeOverride?: number) {
  const player = playerById(playerId);
  if (!player) return;
  talkKind.value = kind;
  talkPlayerId.value = playerId;
  talkDealId.value = dealId;
  talkIncoming.value = incomingOffer;
  loanDays.value = "90";
  tradePieceId.value = tradeOptions.value[0]?.value ?? "";
  if (kind === "loan") offerFee.value = loanFee(player);
  else if (kind === "trade") offerFee.value = Math.max(0, askingFee(player) - (save.userPlayers[0]?.value ?? 0));
  else offerFee.value = askingFee(player);
  if (incomingOffer && dealId) {
    const deal = save.state?.transferDeals?.find((d) => d.id === dealId);
    if (deal) {
      talkKind.value = deal.kind;
      offerFee.value = deal.fee;
      if (deal.loanDays) loanDays.value = String(deal.loanDays);
      if (deal.tradePlayerId) tradePieceId.value = deal.tradePlayerId;
    }
  }
  if (feeOverride != null) offerFee.value = feeOverride;
  talkListedFee.value = offerFee.value;
  talkOpen.value = true;
}

watch(
  () => [route.query.listed, route.query.buy, save.state?.saveId],
  () => applyRouteFocus(),
  { immediate: true },
);

async function submitTalk() {
  await ui.commit({
    title: ui.t("confirm.bidTitle"),
    body: ui.t("confirm.body"),
    success: ui.t("toast.bid"),
    fn: async () => {
        const fee = Number(offerFee.value);
        if (talkIncoming.value && talkDealId.value) {
          await save.counterTransfer(talkDealId.value, fee);
        } else if (talkDealId.value) {
          await save.counterTransfer(talkDealId.value, fee);
        } else if (talkKind.value === "buy") {
          await save.bidBuy(talkPlayerId.value, fee);
        } else if (talkKind.value === "loan") {
          await save.bidLoan(talkPlayerId.value, fee, Number(loanDays.value));
        } else {
          await save.bidTrade(talkPlayerId.value, tradePieceId.value, fee);
        }
      talkOpen.value = false;
    },
  });
}

function attr(p: Player, key: (typeof COMPARE_KEYS)[number]) {
  return p[key];
}
</script>

<template>
  <section v-if="save.state && save.userClub" class="xfer-page">
    <h1 class="page-title">{{ ui.t("xfer.title") }}</h1>
    <p class="lede">
      {{ ui.t("xfer.lede") }}
    </p>
    <ConsultantNotes :kinds="['buy']" @follow="followMarketAdvice" />
    <ConsultantNotes desk="marketing" :kinds="['sell', 'hold']" @follow="followMarketAdvice" />
    <p class="lede">{{ ui.t("staff.xferCaps", { files: filesUsed, filesMax, signs: signsUsed, signsMax }) }}</p>
    <p v-if="save.error" class="error">{{ save.error }}</p>

    <div class="xfer-top" :class="{ 'xfer-top--solo': !incoming.length && !outgoing.length }">
      <article class="card xfer-window" :class="{ 'xfer-window--shut': windowInfo && !windowInfo.open }">
        <div>
          <p class="xfer-window__kicker">{{ windowInfo?.open ? ui.t("xfer.windowOpen") : ui.t("xfer.windowShut") }}</p>
          <h2>{{ windowInfo?.name ?? ui.t("xfer.noDealing") }}</h2>
          <p class="lede" style="margin: 0">{{ windowInfo?.nextLabel }} · S{{ save.state.season }} D{{ save.state.day }}</p>
        </div>
        <div v-if="compareIds.length" class="xfer-compare-tray">
          <span>{{ ui.t("xfer.selected", { n: compareIds.length }) }}</span>
          <button class="btn secondary" type="button" :disabled="compareIds.length < 2" @click="compareOpen = true">
            {{ ui.t("xfer.compare") }}
          </button>
          <button class="btn secondary" type="button" @click="compareIds = []">{{ ui.t("xfer.clear") }}</button>
        </div>
      </article>

      <div v-if="incoming.length || outgoing.length" class="xfer-top__deals">
        <article v-if="incoming.length" class="card xfer-inbox">
          <h2>{{ ui.t("xfer.incoming") }}</h2>
          <p class="lede">{{ ui.t("xfer.incomingLede") }}</p>
          <div class="xfer-deals">
            <div v-for="d in incoming" :key="d.id" class="xfer-deal">
              <div>
                <strong>{{ playerById(d.playerId)?.name ?? d.playerId }}</strong>
                <p class="lede" style="margin: 0.2rem 0 0">{{ d.note }}</p>
                <p v-if="d.resolveOnDay" class="lede" style="margin: 0.2rem 0 0">{{ ui.t("xfer.replyDay", { n: d.resolveOnDay }) }}</p>
                <p v-if="dealTip(d)" class="staff-tip">
                  <span class="badge" :class="dealTip(d)!.action">{{ ui.t(`staff.action.${dealTip(d)!.action}`) }}</span>
                  {{ dealTip(d)!.staffName }}: {{ ui.adviceText(dealTip(d)!, "summary") }}
                </p>
              </div>
              <div class="xfer-deal__actions">
                <button class="btn" type="button" :disabled="save.busy || !windowInfo?.open || waiting(d)" @click="dealMove(d.id, 'accept')">
                  {{ ui.t("common.accept") }}
                </button>
                <button
                  v-if="dealTip(d)?.action === 'approve' || dealTip(d)?.action === 'reject' || dealTip(d)?.action === 'renegotiate'"
                  class="btn secondary"
                  type="button"
                  :disabled="save.busy || waiting(d) || (dealTip(d)?.action !== 'reject' && !windowInfo?.open)"
                  @click="followIncomingAdvice(d)"
                >
                  {{ ui.t("staff.follow") }}
                </button>
                <button class="btn secondary" type="button" :disabled="save.busy || !windowInfo?.open || waiting(d)" @click="openTalk(d.kind, d.playerId, d.id, true, dealTip(d)?.suggestedFee)">
                  {{ ui.t("xfer.counter") }}
                </button>
                <button class="btn danger" type="button" :disabled="save.busy || waiting(d)" @click="dealMove(d.id, 'reject')">
                  {{ ui.t("common.reject") }}
                </button>
              </div>
            </div>
          </div>
        </article>

        <article v-if="outgoing.length" class="card xfer-inbox">
          <h2>{{ ui.t("xfer.yourBids") }}</h2>
          <div class="xfer-deals">
            <div v-for="d in outgoing" :key="d.id" class="xfer-deal">
              <div>
                <strong>{{ d.status === "counter" ? ui.t("xfer.counterRx") : ui.t("xfer.waiting") }} · {{ playerById(d.playerId)?.name }}</strong>
                <p class="lede" style="margin: 0.2rem 0 0">{{ d.note }}</p>
                <p v-if="d.resolveOnDay" class="lede" style="margin: 0.2rem 0 0">{{ ui.t("xfer.replyDay", { n: d.resolveOnDay }) }}</p>
                <p v-if="dealTip(d)" class="staff-tip">
                  <span class="badge" :class="dealTip(d)!.action">{{ ui.t(`staff.action.${dealTip(d)!.action}`) }}</span>
                  {{ dealTip(d)!.staffName }}: {{ ui.adviceText(dealTip(d)!, "summary") }}
                </p>
              </div>
              <div class="xfer-deal__actions">
                <button
                  v-if="d.status === 'counter'"
                  class="btn"
                  type="button"
                  :disabled="save.busy || !windowInfo?.open || waiting(d)"
                  @click="dealMove(d.id, 'accept')"
                >
                  {{ ui.t("common.accept") }} {{ money(d.askingFee) }}
                </button>
                <button class="btn secondary" type="button" :disabled="save.busy || !windowInfo?.open || waiting(d)" @click="openTalk(d.kind, d.playerId, d.id)">
                  {{ ui.t("xfer.revise") }}
                </button>
                <button class="btn danger" type="button" :disabled="save.busy || waiting(d)" @click="dealMove(d.id, 'reject')">
                  {{ ui.t("xfer.pull") }}
                </button>
              </div>
            </div>
          </div>
        </article>
      </div>
    </div>

    <div class="xfer-layout">
      <article class="card xfer-pane xfer-pane--market">
        <h2>{{ ui.t("xfer.market") }}</h2>
        <div class="xfer-filters">
          <ComboBox v-model="pos" :label="ui.t('xfer.position')" :options="posOptions" :searchable="false" />
          <div class="field" style="margin: 0">
            <label>{{ ui.t("common.search") }}</label>
            <input v-model="marketQuery" type="search" :placeholder="ui.t('xfer.marketPh')" />
          </div>
        </div>
        <p v-if="!targets.length" class="lede">{{ ui.t("xfer.noTargets") }}</p>
        <div v-else class="xfer-pane__cards">
          <article
            v-for="p in targets"
            :key="p.id"
            class="player-card"
            :class="{ 'player-card--xi': compareIds.includes(p.id) }"
          >
            <header class="player-card__top">
              <span class="player-card__pos" :class="`player-card__pos--${p.position.toLowerCase()}`">{{ p.position }}</span>
              <div>
                <strong><span class="shirt-no">{{ shirtLabel(p) }}</span> {{ p.name }}</strong>
                <p>{{ clubName(p.clubId) }} · {{ p.age }} · {{ p.nationality }}</p>
              </div>
              <span v-if="p.clubId === 'free-agent'" class="badge">FA</span>
            </header>
            <div class="player-card__ovr">
              <span>OVR</span>
              <strong>{{ displayOvr(p) }}</strong>
              <em>Ask {{ money(askingFee(p)) }}</em>
            </div>
            <dl class="player-card__meta">
              <div><dt>{{ ui.t("squad.wage") }}</dt><dd>{{ money(p.wage) }}</dd></div>
          <div><dt>{{ ui.t("squad.value") }}</dt><dd>{{ money(p.value) }}</dd></div>
          <div><dt>{{ ui.t("xfer.loan") }}</dt><dd>{{ money(loanFee(p)) }}</dd></div>
            </dl>
            <div class="xfer-card-actions">
              <button class="btn" type="button" :disabled="save.busy || !windowInfo?.open" @click="openTalk('buy', p.id)">
                {{ ui.t("xfer.buy") }}
              </button>
              <button
                class="btn secondary"
                type="button"
                :disabled="save.busy || !windowInfo?.open || p.clubId === 'free-agent'"
                @click="openTalk('loan', p.id)"
              >
                {{ ui.t("xfer.loan") }}
              </button>
              <button
                class="btn secondary"
                type="button"
                :disabled="save.busy || !windowInfo?.open || p.clubId === 'free-agent'"
                @click="openTalk('trade', p.id)"
              >
                {{ ui.t("xfer.trade") }}
              </button>
              <button class="btn secondary" type="button" @click="toggleCompare(p.id)">
                {{ compareIds.includes(p.id) ? ui.t("xfer.picked") : ui.t("xfer.compare") }}
              </button>
            </div>
          </article>
        </div>
      </article>

      <article class="card xfer-pane xfer-pane--squad">
        <h2>{{ ui.t("xfer.squad") }}</h2>
        <p class="lede">{{ ui.t("xfer.squadLede") }}</p>
        <div class="xfer-filters xfer-filters--solo">
          <div class="field" style="margin: 0">
            <label>{{ ui.t("common.search") }}</label>
            <input v-model="squadQuery" type="search" :placeholder="ui.t('xfer.squadPh')" />
          </div>
        </div>
        <div class="xfer-pane__cards">
          <article
            v-for="p in squadList"
            :key="p.id"
            class="player-card"
            :class="{
              'player-card--xi': p.isStarter || compareIds.includes(p.id),
              'player-card--inj': p.injuredDays > 0,
              'player-card--tired': p.injuredDays <= 0 && p.fitness < 65,
            }"
          >
            <header class="player-card__top">
              <span class="player-card__pos" :class="`player-card__pos--${p.position.toLowerCase()}`">{{ p.position }}</span>
              <div>
                <strong><span class="shirt-no">{{ shirtLabel(p) }}</span> {{ p.name }}</strong>
                <p>{{ p.age }} · {{ p.nationality }}{{ p.loanedFromClubId ? " · " + ui.t("xfer.onLoan") : "" }}</p>
              </div>
              <span v-if="p.injuredDays > 0" class="badge warn">{{ ui.t("tactics.inj", { n: p.injuredDays }) }}</span>
              <span v-else-if="p.fitness < 65" class="badge warn">{{ ui.t("tactics.tired", { n: Math.round(p.fitness) }) }}</span>
              <span v-else-if="p.isStarter" class="badge">XI</span>
              <span v-if="p.listedForSale" class="badge">{{ ui.t("squad.listed") }}</span>
            </header>
            <div class="player-card__ovr">
              <span>OVR</span>
              <strong>{{ displayOvr(p) }}</strong>
              <em>{{ money(p.value) }}</em>
            </div>
            <button class="btn secondary player-card__cut" type="button" @click="toggleCompare(p.id)">
              {{ compareIds.includes(p.id) ? ui.t("xfer.picked") : ui.t("xfer.compare") }}
            </button>
          </article>
        </div>
      </article>
    </div>

    <Modal
      :open="talkOpen"
      narrow
      :title="talkIncoming ? ui.t('xfer.counterBid') : ui.t('xfer.negotiate')"
      @close="talkOpen = false"
    >
      <div v-if="talkPlayer">
        <p class="lede">
          {{ shirtLabel(talkPlayer) }} {{ talkPlayer.name }} · {{ talkPlayer.position }} · OVR {{ displayOvr(talkPlayer) }} ·
          {{ clubName(talkPlayer.clubId) }}
        </p>
        <p class="lede">{{ ui.t("xfer.asking", { amount: money(talkKind === "loan" ? loanFee(talkPlayer) : askingFee(talkPlayer)) }) }}</p>
        <div v-if="talkKind === 'loan' && !talkIncoming" class="field">
          <ComboBox v-model="loanDays" :label="ui.t('xfer.loanLen')" :options="loanOptions" :searchable="false" />
        </div>
        <div v-if="talkKind === 'trade' && !talkIncoming" class="field">
          <ComboBox v-model="tradePieceId" :label="ui.t('xfer.youSend')" :placeholder="ui.t('common.select')" :options="tradeOptions" />
        </div>
        <div class="field">
          <ComboBox
            :model-value="String(offerFee)"
            :label="talkKind === 'trade' ? ui.t('xfer.sweetener') : ui.t('xfer.offer')"
            :options="feeOptions"
            :searchable="false"
            @update:model-value="(v) => { offerFee = Number(v); }"
          />
        </div>
        <div class="modal__actions">
          <button class="btn" type="button" :disabled="save.busy" @click="submitTalk">{{ ui.t("xfer.submit") }}</button>
        </div>
      </div>
    </Modal>

    <Modal :open="compareOpen" :title="ui.t('xfer.compareTitle')" @close="compareOpen = false">
      <div v-if="comparePlayers.length === 2" class="xfer-compare">
        <div v-for="p in comparePlayers" :key="p.id">
          <p class="xfer-window__kicker">{{ p.clubId === save.state.userClubId ? ui.t("xfer.yourPlayer") : clubName(p.clubId) }}</p>
          <h3>{{ shirtLabel(p) }} {{ p.name }}</h3>
          <p class="lede">{{ p.position }} · {{ p.age }} · OVR {{ displayOvr(p) }} · PA {{ displayPotential(p) }} · CA {{ overall(p) }}/20</p>
          <dl class="player-card__meta">
            <div><dt>{{ ui.t("squad.value") }}</dt><dd>{{ money(p.value) }}</dd></div>
            <div><dt>{{ ui.t("squad.wage") }}</dt><dd>{{ money(p.wage) }}</dd></div>
            <div><dt>Form</dt><dd>{{ p.form }}</dd></div>
          </dl>
          <table class="table" style="margin-top: 0.8rem">
            <tbody>
              <tr v-for="key in COMPARE_KEYS" :key="key">
                <th>{{ key }}</th>
                <td>
                  <strong :class="{ ok: attr(p, key) >= attr(comparePlayers.find((x) => x.id !== p.id)!, key) }">
                    {{ attr(p, key) }}
                  </strong>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  </section>
</template>
