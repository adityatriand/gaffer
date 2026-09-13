<script setup lang="ts">
import type { LeagueRow } from "../../engine";

defineProps<{
  groupId: string;
  rows: LeagueRow[];
  userClubId: string;
  qualifyCount: number;
  groupLabel: string;
  youLabel: string;
  clubLabel: string;
}>();
</script>

<template>
  <article class="cup-group-card">
    <header class="cup-group-card__head">{{ groupLabel }}</header>
    <table class="table cup-group-card__table">
      <thead>
        <tr>
          <th>#</th>
          <th>{{ clubLabel }}</th>
          <th>P</th>
          <th>W</th>
          <th>D</th>
          <th>L</th>
          <th>GD</th>
          <th>Pts</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(row, i) in rows"
          :key="row.clubId"
          :class="{
            highlight: row.clubId === userClubId,
            'cup-group-card__qualify': i < qualifyCount,
          }"
        >
          <td>{{ i + 1 }}</td>
          <td>
            <span v-if="row.clubId === userClubId" class="badge">{{ youLabel }}</span>
            {{ row.name }}
          </td>
          <td>{{ row.played }}</td>
          <td>{{ row.won }}</td>
          <td>{{ row.drawn }}</td>
          <td>{{ row.lost }}</td>
          <td>{{ row.gd }}</td>
          <td><strong>{{ row.pts }}</strong></td>
        </tr>
      </tbody>
    </table>
  </article>
</template>
