// Engine: renderer, post effects, quality levels, the sun, the sky, and the frame loop.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { loadSky, wind, gradeShader, useRenderer, updateLOD } from "./kit.js";

import { params, LEVEL, LEVELS, Q } from "./quality.js";
export { params, LEVEL, Q };

export function createEngine({ fov = 52, near = 1, far = 20000, dof = false } = {}) {
  const lite = Q.lite;
  // on a tablet the browser's own anti-aliasing is nearly free; the full path does its own in the effect chain
  const renderer = new THREE.WebGLRenderer({ antialias: lite, powerPreference: "high-performance", stencil: false });
  renderer.setClearColor(0x2b4058, 1);
  const budget = () => Math.sqrt(Q.px / (innerWidth * innerHeight));
  const PR_MAX = Math.min(Q.pr, devicePixelRatio, budget()), PR_MIN = Math.min(PR_MAX, Math.max(0.45, budget() * 0.6));
  // the drawing resolution is chosen once per screen and never changed while playing: on Android, resizing the drawing surface mid-game shows a
  // blank (white) frame. What this device managed last time is remembered, and the next screen opens at that
  const PR_KEY = "paperSky.pr." + LEVEL, saved = Number(localStorage.getItem(PR_KEY));
  let pr = saved > 0 ? Math.min(PR_MAX, Math.max(PR_MIN, saved)) : Q.lite ? PR_MIN + (PR_MAX - PR_MIN) * 0.6 : PR_MAX;
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = lite ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9;
  document.body.prepend(renderer.domElement);
  useRenderer(renderer);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, near, far);
  let composer = null, bokeh = null, grade;
  if (!lite) {
    const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { samples: Q.msaa, type: THREE.HalfFloatType });
    composer = new EffectComposer(renderer, rt); composer.setPixelRatio(pr);
    composer.addPass(new RenderPass(scene, camera));
    bokeh = dof ? new BokehPass(scene, camera, { focus: 22, aperture: 0.00045, maxblur: 0.012 }) : null;
    if (bokeh) composer.addPass(bokeh);
    if (Q.bloom) composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.16, 0.4, 0.97));
    composer.addPass(new OutputPass());
    grade = new ShaderPass(gradeShader); composer.addPass(grade);
  } else {
    // the lean path keeps the same knobs; the vignette is a CSS layer the screen compositor draws for free
    grade = { uniforms: { sat: { value: 1.1 }, con: { value: 1.06 }, vig: { value: 0.28 }, warm: { value: new THREE.Vector3(1, 1, 1) } } };
    const v = document.createElement("div");
    v.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:0;background:radial-gradient(ellipse 80% 90% at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,.32) 100%)";
    document.body.insertBefore(v, renderer.domElement.nextSibling);
  }
  const resize = () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); if (composer) { composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight); } };
  let pending = 0;
  let lastW = innerWidth, lastH = innerHeight;
  addEventListener("resize", () => { if (innerWidth === lastW && innerHeight === lastH) return; lastW = innerWidth; lastH = innerHeight; pending = pr; });   // only a real change of window size (turning the tablet) resizes now

  const sunDir = new THREE.Vector3(0.5, 0.7, 0.3).normalize();
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  const sc = sun.shadow.camera, SB = lite ? 90 : 140; sc.left = -SB; sc.right = SB; sc.top = SB; sc.bottom = -SB; sc.near = 1; sc.far = 1400;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.8;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbfe0ff, 0x4a6a24, 0.15); scene.add(hemi);
  const snap = SB * 2 / Q.shadow * 4, sp = new THREE.Vector3();   // move the shadow area in whole steps so its edges do not shimmer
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
  let frames = 0, from = 0, good = 0, slow = 0;
  function start() {
    // a resolution change waits for the start of the next frame: resizing after drawing wipes the finished frame (a white flash)
    renderer.setAnimationLoop(() => {
      const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
      if (pending) { pr = pending; pending = 0; resize(); }
      wind.value = t;
      for (const f of updates) { try { f(dt, t); } catch (err) { console.error(err); } }
      if (E.direct || !composer) renderer.render(scene, camera); else composer.render();
      updateLOD(camera);
      // watch the frame rate: when frames drop or there is room, the next screen opens at a lower or higher resolution.
      // Measured over two seconds with wide margins, so it settles instead of see-sawing; a device that sits at the floor plays the next screen one level lower
      frames++;
      if (t > 2) { if (!from) { from = performance.now(); frames = 0; } else if (performance.now() - from > 2000) {
        const fps = frames / (performance.now() - from) * 1000; from = performance.now(); frames = 0;
        let want = pr;
        if (fps < 40 && pr > PR_MIN) { want = Math.max(PR_MIN, pr * (fps < 28 ? 0.8 : 0.9)); good = 0; }
        else if (fps > 56 && pr < PR_MAX && ++good > 3) { want = Math.min(PR_MAX, pr * 1.1); good = 0; }
        if (fps <= 56) good = 0;
        if (Math.abs(want - pr) > 0.01) localStorage.setItem(PR_KEY, want.toFixed(3));   // used when the next screen opens, never now
        if (fps < 28 && pr <= PR_MIN + 0.01 && ++slow > 3 && !params.get("q")) { const i = LEVELS.indexOf(LEVEL); if (i > 0) localStorage.setItem("paperSkyQuality", LEVELS[i - 1]); }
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
