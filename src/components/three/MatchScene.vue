<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as THREE from "three";
import { createStage, type Stage } from "../../three/stage";
import { buildPitch, PITCH } from "../../three/pitch";
import { buildStadium } from "../../three/stadium";
import { buildPerson, type Person } from "../../three/person";
import { formationSlots, type FormationSlot } from "../../engine/tactics";
import type { Formation, MatchEventKind } from "../../engine/types";

// The live match in 3D: both XIs in their formations, the ball moving between them, and each key event
// (shot, goal, save, miss, corner) acted out. The engine has no positions, so moments are staged from the shape.
type Side = "home" | "away";
const props = defineProps<{
  homeColor: string;
  awayColor: string;
  homeFormation: Formation;
  awayFormation: Formation;
  capacity: number;
  night: boolean;
  event?: { id: string; kind: MatchEventKind; side: Side };
}>();

const canvas = ref<HTMLCanvasElement>();
let stage: Stage | undefined;
let react: ((kind: MatchEventKind, side: Side) => void) | undefined;
let reform: (() => void) | undefined;

type Man = { person: Person; base: THREE.Vector3; slot: FormationSlot; side: Side; phase: number };

// Slots are 0–100 across (x) and 0–100 from attack (0) to own goal (100). Home attacks +x, away attacks −x.
function toPitch(slot: FormationSlot, side: Side) {
  const depth = (100 - slot.y) / 100;
  const x = -PITCH.length / 2 + 3 + depth * (PITCH.length / 2 - 6);
  const z = (slot.x / 100 - 0.5) * PITCH.width * 0.82;
  return side === "home" ? new THREE.Vector3(x, 0, z) : new THREE.Vector3(-x, 0, -z);
}

