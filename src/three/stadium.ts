import * as THREE from "three";
import { PITCH } from "./pitch";

// Rows of seating for a capacity: grows a row per ~2,200 seats, a new tier every ten rows, so expansions show.
export function standRows(capacity: number): number[] {
  const total = Math.max(6, Math.round(6 + capacity / 2200));
  const tiers = Math.ceil(total / 10);
  return Array.from({ length: tiers }, (_, i) => Math.min(10, total - i * 10));
}

// Stands around the pitch sized by capacity, with a crowd in club colours, roofs and floodlights.
// `openNear` leaves out the stand on the +z side, where a broadcast camera sits.
export function buildStadium(opts: { capacity: number; color: string; night: boolean; openNear?: boolean }): THREE.Group {
  const group = new THREE.Group();
  const tierRows = standRows(opts.capacity);
  const step = { rise: 0.55, depth: 0.85 };
  const gap = 7; // pitch edge to first row
  const concrete = new THREE.MeshStandardMaterial({ color: 0xb7bec6, roughness: 0.9, flatShading: true });
  const seat = new THREE.MeshStandardMaterial({ color: new THREE.Color(opts.color).lerp(new THREE.Color(0x444444), 0.25), roughness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xe9edf1, roughness: 0.6, side: THREE.DoubleSide });

  const crowdColors = [new THREE.Color(opts.color), new THREE.Color(opts.color), new THREE.Color(0xffffff), new THREE.Color(0x2b3440), new THREE.Color(0xd9c6a5)];
  const fans: THREE.Matrix4[] = [];
  const fanColors: THREE.Color[] = [];
  const fill = Math.min(0.92, 0.35 + opts.capacity / 60000);

  // One stand: rows of seats stepping back and up, along a side of `length`, facing the pitch.
  const stand = (length: number, place: (g: THREE.Group) => void) => {
    const g = new THREE.Group();
    let y = 0;
    let z = 0;
    for (const rows of tierRows) {
      for (let r = 0; r < rows; r++) {
        const rowMesh = new THREE.Mesh(new THREE.BoxGeometry(length, step.rise, step.depth), r % 2 ? seat : concrete);
        rowMesh.position.set(0, y + step.rise / 2, z + step.depth / 2);
        rowMesh.receiveShadow = true;
        g.add(rowMesh);
        for (let x = -length / 2 + 0.6; x < length / 2 - 0.6; x += 0.75) {
          if (Math.random() > fill) continue;
          const m = new THREE.Matrix4().makeTranslation(x + (Math.random() - 0.5) * 0.2, y + step.rise + 0.3, z + step.depth * 0.45);
          fans.push(m);
          fanColors.push(crowdColors[Math.floor(Math.random() * crowdColors.length)]);
        }
        y += step.rise;
        z += step.depth;
      }
      // Concourse between tiers.
      y += 1.6;
      z += 1.2;
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(length, y + 3, 0.6), concrete);
    back.position.set(0, (y + 3) / 2, z + 0.3);
    g.add(back);
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(length, z + 4), roofMat);
    roof.rotation.x = -Math.PI / 2 + 0.12;
    roof.position.set(0, y + 3.2, z / 2 - 1);
    roof.castShadow = true;
    g.add(roof);
    // Fans live in the stand's space; bake its placement into each matrix once placed.
    g.userData.fanStart = fans.length;
    place(g);
    group.add(g);
    return g;
  };

  const halfL = PITCH.length / 2 + gap;
  const halfW = PITCH.width / 2 + gap;
  const placements: [number, (g: THREE.Group) => void][] = [
    [PITCH.length + 6, (g) => { g.position.set(0, 0, -halfW); g.rotation.y = Math.PI; }],
    [PITCH.length + 6, (g) => { g.position.set(0, 0, halfW); }],
    [PITCH.width + 6, (g) => { g.position.set(-halfL, 0, 0); g.rotation.y = -Math.PI / 2; }],
    [PITCH.width + 6, (g) => { g.position.set(halfL, 0, 0); g.rotation.y = Math.PI / 2; }],
  ];
  let start = 0;
  const fanGroups: [THREE.Group, number, number][] = [];
  for (const [i, [length, place]] of placements.entries()) {
    if (opts.openNear && i === 1) continue;
    const g = stand(length, place);
    fanGroups.push([g, start, fans.length]);
    start = fans.length;
  }

  const body = new THREE.BoxGeometry(0.45, 0.6, 0.35);
  const crowd = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ roughness: 0.9 }), fans.length);
  for (const [g, from, to] of fanGroups) {
    g.updateMatrix();
    for (let i = from; i < to; i++) crowd.setMatrixAt(i, g.matrix.clone().multiply(fans[i]));
  }
  fanColors.forEach((c, i) => crowd.setColorAt(i, c));
  crowd.instanceMatrix.needsUpdate = true;
  group.add(crowd);

  // Floodlight towers at the corners; lit up at night.
  const mast = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.5 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: opts.night ? 0xfff6d8 : 0x000000, emissiveIntensity: 2 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tower = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.7, 34, 8), mast);
      pole.position.y = 17;
      tower.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 0.6), lamp);
      head.position.set(0, 34, 0);
      head.lookAt(0, 0, 0);
      tower.add(head);
      tower.position.set(sx * (halfL + 8), 0, sz * (halfW + 8));
      head.lookAt(new THREE.Vector3(-sx * 30, -34, -sz * 30));
      group.add(tower);
      if (opts.night) {
        const light = new THREE.SpotLight(0xfff3d6, 450, 220, 0.6, 0.6, 1.2);
        light.position.set(sx * (halfL + 8), 34, sz * (halfW + 8));
        light.target.position.set(0, 0, 0);
        group.add(light, light.target);
      }
    }
  }

  // Running track colour band around the pitch.
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH.length + gap * 2 + 4, PITCH.width + gap * 2 + 4),
    new THREE.MeshStandardMaterial({ color: opts.night ? 0x1d3326 : 0x2f6b3c, roughness: 1 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.02;
  apron.receiveShadow = true;
  group.add(apron);
  return group;
}
