import * as THREE from "three";

export type Tick = (time: number, delta: number) => void;

export type Stage = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  onTick: (fn: Tick) => void;
  /** `final`: the canvas is going away, so free the GL context. Rebuilding on the same canvas must keep it. */
  dispose: (final?: boolean) => void;
};

// Renderer, camera, lights and the render loop for one canvas. The loop pauses while the window is hidden;
// with Reduce Motion it renders a single still frame.
export function createStage(canvas: HTMLCanvasElement, opts: { night: boolean }): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const sky = opts.night ? 0x0b1422 : 0xcfe3f2;
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.Fog(sky, 120, 260);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 600);

  scene.add(new THREE.HemisphereLight(opts.night ? 0x6d85a8 : 0xffffff, opts.night ? 0x0d1a12 : 0x5c7a52, opts.night ? 0.55 : 1.1));
  const sun = new THREE.DirectionalLight(opts.night ? 0xdfe8ff : 0xfff3df, opts.night ? 1.6 : 2.4);
  sun.position.set(-40, 70, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 60, bottom: -60, near: 10, far: 220 });
  scene.add(sun);

  const ticks: Tick[] = [];
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clock = new THREE.Clock();
  let frame = 0;

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  function loop() {
    const delta = Math.min(clock.getDelta(), 0.05);
    const time = clock.elapsedTime;
    for (const tick of ticks) tick(time, delta);
    renderer.render(scene, camera);
    if (!still && !document.hidden) frame = requestAnimationFrame(loop);
  }
  const onVisibility = () => {
    if (!document.hidden && !still) {
      cancelAnimationFrame(frame);
      clock.getDelta();
      frame = requestAnimationFrame(loop);
    }
  };
  document.addEventListener("visibilitychange", onVisibility);
  frame = requestAnimationFrame(loop);

  return {
    scene,
    camera,
    onTick: (fn) => ticks.push(fn),
    dispose(final = true) {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibility);
      observer.disconnect();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const mat of mats) {
          (mat as THREE.MeshStandardMaterial).map?.dispose();
          mat.dispose();
        }
      });
      renderer.dispose();
      // Free the GL context now (WebKit caps live contexts), but never before a rebuild: a lost context can't be reused.
      if (final) renderer.forceContextLoss();
    },
  };
}
