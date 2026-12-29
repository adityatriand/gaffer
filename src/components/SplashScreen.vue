<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useUiStore } from "../store/uiStore";
import { playSplashSound } from "../lib/splashSound";

// Launch splash: the logo's centre circle draws itself into a G, the ball drops onto the spot with a whistle,
// then the name and tagline rise in. Skipped entirely with Reduce Motion.
const DURATION_MS = 3000;
const ui = useUiStore();
const shown = ref(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
const name = "GAFFER".split("");

onMounted(() => {
  if (!shown.value) return;
  playSplashSound(1.42, 0.9);
  window.setTimeout(() => (shown.value = false), DURATION_MS);
});
</script>

<template>
  <div v-if="shown" class="splash" aria-label="Gaffer">
    <svg class="splash__logo" viewBox="100 100 824 824" aria-hidden="true">
      <defs>
        <linearGradient id="splash-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#2BB566" />
          <stop offset="1" stop-color="#0A5A31" />
        </linearGradient>
        <radialGradient id="splash-ball" cx="0.38" cy="0.34" r="0.75">
          <stop offset="0" stop-color="#FFE38A" />
          <stop offset="1" stop-color="#E0A51C" />
        </radialGradient>
        <clipPath id="splash-tile"><rect x="100" y="100" width="824" height="824" rx="190" /></clipPath>
      </defs>
      <g class="splash__tile">
        <rect x="100" y="100" width="824" height="824" rx="190" fill="url(#splash-bg)" />
        <g clip-path="url(#splash-tile)" fill="#FFFFFF" fill-opacity="0.05">
          <rect v-for="i in 4" :key="i" :x="100 + (i - 1) * 206" y="100" width="103" height="824" />
        </g>
        <path
          class="splash__g"
          d="M674.6 349.4 A230 230 0 1 0 742 512 L620 512"
          pathLength="1"
          fill="none"
          stroke="#FFFFFF"
          stroke-width="92"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <circle class="splash__ball" cx="512" cy="512" r="52" fill="url(#splash-ball)" />
      </g>
    </svg>
    <h1 class="splash__name">
      <span v-for="(letter, i) in name" :key="i" :style="{ animationDelay: `${1.35 + i * 0.06}s` }">{{ letter }}</span>
    </h1>
    <p class="splash__tagline">{{ ui.t("splash.tagline") }}</p>
  </div>
</template>

<style scoped>
.splash {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1.4rem;
  background: radial-gradient(circle at 50% 40%, var(--bg-1), var(--bg-0) 70%);
  animation: splash-out 0.4s ease-in 2.6s forwards;
}

.splash__logo {
  width: 168px;
  height: 168px;
  overflow: visible;
}

.splash__tile {
  transform-origin: 512px 512px;
  animation: tile-pop 0.45s cubic-bezier(0.2, 1.4, 0.4, 1) both;
}

.splash__g {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: draw 0.75s ease-out 0.35s forwards;
}

.splash__ball {
  opacity: 0;
  animation: ball-drop 0.55s ease-in 0.9s forwards;
}

.splash__name {
  display: flex;
  margin: 0;
  color: var(--gold);
  font-size: 3rem;
  font-weight: 800;
  letter-spacing: 0.22em;
}

.splash__name span {
  opacity: 0;
  animation: rise 0.4s ease-out forwards;
}

.splash__tagline {
  margin: 0;
  color: var(--muted);
  font-size: 1.05rem;
  opacity: 0;
  animation: fade 0.5s ease-out 1.85s forwards;
}

@keyframes tile-pop {
  from { opacity: 0; transform: scale(0.6); }
  to { opacity: 1; transform: scale(1); }
}

@keyframes draw {
  to { stroke-dashoffset: 0; }
}

/* Falls onto the centre spot, lands with the whistle, then two small bounces. */
@keyframes ball-drop {
  0% { opacity: 1; transform: translateY(-420px); }
  70% { transform: translateY(0); }
  82% { transform: translateY(-46px); }
  92% { transform: translateY(0); }
  96% { transform: translateY(-12px); }
  100% { opacity: 1; transform: translateY(0); }
}

@keyframes rise {
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes fade {
  to { opacity: 1; }
}

@keyframes splash-out {
  to { opacity: 0; visibility: hidden; }
}
</style>
