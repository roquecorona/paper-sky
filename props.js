// Props: the folded paper plane, hot air balloons, cloth flags and a lawn of grass blades.
import * as THREE from "three";
import { Q } from "./quality.js";
import { wind } from "./kit.js";

const rnd = (a, b) => a + Math.random() * (b - a);
function star(g, x, y, r1, r2) { g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? r2 : r1, a = i / 10 * Math.PI * 2 - Math.PI / 2; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); g.fill(); }

// ---------------------------------------------------------------- the folds: how each one looks and how it flies
// trim: the speed (m/s) it glides best at; ld: how far forward it goes for each meter it sinks
export const FOLDS = {
  dart:   { name: "Dart",   sub: "Super fast",  span: 1.72, nose: -3.4, sweep: 0.2,  winglet: 0.38, speed: 0.9,  glide: 0.5,  tricks: 0.4,  trim: 9.5, ld: 6.0, svg: "M4 27 L88 20 L88 34 Z M4 27 L60 27" },
  glider: { name: "Glider", sub: "Floats far",  span: 2.65, nose: -2.5, sweep: 0.5,  winglet: 0.18, speed: 0.5,  glide: 0.95, tricks: 0.45, trim: 6.2, ld: 6.6, svg: "M6 27 L60 6 L86 27 L60 48 Z M6 27 L86 27" },
  stunt:  { name: "Stunt",  sub: "Loops!",      span: 2.0,  nose: -2.8, sweep: 0.34, winglet: 0.62, speed: 0.65, glide: 0.6,  tricks: 0.95, trim: 7.6, ld: 5.6, svg: "M6 27 L46 8 L86 14 L86 40 L46 46 Z M6 27 L86 27" },
  jet:    { name: "Jet",    sub: "Rocket nose", span: 1.4,  nose: -4.0, sweep: 0.12, winglet: 0.5,  speed: 1.0,  glide: 0.38, tricks: 0.55, trim: 11,  ld: 5.4, svg: "M2 27 L88 22 L88 32 Z M2 27 L70 27 M70 22 L80 12 L86 22" },
  eagle:  { name: "Eagle",  sub: "Giant wings", span: 3.1,  nose: -2.2, sweep: 0.62, winglet: 0.1,  speed: 0.4,  glide: 1.0,  tricks: 0.3,  trim: 5.6, ld: 7.2, svg: "M8 27 L50 2 L88 18 L88 36 L50 52 Z M8 27 L88 27" },
};
export const PATTERNS = { plain: "Plain", stripes: "Stripes", dots: "Dots", flames: "Flames", checks: "Checks", zigzag: "Zigzag", stars: "Stars", camo: "Camo" };

// how a saved design actually flies: the fold sets the base, a paperclip on the nose adds speed and steadiness, wingtips change the tricks
export function flight(d = {}) {
  const F = FOLDS[d.fold] || FOLDS.dart, o = { ...F };
  if (d.clip) { o.speed = Math.min(1, o.speed + 0.15); o.trim *= 1.08; o.ld *= 0.94; o.glide = Math.max(0.1, o.glide - 0.06); o.steady = 1; }
  if (d.tips === "down") { o.tricks = Math.min(1, o.tricks + 0.2); o.glide = Math.max(0.1, o.glide - 0.05); }
  if (d.tips === "flat") { o.glide = Math.min(1, o.glide + 0.05); o.ld *= 1.04; o.tricks = Math.max(0.1, o.tricks - 0.1); }
  return o;
}

