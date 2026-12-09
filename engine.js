// Engine: renderer, post effects, quality levels, the sun, the sky, and the frame loop.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { loadSky, wind, gradeShader, useRenderer, updateLOD } from "./kit.js";

export const params = new URLSearchParams(location.search);

// quality: tablets start at medium; a device that cannot hold 30 frames a second steps down once and remembers it
const LEVELS = ["low", "medium", "high"];
const pickLevel = v => (LEVELS.includes(v) ? v : null);
export const LEVEL = pickLevel(params.get("q")) || pickLevel(localStorage.getItem("paperSkyQuality")) || (/Android|Mobi|Tablet/i.test(navigator.userAgent) ? "medium" : "high");
export const Q = {
  high: { pr: 1.5, trees: 1, grass: 1, shadow: 2048, water: 512, seg: 1, bloom: true, msaa: 4 },
  medium: { pr: 1.1, trees: 0.6, grass: 0.45, shadow: 1024, water: 256, seg: 0.75, bloom: true, msaa: 2 },
  low: { pr: 0.85, trees: 0.35, grass: 0.2, shadow: 1024, water: 256, seg: 0.55, bloom: false, msaa: 0 },
}[LEVEL] || {};
window.__quality = LEVEL;

export function createEngine({ fov = 52, near = 1, far = 20000, dof = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  const PR_MAX = Math.min(Q.pr, devicePixelRatio), PR_MIN = Math.min(PR_MAX, 0.6); let pr = PR_MAX;
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9;
  document.body.prepend(renderer.domElement);
  useRenderer(renderer);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, near, far);
  const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { samples: Q.msaa, type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, rt); composer.setPixelRatio(pr);
  composer.addPass(new RenderPass(scene, camera));
  const bokeh = dof ? new BokehPass(scene, camera, { focus: 22, aperture: 0.00045, maxblur: 0.012 }) : null;
  if (bokeh) composer.addPass(bokeh);
  if (Q.bloom) composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.16, 0.4, 0.97));
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(gradeShader); composer.addPass(grade);
  addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });

  const sunDir = new THREE.Vector3(0.5, 0.7, 0.3).normalize();
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  const sc = sun.shadow.camera; sc.left = -140; sc.right = 140; sc.top = 140; sc.bottom = -140; sc.near = 1; sc.far = 1400;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.8;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbfe0ff, 0x4a6a24, 0.15); scene.add(hemi);
  const snap = 280 / Q.shadow * 4, sp = new THREE.Vector3();   // move the shadow area in whole steps so its edges do not shimmer
  const aimSun = p => { sp.set(Math.round(p.x / snap) * snap, Math.round(p.y / snap) * snap, Math.round(p.z / snap) * snap); sun.position.copy(sp).addScaledVector(sunDir, 600); sun.target.position.copy(sp); };

  async function sky(file = "kloofendal_48d_partly_cloudy_puresky_2k.hdr", minUp = 0.35) {
    const s = await loadSky(renderer, scene, "assets/tex/" + file);
    sunDir.copy(s.sun); if (sunDir.y < minUp) { sunDir.y = minUp; sunDir.normalize(); }
    scene.environmentIntensity = 0.75;
    const hz = s.horizon.clone(); hz.multiplyScalar(0.92 / Math.max(hz.r, hz.g, hz.b));
    return hz;
  }

  const updates = [];
  const clock = new THREE.Clock();
  let frames = 0, from = 0;
  function start() {
    renderer.setAnimationLoop(() => {
      const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
      wind.value = t;
      for (const f of updates) { try { f(dt, t); } catch (err) { console.error(err); } }
      if (E.direct) renderer.render(scene, camera); else composer.render();
      updateLOD(camera);
      // keep it smooth without ever reloading mid-flight: lower the render resolution when frames drop, raise it again when there is room;
      // a device that sits at the floor plays the next screen one quality level lower
      frames++;
      if (t > 2) { if (!from) { from = performance.now(); frames = 0; } else if (performance.now() - from > 2000) {
        const fps = frames / (performance.now() - from) * 1000; from = performance.now(); frames = 0;
        const was = pr;
        if (fps < 27 && pr > PR_MIN) pr = Math.max(PR_MIN, pr - 0.15);
        else if (fps > 52 && pr < PR_MAX) pr = Math.min(PR_MAX, pr + 0.1);
        if (pr !== was) { renderer.setPixelRatio(pr); composer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); }
        if (fps < 24 && pr === PR_MIN && !params.get("q")) { const i = LEVELS.indexOf(LEVEL); if (i > 0) localStorage.setItem("paperSkyQuality", LEVELS[i - 1]); }
        window.__fps = Math.round(fps); window.__pr = pr;
      } }
    });
    window.__ready = true;
    // keep the screen awake while flying by tilt alone; and never judge speed across a hidden spell
    const wake = () => { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request("screen").catch(() => {}); };
    wake(); document.addEventListener("visibilitychange", () => { from = 0; frames = 0; clock.getDelta(); wake(); });
  }
  const E = { renderer, scene, camera, composer, grade, bokeh, sun, sunDir, hemi, aimSun, sky, updates, start };
  if (params.has("debug")) window.__E = E;
  return E;
}
