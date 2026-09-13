<script setup lang="ts">
import type { CupKnockoutRoundView } from "../../engine";

defineProps<{
  rounds: CupKnockoutRoundView[];
  userClubId: string;
  clubName: (id: string) => string;
  roundLabel: (round: string) => string;
  dayLabel: (n: number) => string;
  youLabel: string;
  byeLabel: string;
  tbdLabel: string;
}>();
</script>

<template>
  <div class="cup-bracket">
    <div v-for="col in rounds" :key="col.round" class="cup-bracket__round">
      <header class="cup-bracket__round-head">{{ roundLabel(col.round) }}</header>
      <div class="cup-bracket__ties">
        <article
          v-for="tie in col.ties"
          :key="tie.id"
          class="cup-bracket__tie"
          :class="{ 'cup-bracket__tie--played': tie.played, 'cup-bracket__tie--bye': tie.isBye }"
        >
          <template v-if="tie.isBye">
            <div class="cup-bracket__team cup-bracket__team--solo">
              <span v-if="tie.homeClubId === userClubId" class="badge">{{ youLabel }}</span>
              {{ clubName(tie.homeClubId) }}
              <em class="cup-bracket__bye">{{ byeLabel }}</em>
            </div>
          </template>
          <template v-else>
            <div
              class="cup-bracket__team"
              :class="{
                'cup-bracket__team--win': tie.played && tie.winnerId === tie.homeClubId,
                'cup-bracket__team--lose': tie.played && tie.winnerId && tie.winnerId !== tie.homeClubId,
                'cup-bracket__team--user': tie.homeClubId === userClubId,
              }"
            >
              <span v-if="tie.homeClubId === userClubId" class="badge">{{ youLabel }}</span>
              <span class="cup-bracket__name">{{ clubName(tie.homeClubId) }}</span>
              <strong v-if="tie.played && tie.homeGoals != null" class="cup-bracket__score">{{ tie.homeGoals }}</strong>
              <span v-else-if="!tie.played" class="cup-bracket__tbd">{{ tbdLabel }}</span>
            </div>
            <div
              class="cup-bracket__team"
              :class="{
                'cup-bracket__team--win': tie.played && tie.winnerId === tie.awayClubId,
                'cup-bracket__team--lose': tie.played && tie.winnerId && tie.winnerId !== tie.awayClubId,
                'cup-bracket__team--user': tie.awayClubId === userClubId,
              }"
            >
              <span v-if="tie.awayClubId === userClubId" class="badge">{{ youLabel }}</span>
              <span class="cup-bracket__name">{{ clubName(tie.awayClubId) }}</span>
              <strong v-if="tie.played && tie.awayGoals != null" class="cup-bracket__score">{{ tie.awayGoals }}</strong>
              <span v-else-if="!tie.played" class="cup-bracket__tbd">{{ tbdLabel }}</span>
            </div>
            <footer v-if="!tie.played" class="cup-bracket__meta">{{ dayLabel(tie.scheduledDay) }}</footer>
          </template>
        </article>
      </div>
    </div>
  </div>
</template>