// ---------------------------------------------------------------- paper: fibres, a pattern in the ink color, a sticker on each wing; a bump map from the same fibres
let FIB = null;   // the paper fibres are the same on every plane: draw them once
function fibres() {
  if (FIB) return FIB;
  const a = document.createElement("canvas"); a.width = a.height = 1024; const g = a.getContext("2d");
  const b = document.createElement("canvas"); b.width = b.height = 512; const bg = b.getContext("2d");
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 1024, y = Math.random() * 1024, an = Math.random() * Math.PI, l = 3 + Math.random() * 10;
    g.strokeStyle = `rgba(${Math.random() < 0.5 ? "60,50,40" : "255,255,255"},${Math.random() * 0.05})`; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(an) * l, y + Math.sin(an) * l); g.stroke();
    bg.strokeStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,255,255"},0.18)`; bg.beginPath(); bg.moveTo(x / 2, y / 2); bg.lineTo(x / 2 + Math.cos(an) * l / 2, y / 2 + Math.sin(an) * l / 2); bg.stroke();
  }
  return (FIB = { g: a, b });
}
function paperMaps(d) {
  const N = 1024, c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d");
  const b = document.createElement("canvas"); b.width = b.height = 512; const bg = b.getContext("2d");
  const base = d.color || "#f3efe4", ink = d.ink || "#2f6fd6";
  g.fillStyle = base; g.fillRect(0, 0, N, N);
  bg.fillStyle = "#808080"; bg.fillRect(0, 0, 512, 512);
  g.fillStyle = ink; g.strokeStyle = ink; g.globalAlpha = 0.9;
  const P = d.pattern || "stripes";
  if (P === "stripes") { g.fillRect(0, N * 0.09, N, N * 0.05); g.fillRect(0, N * 0.042, N, N * 0.018); g.fillRect(N * 0.48, 0, N * 0.04, N); }
  if (P === "dots") for (let y = 40; y < N; y += 110) for (let x = (y / 110 % 2) * 55 + 30; x < N; x += 110) { g.beginPath(); g.arc(x, y, 22, 0, 7); g.fill(); }
  if (P === "checks") for (let y = 0; y < N; y += 128) for (let x = 0; x < N; x += 128) if ((x + y) / 128 % 2 === 0) { g.globalAlpha = 0.55; g.fillRect(x, y, 128, 128); g.globalAlpha = 0.9; }
  if (P === "zigzag") { g.lineWidth = 34; for (let y = 120; y < N; y += 260) { g.beginPath(); for (let x = 0; x <= N; x += 64) g.lineTo(x, y + (x / 64 % 2 ? 50 : -50)); g.stroke(); } }
  if (P === "stars") for (let i = 0; i < 46; i++) star(g, rnd(0, N), rnd(0, N), rnd(14, 30), rnd(6, 12));
  if (P === "camo") for (let i = 0; i < 70; i++) { g.globalAlpha = rnd(0.3, 0.7); g.beginPath(); g.ellipse(rnd(0, N), rnd(0, N), rnd(40, 110), rnd(30, 70), rnd(0, 3), 0, 7); g.fill(); }
  if (P === "flames") {      // flames lick back from the nose (the nose is at the top of the paper)
    for (let i = 0; i < 9; i++) { const x = (i + 0.5) * N / 9, h = rnd(0.28, 0.46) * N; g.globalAlpha = 0.9; g.beginPath(); g.moveTo(x - 60, 0); g.quadraticCurveTo(x - 50, h * 0.6, x + rnd(-20, 20), h); g.quadraticCurveTo(x + 50, h * 0.6, x + 60, 0); g.fill(); }
    g.fillStyle = "#ffd23f"; for (let i = 0; i < 9; i++) { const x = (i + 0.5) * N / 9, h = rnd(0.14, 0.24) * N; g.beginPath(); g.moveTo(x - 30, 0); g.quadraticCurveTo(x - 24, h * 0.6, x, h); g.quadraticCurveTo(x + 24, h * 0.6, x + 30, 0); g.fill(); }
  }
  g.globalAlpha = 1;
  const fib = fibres(); g.drawImage(fib.g, 0, 0, N, N); bg.drawImage(fib.b, 0, 0);
  const sticker = d.sticker || "star";
  if (sticker !== "none") [[0.25, 0.34], [0.75, 0.34]].forEach(([x, y]) => {
    g.save(); g.translate(x * N, y * N); g.rotate(Math.PI);
    if (sticker === "star") { g.fillStyle = "#ffc83a"; g.shadowColor = "rgba(0,0,0,.25)"; g.shadowBlur = 6; star(g, 0, 0, 62, 28); }
    else { g.font = "120px 'Segoe UI Emoji','Noto Color Emoji','Apple Color Emoji',sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(sticker, 0, 0); }
    g.restore();
  });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(b); bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  return { map, bump };
}

// ---------------------------------------------------------------- a folded paper plane from a saved design; nose toward -z
export function makePlane(d = {}) {
  const F = FOLDS[d.fold] || FOLDS.dart, S = F.span, zN = F.nose, zT = 1.7, len = zT - zN, h = S / 1.72;
  const tip = d.tips === "down" ? -F.winglet * 0.8 : d.tips === "flat" ? 0.02 : F.winglet;
  const L = (x, y, z) => [x, y, z];
  const N = L(0, 0, zN), K = L(0, -0.62, zT), KN = L(0, -0.06, zN + 1.1);
  const side = s => {
    const R = L(0.06 * s, 0, zT), Fp = L(0.42 * S * s, 0.07 * h, zT), W = L(S * s, 0.3 * h, zT - 0.08), WB = L(0.87 * S * s, 0.26 * h, zT - len * F.sweep);
    const WT = L(S * 1.04 * s, 0.3 * h + tip, zT - 0.22);
    const Fn = L(0.05 * s, 0.017, zN + 0.8), FR = L(0.08 * s, 0.024, zN + len * 0.68), FL = L(0.36 * S * s, 0.075 * h, zN + len * 0.68);
    const KM = L(0.03 * s, -0.04, zN + len * 0.7), KB = L(0.04 * s, K[1], K[2]);
    return [[N, R, Fp], [N, Fp, WB], [WB, Fp, W], [W, WB, WT], [Fn, FR, FL], [N, KM, KN], [KN, KM, KB], [KM, R, KB]].map(t => (s > 0 ? [t[0], t[2], t[1]] : t));
  };
  const tris = [...side(1), ...side(-1)], pos = [], uv = [];
  tris.forEach(t => t.forEach(p => { pos.push(...p); uv.push(0.5 + p[0] / (2.2 * S), (p[2] - zN) / len); }));
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
  const { map, bump } = paperMaps(d);
  const mat = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 0.6, roughness: 0.88, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.7 });
  const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true;
  const g = new THREE.Group(); g.add(m);
  g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 4), new THREE.LineBasicMaterial({ color: 0x6f6a62, transparent: true, opacity: 0.28 })));
  if (d.clip) {   // a silver paperclip on the nose: two rounded loops of wire
    const wire = new THREE.MeshStandardMaterial({ color: 0xd8dde4, metalness: 1, roughness: 0.25 });
    const loop = (w, l) => { const r = w / 2, pts = [new THREE.Vector3(-r, 0, 0), new THREE.Vector3(-r, 0, l)];
      for (let i = 1; i < 8; i++) { const a = Math.PI - i / 8 * Math.PI; pts.push(new THREE.Vector3(Math.cos(a) * r, 0, l + Math.sin(a) * r)); }
      pts.push(new THREE.Vector3(r, 0, l), new THREE.Vector3(r, 0, 0.1));
      return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.1), 48, 0.025, 6), wire); };
    const clip = new THREE.Group(); clip.add(loop(0.28, 0.75)); const inner = loop(0.18, 0.55); inner.position.y = -0.03; clip.add(inner);
    clip.position.set(0, -0.08, zN + 0.25); clip.rotation.x = Math.PI; clip.traverse(o => (o.castShadow = true)); g.add(clip);
  }
  g.userData.fold = F;
  g.userData.tips = [new THREE.Vector3(-S * 1.04, 0.3 * h + tip, zT - 0.22), new THREE.Vector3(S * 1.04, 0.3 * h + tip, zT - 0.22)];
  return g;
}

