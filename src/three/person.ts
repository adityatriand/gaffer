import * as THREE from "three";

export type PersonLook = {
  shirt: string;
  shorts?: string;
  socks?: string;
  skin?: string;
  hair?: string;
  role?: "player" | "coach" | "staff";
};

export type Person = THREE.Group & { animate: (time: number, mode: "jog" | "idle" | "point") => void };

const SKINS = ["#f1c9a5", "#d9a37c", "#b57b52", "#8a5a3b", "#5e3b26"];
const HAIRS = ["#1b1410", "#3b2516", "#6b4423", "#a87b4f", "#121212"];

const pick = <T,>(list: T[], seed: number) => list[Math.abs(Math.floor(seed)) % list.length];

// A low-poly person about 1.8 m tall. Players wear the kit; the coach wears a long dark coat; staff a club polo.
export function buildPerson(look: PersonLook, seed = Math.random() * 1000): Person {
  const group = new THREE.Group() as Person;
  const mat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, flatShading: true });
  const skin = mat(look.skin ?? pick(SKINS, seed));
  const hair = mat(look.hair ?? pick(HAIRS, seed * 7));
  const role = look.role ?? "player";
  const top = mat(role === "coach" ? "#1f2733" : look.shirt);
  const bottom = mat(role === "player" ? look.shorts ?? "#ffffff" : "#2a2f38");
  const socks = mat(role === "player" ? look.socks ?? look.shirt : "#1a1d22");

  const part = (geo: THREE.BufferGeometry, material: THREE.Material, y: number, parent: THREE.Object3D = group) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.y = y;
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // Legs hang from hip pivots so they can swing.
  const legs = [-0.13, 0.13].map((x) => {
    const hip = new THREE.Group();
    hip.position.set(x, 0.95, 0);
    group.add(hip);
    part(new THREE.CylinderGeometry(0.085, 0.075, 0.42, 6), bottom, -0.21, hip);
    part(new THREE.CylinderGeometry(0.07, 0.06, 0.48, 6), role === "player" ? socks : bottom, -0.66, hip);
    const boot = part(new THREE.BoxGeometry(0.11, 0.07, 0.24), mat("#15181d"), -0.92, hip);
    boot.position.z = 0.05;
    return hip;
  });

  const torsoLength = role === "coach" ? 0.78 : 0.58;
  const torso = part(new THREE.CylinderGeometry(0.2, role === "coach" ? 0.24 : 0.17, torsoLength, 7), top, 0.95 + 0.6 - torsoLength / 2 + (role === "coach" ? -0.05 : 0));
  torso.position.y = role === "coach" ? 1.2 : 1.25;
  part(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 6), skin, 1.58);
  const head = part(new THREE.IcosahedronGeometry(0.13, 1), skin, 1.72);
  const cap = part(new THREE.SphereGeometry(0.135, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2.2), hair, 1.74);
  cap.rotation.x = -0.15;

  const arms = [-1, 1].map((side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.25, 1.5, 0);
    group.add(shoulder);
    part(new THREE.CylinderGeometry(0.055, 0.05, 0.32, 6), top, -0.16, shoulder);
    part(new THREE.CylinderGeometry(0.048, 0.042, 0.3, 6), role === "player" ? skin : top, -0.46, shoulder);
    part(new THREE.IcosahedronGeometry(0.05, 0), skin, -0.63, shoulder);
    return shoulder;
  });

  const phase = seed % (Math.PI * 2);
  group.animate = (time, mode) => {
    const t = time * (mode === "jog" ? 9 : 1.6) + phase;
    if (mode === "jog") {
      const swing = Math.sin(t) * 0.75;
      legs[0].rotation.x = swing;
      legs[1].rotation.x = -swing;
      arms[0].rotation.x = -swing * 0.8;
      arms[1].rotation.x = swing * 0.8;
      group.position.y = Math.abs(Math.sin(t)) * 0.06;
    } else {
      legs[0].rotation.x = legs[1].rotation.x = 0;
      arms[0].rotation.x = Math.sin(t) * 0.05;
      arms[1].rotation.x = mode === "point" ? -1.3 + Math.sin(t * 2) * 0.15 : -Math.sin(t) * 0.05;
      head.rotation.y = Math.sin(t * 0.5) * 0.4;
      group.position.y = 0;
    }
  };
  return group;
}
