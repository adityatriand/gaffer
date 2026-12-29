<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { createStage, type Stage } from "../../three/stage";
import { buildPitch } from "../../three/pitch";
import { buildStadium } from "../../three/stadium";
import { buildPerson } from "../../three/person";

// Your ground from above, slowly circling; rebuilt when capacity (or the expansion preview) changes.
const props = defineProps<{ color: string; capacity: number; night: boolean }>();
const canvas = ref<HTMLCanvasElement>();
let stage: Stage | undefined;

function build() {
  stage?.dispose(false);
  if (!canvas.value) return;
  stage = createStage(canvas.value, { night: props.night });
  const { scene, camera, onTick } = stage;
  scene.add(buildPitch());
  scene.add(buildStadium({ capacity: props.capacity, color: props.color, night: props.night }));
  // A small training group so the pitch isn't empty.
  const group = Array.from({ length: 6 }, (_, i) => {
    const p = buildPerson({ shirt: props.color, shorts: "#ffffff" }, i * 19 + 2);
    scene.add(p);
    return p;
  });
  onTick((time) => {
    group.forEach((p, i) => {
      const a = time * 0.4 + (i / group.length) * Math.PI * 2;
      p.position.set(Math.cos(a) * 6, 0, Math.sin(a) * 6);
      p.rotation.y = -a;
      p.animate(time, "jog");
    });
    const orbit = time * 0.05 + 0.6;
    camera.position.set(Math.cos(orbit) * 105, 98, Math.sin(orbit) * 105);
    camera.lookAt(0, 0, 0);
  });
}

onMounted(build);
watch(() => [props.color, props.capacity, props.night], build);
onBeforeUnmount(() => stage?.dispose());
</script>

<template>
  <canvas ref="canvas" class="scene3d" aria-hidden="true" />
</template>

<style scoped>
.scene3d {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