// ---------------------------------------------------------------- a small picture of a design for the hangar (one shared offscreen renderer)
let thumbR = null, thumbS = null, thumbC = null;
export function planeThumb(d) {
  if (!thumbR) {
    thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); thumbR.setSize(240, 150); thumbR.toneMapping = THREE.ACESFilmicToneMapping;
    thumbS = new THREE.Scene(); thumbS.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 1.6)); const k = new THREE.DirectionalLight(0xffffff, 2.2); k.position.set(-3, 6, 4); thumbS.add(k);
    thumbC = new THREE.PerspectiveCamera(26, 240 / 150, 0.1, 100); thumbC.position.set(-1.2, 11, 3.2); thumbC.lookAt(0, 0, -0.9);
  }
  const p = makePlane(d); p.rotation.y = Math.PI / 2 + 0.15; p.rotation.z = 0.25; const F = FOLDS[d.fold] || FOLDS.dart; p.scale.setScalar(2.6 / Math.max(F.span, (1.7 - F.nose) / 2)); thumbS.add(p);
  thumbR.render(thumbS, thumbC); const url = thumbR.domElement.toDataURL("image/png");
  thumbS.remove(p); p.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.bumpMap?.dispose(); o.material?.dispose?.(); });
  return url;
}

// ---------------------------------------------------------------- hot air balloon: a teardrop of coloured gores, ropes, a wicker basket and a burner glow
export function makeBalloon(colors) {
  const g = new THREE.Group();
  const prof = [[0.02, 1.27], [0.42, 1.22], [0.78, 1.07], [0.99, 0.83], [1.08, 0.5], [1.04, 0.12], [0.88, -0.3], [0.64, -0.66], [0.42, -0.92], [0.3, -1.04]].map(([x, y]) => new THREE.Vector2(x * 9, y * 9));
  const c = document.createElement("canvas"); c.width = 1024; c.height = 256; const gg = c.getContext("2d"), n = 16;
  for (let i = 0; i < n; i++) { gg.fillStyle = colors[i % colors.length]; gg.fillRect(i * 1024 / n, 0, 1024 / n + 1, 256); gg.fillStyle = "rgba(0,0,0,.14)"; gg.fillRect(i * 1024 / n, 0, 2, 256); }
  gg.fillStyle = "rgba(255,255,255,.85)"; gg.fillRect(0, 150, 1024, 14); gg.fillStyle = "rgba(0,0,0,.12)"; for (let y = 20; y < 256; y += 34) gg.fillRect(0, y, 1024, 1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const env = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, side: THREE.DoubleSide })); g.add(env);
  const wc = document.createElement("canvas"); wc.width = wc.height = 128; const w = wc.getContext("2d"); w.fillStyle = "#8a5a2c"; w.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 8) { w.fillStyle = ((x + y) / 8) % 2 ? "#b07a40" : "#9a6634"; w.fillRect(x + 1, y + 1, 6, 6); }
  const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace; wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(3, 1);
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.3, 2.2, 12, 1, true), new THREE.MeshStandardMaterial({ map: wt, roughness: 1, side: THREE.DoubleSide })); basket.position.y = -15.2; g.add(basket);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.14, 8, 24), new THREE.MeshStandardMaterial({ color: 0x5a3a1c })); rim.rotation.x = Math.PI / 2; rim.position.y = -14.1; g.add(rim);
  const ropes = []; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ropes.push(Math.cos(a) * 2.7, -9.4, Math.sin(a) * 2.7, Math.cos(a) * 1.5, -14.1, Math.sin(a) * 1.5); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.Float32BufferAttribute(ropes, 3)); g.add(new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x3a2a1a })));
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.6, 12), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.85 })); flame.position.y = -11.6; g.add(flame);
  const gc = document.createElement("canvas"); gc.width = gc.height = 64; const gg2 = gc.getContext("2d"), gr = gg2.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,245,190,1)"); gr.addColorStop(0.35, "rgba(255,170,60,.65)"); gr.addColorStop(1, "rgba(255,110,20,0)");
  gg2.fillStyle = gr; gg2.fillRect(0, 0, 64, 64);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gc), transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.position.y = -11.2; glow.scale.set(5, 5, 1); g.add(glow);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.flame = flame;
  g.userData.glow = glow;
  return g;
}

