<script setup lang="ts">
import { computed } from "vue";
import Modal from "./Modal.vue";
import { pendingProposals } from "../engine";
import { useSaveStore } from "../store/saveStore";
import { useUiStore } from "../store/uiStore";

defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();

const save = useSaveStore();
const ui = useUiStore();
const inbox = computed(() => (save.state ? pendingProposals(save.state) : []));

async function accept(id: string) {
  await ui.commit({
    title: ui.t("confirm.acceptTitle"),
    body: ui.t("confirm.body"),
    success: ui.t("toast.accepted"),
    fn: () => save.acceptOffer(id),
  });
}

async function decline(id: string) {
  await ui.commit({
    title: ui.t("confirm.rejectTitle"),
    body: ui.t("confirm.rejectBody"),
    danger: true,
    success: ui.t("toast.rejected"),
    fn: () => save.declineOffer(id),
  });
}
</script>

<template>
  <Modal :open="open" :title="ui.t('office.inbox')" @close="emit('close')">
    <div class="inbox-modal">
      <div class="card__row">
        <p class="lede" style="margin: 0">{{ ui.t("office.inboxHint") }}</p>
        <span class="badge" :class="inbox.length ? 'pending' : 'approved'">
          {{ ui.t("office.openCount", { n: inbox.length }) }}
        </span>
      </div>
      <p v-if="!inbox.length" class="lede">{{ ui.t("office.inboxEmpty") }}</p>
      <div v-else class="inbox-list">
        <div v-for="p in inbox" :key="p.id" class="inbox-item">
          <div>
            <strong>{{ p.title }} <span class="badge" :class="p.status">{{ p.status }}</span></strong>
            <p>{{ p.note }}</p>
            <p class="lede">
              {{ ui.t("office.filed", { day: p.submittedDay }) }}
              <template v-if="p.status === 'pending'">{{ ui.t("office.reply", { day: p.resolveOnDay }) }}</template>
            </p>
          </div>
          <div class="office__actions">
            <button
              v-if="p.status === 'counter' || (p.incoming && p.status === 'pending')"
              class="btn"
              type="button"
              :disabled="save.busy"
              @click="accept(p.id)"
            >
              {{ ui.t("common.accept") }}
            </button>
            <button class="btn secondary" type="button" :disabled="save.busy" @click="decline(p.id)">
              {{ p.incoming || p.status === "counter" ? ui.t("common.reject") : ui.t("common.withdraw") }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Modal>
</template>
