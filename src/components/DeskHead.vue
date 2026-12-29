<script setup lang="ts">
defineProps<{
  kicker?: string;
  title: string;
  lede?: string;
}>();

</script>

<template>
  <!-- The top bar already names the page; keep the description and the stat tiles. -->
  <header class="desk-head" :aria-label="title">
    <div>
      <p v-if="lede" class="lede desk-head__lede">{{ lede }}</p>
    </div>
    <div v-if="$slots.stats" class="desk-head__stats">
      <slot name="stats" />
    </div>
  </header>
</template>
