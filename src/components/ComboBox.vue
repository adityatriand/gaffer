<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { useUiStore } from "../store/uiStore";

export type ComboOption = {
  value: string;
  label: string;
  disabled?: boolean;
  searchText?: string;
};

const props = withDefaults(
  defineProps<{
    modelValue: string;
    options: ComboOption[];
    placeholder?: string;
    label?: string;
    disabled?: boolean;
    searchable?: boolean;
    width?: string;
  }>(),
  {
    placeholder: "",
    searchable: true,
    width: "100%",
  },
);

const emit = defineEmits<{
  "update:modelValue": [string];
}>();

const ui = useUiStore();

const rootRef = ref<HTMLElement | null>(null);
const triggerRef = ref<HTMLElement | null>(null);
const menuRef = ref<HTMLElement | null>(null);
const searchInputRef = ref<HTMLInputElement | null>(null);
const open = ref(false);
const search = ref("");
const menuPos = ref({ top: 0, left: 0, width: 0, maxHeight: 240, openUp: false });

const selected = computed(() => props.options.find((o) => o.value === props.modelValue));
const selectedLabel = computed(() => selected.value?.label ?? (props.placeholder || ui.t("common.select")));
const isPlaceholder = computed(() => !props.modelValue);

const filteredOptions = computed(() => {
  const q = search.value.trim().toLowerCase();
  if (!q) return props.options;
  return props.options.filter((opt) => {
    const hay = `${opt.label} ${opt.searchText ?? ""} ${opt.value}`.toLowerCase();
    return hay.includes(q);
  });
});

function placeMenu() {
  const el = triggerRef.value;
  if (!el) return;
  const r = el.getBoundingClientRect();
  const gap = 6;
  const spaceBelow = window.innerHeight - r.bottom - gap - 12;
  const spaceAbove = r.top - gap - 12;
  const openUp = spaceBelow < 160 && spaceAbove > spaceBelow;
  const maxHeight = Math.min(240, Math.max(120, openUp ? spaceAbove : spaceBelow));
  menuPos.value = {
    top: openUp ? r.top - gap : r.bottom + gap,
    left: r.left,
    width: r.width,
    maxHeight,
    openUp,
  };
}

function toggleOpen() {
  if (props.disabled) return;
  open.value = !open.value;
}

function close() {
  open.value = false;
  search.value = "";
}

function pick(opt: ComboOption) {
  if (opt.disabled) return;
  emit("update:modelValue", opt.value);
  close();
}

function onDocPointer(e: PointerEvent) {
  const t = e.target as Node | null;
  if (!t) return;
  if (rootRef.value?.contains(t) || menuRef.value?.contains(t)) return;
  close();
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Escape") close();
}

watch(open, async (isOpen) => {
  if (isOpen) {
    placeMenu();
    document.addEventListener("pointerdown", onDocPointer);
    document.addEventListener("keydown", onKeydown);
    window.addEventListener("resize", placeMenu);
    window.addEventListener("scroll", placeMenu, true);
    await nextTick();
    placeMenu();
    searchInputRef.value?.focus();
  } else {
    document.removeEventListener("pointerdown", onDocPointer);
    document.removeEventListener("keydown", onKeydown);
    window.removeEventListener("resize", placeMenu);
    window.removeEventListener("scroll", placeMenu, true);
  }
});

onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onDocPointer);
  document.removeEventListener("keydown", onKeydown);
  window.removeEventListener("resize", placeMenu);
  window.removeEventListener("scroll", placeMenu, true);
});
</script>

