// The workshop: design a plane (fold, paper, pattern, stickers, extras), save it to the hangar, then fly it anywhere.
import * as THREE from "three";
import { createEngine } from "../engine.js";
import { scatter } from "../kit.js";
import { makePlane, FOLDS, PATTERNS, flight, planeThumb } from "../props.js";
import { noise, hash, rnd, pick, loadAll, canvasTex, woodTex } from "../util.js";
import { sfx, ambience } from "../audio.js";
import { state, commit, active, newId, DEFAULT_DESIGN } from "../store.js";
import { thumb } from "../ui.js";

const PAPER = ["#f3efe4", "#fff6d6", "#ffd6e6", "#d6ecff", "#dcf5d0", "#e8dcff", "#ff7a5c", "#ffd45a", "#7fb0ff", "#23395d"];
const INK = ["#2f6fd6", "#ff5a3c", "#ffc21a", "#2fb15a", "#9b5cff", "#ff4f9e", "#111827", "#ffffff", "#ff8a1c", "#16b8c8"];
const STICKERS = ["none", "star", "⚡", "🔥", "🦖", "🦈", "🚀", "⚽", "👑", "🐉", "🌈", "🦅"];
const NAME_A = ["Turbo", "Thunder", "Sky", "Rocket", "Shadow", "Blue", "Golden", "Storm", "Zoom", "Cosmic", "Super", "Ninja"];
const NAME_B = ["Hawk", "Bolt", "Dart", "Comet", "Shark", "Falcon", "Jet", "Dragon", "Flyer", "Glider", "Arrow", "Eagle"];
const funName = () => pick(NAME_A) + " " + pick(NAME_B);

