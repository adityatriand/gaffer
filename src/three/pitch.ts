import * as THREE from "three";

export const PITCH = { length: 105, width: 68 };

// A full-size pitch (1 unit = 1 m) with mowing stripes and markings drawn onto a canvas texture.
export function buildPitch(): THREE.Group {
  const group = new THREE.Group();
  const px = 12; // texture pixels per metre
  const margin = 6;
  const W = (PITCH.length + margin * 2) * px;
  const H = (PITCH.width + margin * 2) * px;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const bands = 14;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 ? "#3d9a4c" : "#46a957";
    ctx.fillRect((i * W) / bands, 0, W / bands + 1, H);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.92)";
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.lineWidth = 0.14 * px;
  const x0 = margin * px;
  const y0 = margin * px;
  const L = PITCH.length * px;
  const Wd = PITCH.width * px;
  const m = (v: number) => v * px;
  ctx.strokeRect(x0, y0, L, Wd);
  ctx.beginPath();
  ctx.moveTo(x0 + L / 2, y0);
  ctx.lineTo(x0 + L / 2, y0 + Wd);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x0 + L / 2, y0 + Wd / 2, m(9.15), 0, Math.PI * 2);
  ctx.stroke();
  const spot = (x: number, y: number) => {
    ctx.beginPath();
    ctx.arc(x, y, m(0.25), 0, Math.PI * 2);
    ctx.fill();
  };
  spot(x0 + L / 2, y0 + Wd / 2);
  for (const side of [0, 1]) {
    const dir = side ? -1 : 1;
    const gx = side ? x0 + L : x0;
    ctx.strokeRect(side ? gx - m(16.5) : gx, y0 + Wd / 2 - m(20.16), m(16.5), m(40.32));
    ctx.strokeRect(side ? gx - m(5.5) : gx, y0 + Wd / 2 - m(9.16), m(5.5), m(18.32));
    spot(gx + dir * m(11), y0 + Wd / 2);
    ctx.beginPath();
    ctx.arc(gx + dir * m(11), y0 + Wd / 2, m(9.15), side ? Math.PI - 0.93 : -0.93, side ? Math.PI + 0.93 : 0.93);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH.length + margin * 2, PITCH.width + margin * 2),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.95 }),
  );
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  group.add(grass);

  // Goals: white posts and crossbar with a light net box.
  const post = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
  const net = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, side: THREE.DoubleSide });
  for (const side of [-1, 1]) {
    const goal = new THREE.Group();
    const bar = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), post);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      goal.add(mesh);
    };
    bar(0.12, 2.44, 0.12, 0, 1.22, -3.66);
    bar(0.12, 2.44, 0.12, 0, 1.22, 3.66);
    bar(0.12, 0.12, 7.44, 0, 2.44, 0);
    const netBox = new THREE.Mesh(new THREE.BoxGeometry(2, 2.44, 7.32), net);
    netBox.position.set(side * 1, 1.22, 0);
    goal.add(netBox);
    goal.position.x = (side * PITCH.length) / 2;
    group.add(goal);
  }
  return group;
}
