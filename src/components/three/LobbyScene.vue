<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as THREE from "three";
import { createStage, type Stage } from "../../three/stage";
import { buildPitch, PITCH } from "../../three/pitch";
import { buildStadium } from "../../three/stadium";
import { buildPerson, type Person } from "../../three/person";

// Start-screen backdrop: your stadium, the coach on the touchline and the squad warming up.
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

  const touchline = PITCH.width / 2;
  const coach = buildPerson({ shirt: props.color, role: "coach" }, 3);
  coach.position.set(5.2, 0, touchline + 3.2);
  coach.rotation.y = Math.PI;
  scene.add(coach);
  const assistant = buildPerson({ shirt: props.color, role: "staff" }, 11);
  assistant.position.set(2.6, 0, touchline + 3.6);
  assistant.rotation.y = Math.PI + 0.4;
  scene.add(assistant);

  // Players jog laps of a warm-up circle in their own half.
  const centre = new THREE.Vector3(16, 0, 14);
  const squad: { person: Person; offset: number; radius: number }[] = [];
  for (let i = 0; i < 9; i++) {
    const person = buildPerson({ shirt: props.color, shorts: "#ffffff" }, i * 37 + 5);
    scene.add(person);
    squad.push({ person, offset: (i / 9) * Math.PI * 2, radius: 7 + (i % 3) * 1.2 });
  }
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true }));
  ball.castShadow = true;
  scene.add(ball);

  // Aim left of the action so the coach and squad sit in the right two-thirds, clear of the careers panel.
  const target = new THREE.Vector3(1, 1.6, 20);
  onTick((time) => {
    for (const { person, offset, radius } of squad) {
      const a = offset + time * 0.32;
      const x = centre.x + Math.cos(a) * radius;
      const z = centre.z + Math.sin(a) * radius;
      person.position.x = x;
      person.position.z = z;
      person.rotation.y = -a;
      person.animate(time, "jog");
    }
    coach.animate(time, "point");
    assistant.animate(time, "idle");
    ball.position.set(12 + Math.sin(time * 1.3) * 3, 0.11 + Math.abs(Math.sin(time * 2.6)) * 0.8, 24 + Math.cos(time * 1.3) * 1.5);
    // Slow sweep along the touchline from behind the dugout.
    const sweep = Math.sin(time * 0.05) * 0.18;
    camera.position.set(target.x + Math.sin(sweep) * 26, 4.6, target.z + Math.cos(sweep) * 26);
    camera.lookAt(target);
  });
}

onMounted(build);
watch(() => [props.color, props.capacity, props.night], build);
onBeforeUnmount(() => stage?.dispose());
</script>

<template>
  <canvas ref="canvas" class="lobby-scene" aria-hidden="true" />
</template>

<style scoped>
.lobby-scene {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}
</style>