export async function run({ hud, home, go }) {
  const E = createEngine({ fov: 34, near: 1, far: 400, dof: true });
  const { scene, camera, renderer, grade, bokeh, hemi, sunDir, aimSun, updates } = E, sunLight = E.sun, sc = sunLight.shadow.camera;
  await E.sky();
  scene.background = new THREE.Color(0x6b5440); scene.environmentIntensity = 0.32;
  renderer.toneMappingExposure = 0.85;
  hemi.color.set(0xfff0dc); hemi.groundColor.set(0x6a4a2a); hemi.intensity = 0.55;
  sunDir.set(-0.55, 0.75, -0.4).normalize(); sunLight.intensity = 2.2; sunLight.color.set(0xffe2b8);
  sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sunLight.shadow.radius = 4; aimSun(new THREE.Vector3(0, 0, 0));
  const fill = new THREE.PointLight(0xbcd6ff, 40, 80, 1.6); fill.position.set(18, 14, 16); scene.add(fill);
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.7 }, o));
  const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
  // the room behind: a warm wall, a bright window, shelves of books (all soft in the background blur)
  const wall = add(new THREE.PlaneGeometry(220, 90), std({ map: canvasTex(512, 256, (g, w, h) => { g.fillStyle = "#e9d2b0"; g.fillRect(0, 0, w, h); for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(120,80,40,${Math.random() * 0.04})`; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); } }), roughness: 0.95 }), 0, 20, -38);
  const win = add(new THREE.PlaneGeometry(30, 26), new THREE.MeshBasicMaterial({ color: 0xffffff }), -34, 24, -37.8); win.material.color.setRGB(2.2, 2.1, 1.9);
  const frameMat = std({ color: 0xf6efe4 });
  [[-34, 24, 31, 1.4], [-34, 11.4, 31, 1.4], [-34, 36.6, 31, 1.4]].forEach(([x, y, w, h]) => add(new THREE.BoxGeometry(w, h, 1), frameMat, x, y, -37.5));
  [-49, -34, -19].forEach(x => add(new THREE.BoxGeometry(1.2, 27, 1), frameMat, x, 24, -37.5));
  const shelfMat = std({ map: woodTex([150, 98, 58]), roughness: 0.6 });
  [14, 28].forEach(y => {
    add(new THREE.BoxGeometry(46, 1.2, 8), shelfMat, 30, y, -34);
    let x = 9; while (x < 51) { const w = rnd(1.2, 2.6), h = rnd(6, 10); add(new THREE.BoxGeometry(w, h, 6), std({ color: new THREE.Color().setHSL(Math.random(), 0.55, 0.45), roughness: 0.6 }), x + w / 2, y + 0.6 + h / 2, -34, rnd(-0.05, 0.05)); x += w + 0.15; if (Math.random() < 0.15) x += 4; }
  });
  // the desk: varnished wood
  const deskMat = new THREE.MeshPhysicalMaterial({ map: woodTex([196, 136, 84]), roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.35 }); deskMat.map.wrapS = deskMat.map.wrapT = THREE.RepeatWrapping; deskMat.map.repeat.set(1, 2);
  add(new THREE.BoxGeometry(120, 2, 60), deskMat, 0, -1, -4);
  // paper, pencils, a ruler, crumpled tries, a plant
  const sheet = (col, x, z, r) => { const m = add(new THREE.BoxGeometry(9, 0.05, 12), std({ color: col, roughness: 0.92 }), x, 0.03, z, r); return m; };
  sheet(0x9fd0ff, -10, 4, 0.35); sheet(0xffd0e4, -13, -3, -0.2); sheet(0xfffbef, -8, -6, 0.1);
  const pencil = (col, x, z, r, y = 0.32, standing = false) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 7, 6), std({ color: col, roughness: 0.45 })); g.add(body);
    const wood = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1, 6), std({ color: 0xe9c896 })); wood.position.y = 4; g.add(wood);
    const lead = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.34, 6), std({ color: col, roughness: 0.4 })); lead.position.y = 4.36; g.add(lead);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.6, 12), std({ color: 0xc8c8c8, metalness: 0.9, roughness: 0.3 })); band.position.y = -3.6; g.add(band);
    const rub = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.6, 12), std({ color: 0xf08aa0 })); rub.position.y = -4.1; g.add(rub);
    g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    if (!standing) g.rotation.z = Math.PI / 2; g.rotation.y = r; g.position.set(x, y, z); scene.add(g); return g;
  };
  pencil(0xe8442e, -4, 9, 0.4); pencil(0x2f6fd6, -1.5, 10.5, 0.62); pencil(0xffc21a, 1, 9.5, 0.25);
  const cup = add(new THREE.CylinderGeometry(2.2, 2, 5, 32, 1, true), std({ color: 0x3d7be4, roughness: 0.35, side: THREE.DoubleSide }), 16, 2.5, -8);
  add(new THREE.CircleGeometry(2, 32).rotateX(-Math.PI / 2), std({ color: 0x2a5ab0 }), 16, 0.05, -8);
  [0x6fdc5a, 0x9b5cff, 0xff8fd0, 0xff6a1c].forEach((c, i) => { const p = pencil(c, 16 + Math.cos(i * 1.6) * 0.9, -8 + Math.sin(i * 1.6) * 0.9, 0, 6, true); p.rotation.set(Math.cos(i * 1.6) * 0.15, 0, Math.sin(i * 1.6) * 0.15); });
  const ruler = add(new THREE.BoxGeometry(16, 0.2, 1.8), std({ map: canvasTex(1024, 64, (g, w, h) => { g.fillStyle = "#f4e3a8"; g.fillRect(0, 0, w, h); g.fillStyle = "#3a2c1c"; for (let i = 0; i < 64; i++) g.fillRect(i * w / 64, 0, 2, i % 4 ? 14 : 26); }), roughness: 0.4 }), 6, 0.1, 12, -0.12);
  for (let i = 0; i < 3; i++) {
    const geo = new THREE.IcosahedronGeometry(1.4, 4), p = geo.attributes.position, v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); const n = v.clone().normalize(); v.multiplyScalar(0.72 + noise(n.x * 3 + i * 7, n.y * 3 + n.z * 2) * 0.45 + hash(k, i) * 0.04); p.setXYZ(k, v.x, v.y, v.z); }
    geo.computeVertexNormals(); add(geo, std({ color: [0xfffbef, 0xffd0e4, 0x9fd0ff][i], roughness: 0.95, flatShading: true }), -22 + i * 3.4, 1.1, -9 + (i % 2) * 3);
  }
  const [bushes] = await loadAll(["bushes"]);
  const pot = add(new THREE.CylinderGeometry(3, 2.3, 4.5, 32), std({ color: 0xc8643c, roughness: 0.85 }), -28, 2.25, 6);
  scatter(scene, bushes[0], [{ x: -28, y: 3.6, z: 6, s: 2.6, r: 1 }], { tint: 0 });
  // the plane on a little brass stand, turning slowly
  const brass = std({ color: 0xd8b26a, metalness: 1, roughness: 0.28 });
  add(new THREE.CylinderGeometry(0.15, 0.15, 3.2, 12), brass, 2, 1.6, 0); add(new THREE.CylinderGeometry(1.6, 1.8, 0.4, 48), brass, 2, 0.2, 0);

  // ---------------------------------------------------------------- the design being edited, and the plane on the stand
  let cur = structuredClone(active()); delete cur.thumb;
  let saved = true, plane = null, spin = 0;
  const mount = () => {
    if (plane) { scene.remove(plane); plane.traverse(o => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.bumpMap?.dispose(); o.material.dispose(); } }); }
    plane = makePlane(cur); plane.scale.setScalar(2.4); plane.position.set(2, 3.9, 0); scene.add(plane);
  };
  mount();
  updates.push((dt, t) => { spin += dt * 0.45; plane.rotation.y = spin + 0.6; plane.rotation.z = Math.sin(t * 0.8) * 0.12; plane.position.y = 3.9 + Math.sin(t * 1.2) * 0.12; });
  camera.position.set(-6, 17, 36); camera.lookAt(0, 2.6, 0);
  const offset = () => camera.setViewOffset(innerWidth, innerHeight, innerWidth * (innerWidth > 900 ? 0.19 : 0.26), innerHeight * 0.05, innerWidth, innerHeight);
  offset(); addEventListener("resize", offset);
  if (bokeh) bokeh.uniforms.focus.value = camera.position.distanceTo(new THREE.Vector3(2, 3.9, 0));
  grade.uniforms.vig.value = 0.34;

  function save(asNew = false) {
    if (asNew || !state.designs.some(d => d.id === cur.id)) { if (state.designs.length >= 12) state.designs.shift(); cur.id = asNew ? newId() : cur.id; state.designs.push({ ...cur }); }
    const i = state.designs.findIndex(d => d.id === cur.id);
    state.designs[i] = { ...cur, thumb: planeThumb(cur), tv: 2 }; state.active = cur.id; commit(); saved = true;
  }
  const change = (k, v, sound = "rustle") => { cur[k] = v; saved = false; mount(); if (k === "fold") spin = 0; sfx[sound](); draw(); };

  // ---------------------------------------------------------------- the panel: pictures, not words. Icon tabs, plane pictures, color dots
  let tab = "fold";
  const thumbs = {};   // pictures of each fold in the current colors, made once per look
  const foldPic = f => { const k = f + cur.color + cur.ink + cur.pattern + cur.sticker + cur.clip + cur.tips; return thumbs[k] || (thumbs[k] = planeThumb({ ...cur, fold: f })); };
  const stk = s => (s === "star" ? "⭐" : s === "none" ? "⬜" : s);
  const big = (on, inner, attrs, w = 116) => `<button class="btn pick${on ? " on" : ""}" ${attrs} style="width:${w}px;height:${Math.round(w * 0.72)}px">${inner}</button>`;
  const sw = (list, key) => `<div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center">${list.map(c => `<button class="btn dot${c === cur[key] ? " on" : ""}" data-k="${key}" data-v="${c}" style="background:${c}"></button>`).join("")}</div>`;
  const patC = p => `<canvas class="patc" data-p="${p}" width="88" height="56" style="width:88px;height:56px;border-radius:10px"></canvas>`;
  const tipSvg = v => { const y = v === "up" ? 8 : v === "down" ? 36 : 22; return `<svg viewBox="0 0 90 44" width="84"><path d="M6 22 L40 22 L78 ${22} L84 ${y}" fill="none" stroke="#3a2c1c" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 22 L40 22" stroke="#2f6fd6" stroke-width="5"/></svg>`; };
  const TABS = { fold: "✈️", paper: "🎨", pattern: "🔥", sticker: "⭐", extras: "📎" };
  function body() {
    const grid = h => `<div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:center">${h}</div>`;
    if (tab === "fold") return grid(Object.keys(FOLDS).map(f => big(f === cur.fold, `<img src="${foldPic(f)}" style="width:100%;height:100%;object-fit:contain">`, `data-k="fold" data-v="${f}"`, 158)).join(""));
    if (tab === "paper") return `${sw(PAPER, "color")}<div style="height:18px"></div>${sw(INK, "ink")}`;
    if (tab === "pattern") return grid(Object.keys(PATTERNS).map(p => big(p === cur.pattern, patC(p), `data-k="pattern" data-v="${p}"`, 100)).join("")) + `<div style="height:12px"></div>${sw(INK, "ink")}`;
    if (tab === "sticker") return grid(STICKERS.map(s => big(s === cur.sticker, `<span style="font-size:44px">${stk(s)}</span>`, `data-k="sticker" data-v="${s}"`, 84)).join(""));
    return grid(big(!cur.clip, `<span style="font-size:44px;opacity:.25">📎</span>`, `data-k="clip" data-v=""`) + big(cur.clip, `<span style="font-size:52px">📎</span>`, `data-k="clip" data-v="1"`))
      + `<div style="height:16px"></div>` + grid(["up", "flat", "down"].map(v => big(cur.tips === v, tipSvg(v), `data-k="tips" data-v="${v}"`, 100)).join(""));
  }
  const bar = (icon, v, c) => `<div style="display:flex;align-items:center;gap:10px"><span style="font-size:30px;width:38px;text-align:center">${icon}</span><div class="bar" style="flex:1;height:18px"><i style="width:${v * 100}%;background:${c}"></i></div></div>`;
  function draw() {
    const F = flight(cur);
    hud.innerHTML = `${home()}
      <div class="panel" style="gap:12px">
        <div style="display:flex;gap:6px;border-bottom:2px solid rgba(80,60,30,.15)">${Object.entries(TABS).map(([k, ic]) => `<button class="btn tabb${k === tab ? " on" : ""}" data-t="${k}" style="flex:1">${ic}</button>`).join("")}</div>
        <div style="flex:1;min-height:230px;display:flex;flex-direction:column;justify-content:center">${body()}</div>
        ${bar("⚡", F.speed, "#ff6a1c")}${bar("🪶", F.glide, "#5fd0ff")}${bar("🌀", F.tricks, "#9b5cff")}
        <div style="display:flex;gap:12px">
          <button class="btn savebtn" id="save" style="width:96px;font-size:40px${saved ? ";opacity:.45" : ""}">💾</button>
          <button class="fly btn" id="fly" style="flex:1;margin:0;padding:12px;font-size:46px">✈️</button></div>
      </div>
      <div id="hangar" style="position:absolute;left:22px;bottom:18px;right:452px;display:flex;gap:12px;overflow-x:auto;pointer-events:auto;padding:14px 6px 6px">
        ${state.designs.map(d => `<button class="btn hg hgc${d.id === cur.id ? " on" : ""}" data-id="${d.id}" style="flex:0 0 auto;width:130px;height:92px"><img src="${thumb(d)}" style="width:100%;height:100%;object-fit:contain"></button>`).join("")}
        <button class="btn hgadd" id="new" style="flex:0 0 auto;width:92px;height:92px">+</button>
        ${state.designs.length > 1 ? `<button id="del" class="btn hgadd" style="flex:0 0 auto;width:72px;height:92px;font-size:34px;border-style:solid">🗑️</button>` : ""}
      </div>`;
    const on = (sel, fn) => hud.querySelectorAll(sel).forEach(el => el.addEventListener("click", () => fn(el)));
    on(".tabb", el => { tab = el.dataset.t; sfx.tap(); draw(); });
    on("[data-k]", el => { const k = el.dataset.k, v = el.dataset.v; change(k, k === "clip" ? !!v : v, k === "fold" ? "crease" : "rustle"); });
    on("#save", () => { save(); sfx.chime(); draw(); toast("💾 ✅"); });
    on("#fly", () => { save(); sfx.whoosh(); go("pick"); });
    on(".hg", el => { if (!saved) save(); cur = structuredClone(state.designs.find(d => d.id === el.dataset.id)); delete cur.thumb; state.active = cur.id; commit(); saved = true; mount(); sfx.rustle(); draw(); });
    on("#new", () => { if (!saved) save(); cur = { id: newId(), name: funName(), ...DEFAULT_DESIGN, color: pick(PAPER), ink: pick(INK) }; saved = false; mount(); sfx.crease(); tab = "fold"; draw(); });
    on("#del", () => { const el = document.getElementById("del"); if (!el.dataset.arm) { el.dataset.arm = 1; el.style.background = "#ff5a3c"; sfx.tap(); setTimeout(() => { if (el.isConnected) { delete el.dataset.arm; el.style.background = ""; } }, 2000); return; }
      state.designs = state.designs.filter(d => d.id !== cur.id); state.active = state.designs[0].id; commit(); cur = structuredClone(active()); delete cur.thumb; saved = true; mount(); sfx.rustle(); draw(); });
    hud.querySelectorAll(".patc").forEach(c => { const g = c.getContext("2d"), p = c.dataset.p; g.fillStyle = cur.color; g.fillRect(0, 0, 88, 56); g.fillStyle = cur.ink; g.strokeStyle = cur.ink;
      if (p === "stripes") { g.fillRect(0, 10, 88, 8); g.fillRect(40, 0, 6, 56); } if (p === "dots") for (let y = 8; y < 56; y += 16) for (let x = 8 + (y / 16 % 2) * 8; x < 88; x += 16) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
      if (p === "checks") for (let y = 0; y < 56; y += 14) for (let x = 0; x < 88; x += 14) if ((x + y) / 14 % 2 === 0) g.fillRect(x, y, 14, 14);
      if (p === "zigzag") { g.lineWidth = 5; g.beginPath(); for (let x = 0; x <= 88; x += 11) g.lineTo(x, 28 + (x / 11 % 2 ? 9 : -9)); g.stroke(); }
      if (p === "stars") { g.font = "16px sans-serif"; for (let i = 0; i < 7; i++) g.fillText("★", (i * 29) % 80, 16 + (i * 17) % 40); }
      if (p === "camo") for (let i = 0; i < 9; i++) { g.globalAlpha = 0.6; g.beginPath(); g.ellipse((i * 37) % 88, (i * 23) % 56, 12, 8, i, 0, 7); g.fill(); }
      if (p === "flames") for (let i = 0; i < 5; i++) { const x = 9 + i * 17; g.beginPath(); g.moveTo(x - 7, 0); g.quadraticCurveTo(x - 6, 18, x, 30); g.quadraticCurveTo(x + 6, 18, x + 7, 0); g.fill(); } });
  }
  function toast(t) { const el = document.createElement("div"); el.className = "toast"; el.style.fontSize = "64px"; el.textContent = t; hud.appendChild(el); setTimeout(() => { el.style.opacity = 0; setTimeout(() => el.remove(), 500); }, 1200); }
  draw();
  hud.style.pointerEvents = "none";
  E.start();
}