// ---------------------------------------------------------------- a cloth flag that ripples from the pole outward
export function makeFlag(texture, w = 6, h = 3.8) {
  const mat = new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: 0.85 });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uWind = wind;
    sh.vertexShader = "uniform float uWind;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
  float k = (position.x + ${(w / 2).toFixed(2)}) / ${w.toFixed(2)};
  transformed.z += sin(uWind * 5.0 - position.x * 1.4 + position.y * 0.4) * k * 0.45;
  transformed.y -= k * k * 0.25;`);
  };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 20, 8), mat); m.castShadow = true; return m;
}

// ---------------------------------------------------------------- a lawn of real blades: tapered, curved, darker at the root, bending in the wind
export function grassField(scene, { count, area, H, skip = () => false, tint = () => 1, height = 1, color = 0x5aa83a }) {
  const P = [[-0.5, 0], [0.5, 0], [-0.4, 0.34], [0.4, 0.34], [-0.25, 0.68], [0.25, 0.68], [0, 1]], pos = [], hh = [];
  P.forEach(([x, y]) => { pos.push(x * 0.14, y, y * y * 0.22); hh.push(y); });
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("hh", new THREE.Float32BufferAttribute(hh, 1));
  geo.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]); geo.computeVertexNormals();
  // a tablet lights the blades the cheap way (they are tiny and countless)
  const mat = Q.lite ? new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ color, roughness: 0.75, side: THREE.DoubleSide, envMapIntensity: 0.5 });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uWind = wind;
    sh.vertexShader = "uniform float uWind; attribute float hh; varying float vH;\n" + sh.vertexShader
      .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\n objectNormal = normalize(mix(objectNormal, vec3(0.0, 1.0, 0.0), 0.75));")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
  vH = hh;
  vec3 ip = instanceMatrix[3].xyz;
  float sw = sin(uWind * 2.1 + ip.x * 0.35 + ip.z * 0.22) * 0.6 + sin(uWind * 4.7 + ip.x * 1.7) * 0.18;
  transformed.x += sw * hh * hh * 0.35; transformed.z += sw * hh * hh * 0.12;`);
    sh.fragmentShader = "varying float vH;\n" + sh.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n diffuseColor.rgb *= mix(0.32, 1.12, vH);");
  };
  const im = new THREE.InstancedMesh(geo, mat, count);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler(), col = new THREE.Color();
  let n = 0;
  for (let tries = 0; n < count && tries < count * 3; tries++) {
    const x = rnd(area[0], area[1]), z = rnd(area[2], area[3]); if (skip(x, z)) continue;
    e.set(rnd(-0.15, 0.15), rnd(0, Math.PI * 2), rnd(-0.15, 0.15)); q.setFromEuler(e);
    const h = height * rnd(0.55, 1.25); s.set(rnd(0.8, 1.4), h, 1);
    m4.compose(p.set(x, H(x, z) - 0.05, z), q, s); im.setMatrixAt(n, m4);
    const k = tint(x, z) * rnd(0.85, 1.12); im.setColorAt(n, col.setRGB(k * rnd(0.92, 1.08), k, k * rnd(0.85, 1.0))); n++;
  }
  im.count = n; im.receiveShadow = !Q.lite; im.frustumCulled = false; scene.add(im); return im;
}
