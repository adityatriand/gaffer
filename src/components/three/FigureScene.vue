<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as THREE from "three";
import { createStage, type Stage } from "../../three/stage";
import { buildPerson, type PersonLook } from "../../three/person";

// One person on a slow turntable: a player in your kit, or a coach / staff member.
const props = defineProps<{ look: PersonLook; seed: number; night: boolean }>();
const canvas = ref<HTMLCanvasElement>();
let stage: Stage | undefined;

function build() {
  stage?.dispose(false);
  if (!canvas.value) return;
  stage = createStage(canvas.value, { night: props.night });
  const { scene, camera, onTick } = stage;
  scene.background = null;
  scene.fog = null;
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 0.95, 0.08, 40),
    new THREE.MeshStandardMaterial({ color: props.night ? 0x1d3326 : 0x46a957, roughness: 0.9 }),
  );
  disc.position.y = -0.04;
  disc.receiveShadow = true;
  scene.add(disc);
  const person = buildPerson(props.look, props.seed);
  scene.add(person);
  camera.position.set(0, 1.25, 3.6);
  camera.lookAt(0, 0.95, 0);
  onTick((time) => {
    person.rotation.y = Math.sin(time * 0.5) * 0.7;
    person.animate(time, "idle");
  });
}

onMounted(build);
watch(() => [props.look, props.seed, props.night], build, { deep: true });
onBeforeUnmount(() => stage?.dispose());
</script>

<template>
  <canvas ref="canvas" class="figure3d" aria-hidden="true" />
</template>

<style scoped>
.figure3d {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