<template>
  <div
    ref="rootRef"
    class="combo"
    :class="{ 'combo--open': open, 'combo--disabled': disabled }"
    :style="{ '--combo-width': width }"
  >
    <span v-if="label" class="combo__label">{{ label }}</span>
    <button
      ref="triggerRef"
      type="button"
      class="combo__trigger"
      :disabled="disabled"
      role="combobox"
      :aria-expanded="open"
      aria-haspopup="listbox"
      :aria-label="label || undefined"
      @click="toggleOpen"
    >
      <span class="combo__value" :class="{ 'combo__value--placeholder': isPlaceholder }">
        {{ selectedLabel }}
      </span>
      <span class="combo__chevron" aria-hidden="true" />
    </button>
    <Teleport to="body">
      <div
        v-if="open"
        ref="menuRef"
        class="combo__menu"
        role="listbox"
        :style="{
          top: `${menuPos.top}px`,
          left: `${menuPos.left}px`,
          width: `${menuPos.width}px`,
          transform: menuPos.openUp ? 'translateY(-100%)' : undefined,
          '--combo-menu-max': `${menuPos.maxHeight}px`,
        }"
      >
        <div v-if="searchable" class="combo__search">
          <input
            ref="searchInputRef"
            v-model="search"
            type="search"
            class="combo__search-input"
            :placeholder="ui.t('common.search')"
            autocomplete="off"
            @keydown.stop
          />
        </div>
        <ul class="combo__list">
          <li
            v-for="opt in filteredOptions"
            :key="opt.value"
            class="combo__option"
            :class="{
              'combo__option--selected': opt.value === modelValue,
              'combo__option--disabled': opt.disabled,
            }"
            role="option"
            :aria-selected="opt.value === modelValue"
            @click="pick(opt)"
          >
            {{ opt.label }}
          </li>
          <li v-if="!filteredOptions.length" class="combo__empty">{{ ui.t("common.noMatches") }}</li>
        </ul>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.combo {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  width: var(--combo-width, 100%);
  max-width: 100%;
}

.combo--open {
  z-index: 20;
}

.combo__label {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
}

.combo__trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  width: 100%;
  min-height: 42px;
  padding: 0.5rem 0.85rem;
  border: 1px solid var(--glass-border);
  border-radius: 12px;
  background: var(--glass-2);
  color: var(--ink);
  font: inherit;
  cursor: pointer;
  text-align: left;
  backdrop-filter: blur(16px);
}

.combo__trigger:hover:not(:disabled),
.combo--open .combo__trigger {
  border-color: color-mix(in srgb, var(--gold) 55%, transparent);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--gold) 25%, transparent);
}

.combo__trigger:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.combo__value--placeholder {
  color: var(--muted);
}

.combo__chevron {
  width: 0;
  height: 0;
  border-left: 5px solid transparent;
  border-right: 5px solid transparent;
  border-top: 6px solid var(--gold);
  transition: transform 0.15s ease;
}

.combo--open .combo__chevron {
  transform: rotate(180deg);
}

.combo__menu {
  position: fixed;
  z-index: 4000;
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  background: rgba(10, 18, 26, 0.94);
  backdrop-filter: blur(24px) saturate(140%);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.45);
  overflow: hidden;
}

.combo__search {
  padding: 0.55rem;
  border-bottom: 1px solid var(--glass-border);
}

.combo__search-input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--glass-border);
  border-radius: 10px;
  padding: 0.45rem 0.65rem;
  background: rgba(255, 255, 255, 0.06);
  color: var(--ink);
  font: inherit;
}

.combo__search-input:focus {
  outline: none;
  border-color: var(--gold);
}

.combo__list {
  list-style: none;
  margin: 0;
  padding: 0.35rem;
  max-height: var(--combo-menu-max, 240px);
  overflow: auto;
}

.combo__option {
  padding: 0.55rem 0.7rem;
  border-radius: 10px;
  cursor: pointer;
}

.combo__option:hover:not(.combo__option--disabled) {
  background: rgba(226, 192, 106, 0.12);
}

.combo__option--selected {
  background: rgba(226, 192, 106, 0.18);
  color: var(--gold);
  font-weight: 650;
}

.combo__option--disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.combo__empty {
  padding: 0.75rem 0.65rem;
  color: var(--muted);
  font-size: 0.9rem;
}
</style>