function build() {
  stage?.dispose(false);
  if (!canvas.value) return;
  stage = createStage(canvas.value, { night: props.night });
  const { scene, camera, onTick } = stage;
  scene.add(buildPitch());
  scene.add(buildStadium({ capacity: props.capacity, color: props.homeColor, night: props.night, openNear: true }));

  const men: Man[] = [];
  for (const side of ["home", "away"] as const) {
    const slots = formationSlots(side === "home" ? props.homeFormation : props.awayFormation);
    const color = side === "home" ? props.homeColor : props.awayColor;
    slots.forEach((slot, i) => {
      const keeper = slot.position === "GK";
      const person = buildPerson(
        { shirt: keeper ? (side === "home" ? "#e8b923" : "#2bbbad") : color, shorts: keeper ? "#1b1f26" : side === "home" ? "#ffffff" : "#1b1f26" },
        i * 13 + (side === "home" ? 1 : 500),
      );
      const base = toPitch(slot, side);
      person.position.copy(base);
      scene.add(person);
      men.push({ person, base, slot, side, phase: i * 1.7 });
    });
  }

  // A formation change mid-match: players jog to their new slots (the tick loop lerps toward `base`).
  reform = () => {
    for (const side of ["home", "away"] as const) {
      const slots = formationSlots(side === "home" ? props.homeFormation : props.awayFormation);
      const team = men.filter((m) => m.side === side);
      team.forEach((m, i) => {
        const slot = slots[i] ?? m.slot;
        m.slot = slot;
        m.base = toPitch(slot, side);
      });
    }
  };

  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true }));
  ball.castShadow = true;
  scene.add(ball);

  // Ball flight: from → to over `dur` seconds with an arc; possession drifts between teammates when idle.
  let from = new THREE.Vector3();
  let to = new THREE.Vector3();
  let start = 0;
  let dur = 1;
  let arc = 1;
  let owner: Man = men.find((m) => m.side === "home" && m.slot.position === "MF") ?? men[0];
  let celebrate: { side: Side; until: number } | undefined;
  let scripted = 0; // until when an event moment owns the ball
  let now = 0;

  const kick = (target: THREE.Vector3, seconds: number, height: number) => {
    from = ball.position.clone();
    to = target.clone();
    start = now;
    dur = seconds;
    arc = height;
  };
  const goalOf = (side: Side) => new THREE.Vector3(side === "home" ? PITCH.length / 2 : -PITCH.length / 2, 0, 0);
  const pick = (side: Side, pos: FormationSlot["position"]) => {
    const pool = men.filter((m) => m.side === side && m.slot.position === pos);
    return pool[Math.floor(Math.random() * pool.length)] ?? men[0];
  };

  react = (kind, side) => {
    const shooter = pick(side, Math.random() < 0.7 ? "FW" : "MF");
    const goal = goalOf(side);
    const keeper = pick(side === "home" ? "away" : "home", "GK");
    ball.position.set(shooter.person.position.x + (side === "home" ? 1 : -1), 0.22, shooter.person.position.z);
    owner = shooter;
    if (kind === "goal") {
      kick(new THREE.Vector3(goal.x + (side === "home" ? 1 : -1), 1.4, (Math.random() - 0.5) * 5), 0.9, 1.5);
      celebrate = { side, until: now + 4 };
      scripted = now + 4.2;
    } else if (kind === "save") {
      kick(keeper.person.position.clone().setY(1.2), 0.8, 1);
      owner = keeper;
      scripted = now + 1.6;
    } else if (kind === "shot" || kind === "miss") {
      kick(new THREE.Vector3(goal.x + (side === "home" ? 3 : -3), 2.6, (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 4)), 1, 2.5);
      scripted = now + 1.8;
    } else if (kind === "corner") {
      ball.position.set(goal.x - (side === "home" ? 0.5 : -0.5), 0.22, PITCH.width / 2 - 0.5);
      kick(new THREE.Vector3(goal.x - (side === "home" ? 9 : -9), 2.5, 0), 1.4, 6);
      scripted = now + 2.4;
    }
  };

  let nextPass = 1;
  onTick((time) => {
    now = time;
    // Idle play: short passes within the side in possession, sometimes turning it over.
    if (time > scripted && time > nextPass) {
      const side: Side = Math.random() < 0.15 ? (owner.side === "home" ? "away" : "home") : owner.side;
      const mates = men.filter((m) => m.side === side && m.slot.position !== "GK" && m !== owner);
      owner = mates[Math.floor(Math.random() * mates.length)] ?? owner;
      kick(owner.person.position.clone().setY(0.22), 1.1, 0.4);
      nextPass = time + 1.6 + Math.random() * 1.2;
    }
    const t = Math.min((time - start) / dur, 1);
    ball.position.lerpVectors(from, to, t);
    ball.position.y = Math.max(0.22, THREE.MathUtils.lerp(from.y, to.y, t) + Math.sin(Math.PI * t) * arc);
    ball.rotation.x += 0.2;

    // Players drift with play: shift toward the ball's half and sway around their slot.
    const pull = ball.position.x * 0.35;
    for (const m of men) {
      const party = celebrate && celebrate.until > time && m.side === celebrate.side;
      const target = m.base.clone();
      if (m.slot.position !== "GK") target.x += pull;
      target.x += Math.sin(time * 0.6 + m.phase) * 1.5;
      target.z += Math.cos(time * 0.5 + m.phase) * 1.5;
      if (party) target.lerp(goalOf(m.side).setX(goalOf(m.side).x * 0.8), 0.6);
      const moving = m.person.position.distanceTo(target) > 0.4;
      m.person.position.lerp(target, 0.04);
      m.person.lookAt(party ? camera.position.clone().setY(0) : ball.position.clone().setY(0));
      m.person.animate(time, moving || party ? "jog" : "idle");
      if (party) m.person.position.y = Math.abs(Math.sin(time * 6 + m.phase)) * 0.5;
    }

    // Broadcast camera along the side, following the ball.
    camera.position.lerp(new THREE.Vector3(ball.position.x * 0.55, 27, 56), 0.03);
    camera.lookAt(ball.position.x * 0.7, 0, 0);
  });
}

onMounted(build);
watch(() => [props.homeColor, props.awayColor, props.night], build);
watch(() => [props.homeFormation, props.awayFormation], () => reform?.());
watch(() => props.event?.id, () => props.event && react?.(props.event.kind, props.event.side));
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
