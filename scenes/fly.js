// Free Fly: four places, real steering (tilt, drag or arrow keys), gold rings, boost and loop.
import * as THREE from "three";
import { Water } from "three/addons/objects/Water.js";
import { createEngine, Q, params } from "../engine.js";
import { makeGround, scatter, mirrorLite } from "../kit.js";
import { makeBalloon } from "../props.js";
import { fbm, ridge, ss, rnd, pick, waterNormals, loadAll, toScreen } from "../util.js";
import { sfx, ambience } from "../audio.js";
import { state, commit } from "../store.js";
import { flyer } from "../flight.js";

const valleyH = (x, z) => {
  const r = Math.hypot(x + 40, z - 60);
  let h = fbm(x * 0.0035 + 3, z * 0.0035) * 60 + fbm(x * 0.012, z * 0.012) * 12 - 18;
  h += ss(380, 1100, r) * (ridge(x * 0.0021 + 5, z * 0.0021 + 2) * 1.05 + 0.08) * 640;
  h += ss(900, 2000, r) * 220;
  h -= ss(260, 80, r) * 42;
  return h;
};
const forestH = (x, z) => {
  const r = Math.hypot(x, z);
  let h = fbm(x * 0.004 + 9, z * 0.004 + 1) * 110 + fbm(x * 0.015, z * 0.015) * 14 - 12;
  h += ss(500, 1300, r) * (ridge(x * 0.0019 + 1, z * 0.0019 + 8) * 1.1 + 0.1) * 700;
  h -= ss(160, 50, Math.hypot(x - 120, z + 90)) * 50;
  return h;
};
const islandH = (x, z) => {
  const r = Math.hypot(x, z * 1.25), far = Math.hypot(x - 1500, z + 900), far2 = Math.hypot(x + 1700, z - 600);
  let h = ss(640, 260, r) * (fbm(x * 0.006, z * 0.006) * 60 + 14) - 16;
  h += ss(360, 0, r) * (ridge(x * 0.004 + 3, z * 0.004) * 0.7 + 0.3) * 240;
  h += ss(500, 0, far) * (ridge(x * 0.003, z * 0.003 + 4) + 0.2) * 380 + ss(380, 0, far2) * (ridge(x * 0.004 + 2, z * 0.004) + 0.2) * 260;
  return h + fbm(x * 0.03, z * 0.03, 2) * 2;
};

const PLACES = {
  valley: { name: "Mountain Valley", H: valleyH, sky: "kloofendal_48d_partly_cloudy_puresky_2k.hdr", center: [-40, 60], ringR: 240, trees: "mixed" },
  sunset: { name: "Sunset Lake", H: valleyH, sky: "belfast_sunset_puresky_2k.hdr", minUp: 0.14, center: [-40, 60], ringR: 240, trees: "mixed", warm: 0.08 },
  forest: { name: "Pine Forest", H: forestH, sky: "kloofendal_48d_partly_cloudy_puresky_2k.hdr", center: [0, 0], ringR: 280, trees: "pines" },
  island: { name: "Sunny Island", H: islandH, sky: "kloofendal_48d_partly_cloudy_puresky_2k.hdr", center: [0, 0], ringR: 480, trees: "palms", beach: 7 },
};

export async function run({ hud, route, home }) {
  const placeId = PLACES[route.split("-")[1]] ? route.split("-")[1] : "valley";
  const P = PLACES[placeId], H = P.H;
  const ground = (x, z) => Math.max(H(x, z), 0);
  const E = createEngine({});
  const { scene, camera, grade, aimSun, updates } = E;
  const hz = await E.sky(P.sky, P.minUp);
  scene.fog = new THREE.Fog(hz, 500, 5200);
  if (P.warm) { grade.uniforms.warm.value.set(1 + P.warm, 1, 1 - P.warm); E.sun.color.set(0xffc48a); }

  // ---------------------------------------------------------------- land, lake and sea
  const SIZE = 7000, beach = P.beach || 3.2;
  makeGround(scene, SIZE, Math.round(380 * Q.seg), H, (w, c, x, y, z, slope) => {
    w[0] = ss(beach, beach * 0.4, y);
    w[1] = Math.min(1, ss(0.32, 0.55, slope) * ss(6, 30, y) + ss(220, 330, y) * 0.75);
    w[2] = placeId === "island" ? 0 : ss(360, 470, y) * (1 - ss(0.62, 0.8, slope) * 0.8);
    w[3] = ss(0.5, 0.62, fbm(x * 0.008 + 50, z * 0.008, 3)) * (1 - w[1]) * (1 - w[0]) * (placeId === "forest" ? 1 : 0.75);
    const k = 0.88 + fbm(x * 0.004, z * 0.004, 3) * 0.24; c[0] = c[1] = c[2] = k;
  }, { inner: 1350, center: P.center });
  const waterColor = placeId === "island" ? 0x0a6f86 : 0x0f5872;
  if (Q.lite) {
    // tablets: no mirror (it draws the whole world a second time); the sky photograph does the reflecting, the ripples move
    const nm = waterNormals(); nm.wrapS = nm.wrapT = THREE.RepeatWrapping; nm.repeat.set(90, 90);
    const wm = new THREE.MeshStandardMaterial({ color: waterColor, roughness: 0.06, metalness: 0.2, normalMap: nm, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.1 });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), wm); water.rotation.x = -Math.PI / 2; water.renderOrder = 2; scene.add(water);
    updates.push(dt => { nm.offset.x += dt * 0.004; nm.offset.y += dt * 0.0025; });
  } else {
    const water = new Water(new THREE.PlaneGeometry(SIZE, SIZE), { textureWidth: Q.water, textureHeight: Q.water, waterNormals: waterNormals(), sunDirection: E.sunDir.clone(), sunColor: P.warm ? 0xffb070 : 0xfff2d8, waterColor, distortionScale: 2.2, fog: true, alpha: 1 });
    water.rotation.x = -Math.PI / 2; water.material.uniforms.size.value = 4; scene.add(water); water.onBeforeRender = mirrorLite(water.onBeforeRender);
    updates.push(dt => (water.material.uniforms.time.value += dt * 0.5));
  }

  // ---------------------------------------------------------------- trees, bushes, flowers, rocks
  const names = P.trees === "palms" ? ["palms", "bushes", "bush2", "rocklarge", "rocks2", "trees"] : ["trees", "pines2", "birches", "bushes", "bush2", "flowers", "rocklarge", "rocks2", "tree1", "tree2", "tree3", "tree4"];
  const sets = await loadAll(names), M = Object.fromEntries(names.map((n, i) => [n, sets[i]]));
  // a few dozen distinct trees is plenty; each one gets its own far-away stand-in, so the list stays short
  const few = (l, n) => (l || []).filter(v => v.height > 1.2).slice(0, n);
  const broadAll = P.trees === "palms" ? few(M.trees, 4) : [...few(M.tree1, 3), ...few(M.tree2, 3), ...few(M.tree3, 3), ...few(M.tree4, 3), ...few(M.trees, 4)];
  const pineAll = few((M.pines2 || []).filter(v => v.height > 3), 8), palms = few(M.palms, 8);
  if (M.birches) M.birches = few(M.birches, 4);
  const slopeAt = (x, z) => Math.hypot(H(x + 1, z) - H(x - 1, z), H(x, z + 1) - H(x, z - 1)) / 2;
  const buckets = new Map(), put = (v, item) => { if (!buckets.has(v)) buckets.set(v, []); buckets.get(v).push(item); };
  const [cx, cz] = P.center;
  let trees = 0; const maxTrees = Math.round((P.trees === "pines" ? 3400 : 2600) * Q.trees);
  for (let i = 0; i < 90000 && trees < maxTrees; i++) {
    const x = cx + rnd(-1150, 1150), z = cz + rnd(-1150, 1150), y = H(x, z);
    if (y < (P.beach ? 1.2 : 3.5) || y > 330 || slopeAt(x, z) > 0.7) continue;
    let v;
    if (P.trees === "palms") { if (y < 16 ? Math.random() < 0.8 : fbm(x * 0.01, z * 0.01, 2) < 0.5) continue; v = y < 40 || Math.random() < 0.6 ? pick(palms) : pick(broadAll); }
    else if (P.trees === "pines") { if (fbm(x * 0.008 + 50, z * 0.008, 3) < 0.36 + Math.random() * 0.06) continue; v = Math.random() < 0.88 ? pick(pineAll) : pick(M.birches); }
    else { if (fbm(x * 0.008 + 50, z * 0.008, 3) < 0.44 + Math.random() * 0.06) continue; const high = y > 70 || Math.random() < 0.18 * ss(10, 70, y); v = high ? pick(pineAll) : Math.random() < 0.15 ? pick(M.birches) : pick(broadAll); }
    const pine = pineAll.includes(v), palm = palms.includes(v);
    put(v, { x, y: y - 0.4, z, s: (pine ? 4.2 : palm ? 4.6 : 3.6) * rnd(0.75, 1.3) * (7 / Math.max(4, v.height)), r: rnd(0, 6.3), tilt: rnd(-0.04, palm ? 0.12 : 0.04), warm: rnd(0.97, 1.06) });
    trees++;
  }
  for (let i = 0; i < 30000 * Q.trees; i++) {
    const x = cx + rnd(-700, 700), z = cz + rnd(-700, 700), y = H(x, z);
    if (y < (P.beach ? 8 : 2.5) || y > 90 || slopeAt(x, z) > 0.45) continue;
    const meadow = fbm(x * 0.02 + 9, z * 0.02, 2);
    if (meadow > 0.58) put(pick([...M.bushes, ...M.bush2]), { x, y: y - 0.2, z, s: rnd(2.2, 3.6), r: rnd(0, 6.3) });
    else if (false) put(pick(M.flowers), { x, y: y - 0.05, z, s: rnd(3, 4.5), r: rnd(0, 6.3) });
  }
  for (let i = 0; i < 4000; i++) {
    const x = cx + rnd(-1100, 1100), z = cz + rnd(-1100, 1100), y = H(x, z);
    if (!(y > -1 && y < 4 && Math.random() < 0.3)) continue;
    put(pick([...M.rocklarge, ...M.rocks2]), { x, y: y - 0.8, z, s: rnd(0.8, 2.2), r: rnd(0, 6.3), tilt: rnd(-0.15, 0.15) });
  }
  buckets.forEach((list, v) => scatter(scene, v, list, { shadow: v.height > 1.5 }));

  // ---------------------------------------------------------------- hot air balloons drifting
  [[-60, 130, -120, ["#e8442e", "#ffd23f"]], [280, 170, 40, ["#2f6fd6", "#f4f1ea"]], [40, 210, 420, ["#7b4bd6", "#ff8fc8", "#ffd23f"]]].forEach(([x, y, z, cols], i) => {
    const b = makeBalloon(cols); b.position.set(cx + x, Math.max(y, ground(cx + x, cz + z) + 90), cz + z); scene.add(b); const y0 = b.position.y;
    updates.push((dt, t) => { b.position.y = y0 + Math.sin(t * 0.4 + i) * 2; b.position.x += dt * 0.6; b.rotation.y += dt * 0.05; b.userData.flame.scale.y = 0.8 + Math.random() * 0.4; });
  });

  // ---------------------------------------------------------------- the gold rings, on a loose loop around the middle
  const N = 10, rings = [];
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xffc83a, emissive: 0xff9a00, emissiveIntensity: 0.35, metalness: 0.85, roughness: 0.22 });
  const ringPos = k => { const a = k / N * Math.PI * 2, r = P.ringR + Math.sin(k * 1.7) * 70; const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    let gmax = 0; for (let d = -30; d <= 30; d += 10) gmax = Math.max(gmax, ground(x + Math.cos(a) * d, z + Math.sin(a) * d)); return new THREE.Vector3(x, gmax + 36 + (k % 3) * 8, z); };
  for (let k = 0; k < N; k++) {
    const p = ringPos(k), nx = ringPos((k + 1) % N), pv = ringPos((k + N - 1) % N);
    const r = new THREE.Mesh(new THREE.TorusGeometry(7, 0.7, 24, 64), ringMat.clone()); r.position.copy(p); r.lookAt(p.clone().add(nx.clone().sub(pv))); r.castShadow = true; scene.add(r);
    rings.push({ mesh: r, got: false, pop: 0 });
  }
  updates.push(dt => rings.forEach((r, i) => {
    r.mesh.rotation.z += dt * 0.6;
    if (r.got) { r.pop = Math.min(1, r.pop + dt * 2.5); r.mesh.scale.setScalar(1 + r.pop * 0.8); r.mesh.material.opacity = 1 - r.pop; r.mesh.material.transparent = true; r.mesh.visible = r.pop < 1; }
    else { const next = i === nextRing(); r.mesh.material.emissiveIntensity = next ? 0.6 + Math.sin(performance.now() / 180) * 0.25 : 0.35; }
  }));
  let got = 0;
  function nextRing() { let best = -1, bd = 1e9; rings.forEach((r, i) => { if (!r.got) { const d = r.mesh.position.distanceTo(pos); if (d < bd) { bd = d; best = i; } } }); return best; }

  // ---------------------------------------------------------------- your plane, flown by the shared controls
  const start = ringPos(0), toward = ringPos(1).sub(ringPos(N - 1)).normalize();
  const st = start.clone().addScaledVector(toward, -90); st.y = Math.max(st.y, ground(st.x, st.z) + 45);   // start clear of the treetops
  const fl = flyer({ E, hud, ground, home, start: st, yaw: Math.atan2(-toward.x, -toward.z), center: { x: cx, z: cz },
    topChip: `<div class="tag mid"><span class="ring"></span><span id="rc" style="font-size:4.2rem;min-width:3.6rem;text-align:center">0</span><div class="dots" id="rdots">${"<b></b>".repeat(N)}</div></div><div id="done"></div>` });
  const pos = fl.pos, tmp = new THREE.Vector3();
  ambience(placeId === "island" ? "sea" : placeId === "sunset" ? "lake" : "park");
  fl.helper = (yaw, pitch) => {   // a light lean toward the next ring when you are not steering
    const i = nextRing(); if (i < 0) return { x: 0, y: 0 };
    tmp.copy(rings[i].mesh.position).sub(pos); let d = Math.atan2(-tmp.x, -tmp.z) - yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    return { x: THREE.MathUtils.clamp(-d * 1.6, -1, 1), y: THREE.MathUtils.clamp(tmp.y / 30 - pitch, -1, 1) };
  };
  fl.onTick = () => {
    const i = nextRing(); fl.target = i < 0 ? null : rings[i].mesh.position;
    rings.forEach(r => { if (!r.got && r.mesh.position.distanceTo(pos) < 9.5) { r.got = true; got++; sfx.chime(); hit(); } });
  };
  const $ = id => document.getElementById(id);
  // one lap of all ten rings is timed; the finish card shows the time and the best time for this place
  let lapFrom = performance.now();
  const best = state.bestTime || (state.bestTime = {});
  const clock = ms => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  function hit() {
    $("rc").textContent = got; $("rdots").children[got - 1]?.classList.add("on"); fl.toast(pick(["⭐", "🌟", "✨", "💫"]), 900);
    if (got === N) {
      const ms = performance.now() - lapFrom, was = best[placeId], record = !was || ms < was;
      if (record) best[placeId] = ms; state.rings = (state.rings || 0) + 1; commit();
      sfx.cheer(); fl.confetti();
      $("done").innerHTML = `<div class="sheet result"><div class="tape"></div><div class="medal emo">🏆</div><div class="big" style="font-size:12rem">${clock(ms)}</div>
        ${record ? (was ? `<div class="ribbon">New best!</div>` : "") : `<div class="sub">⭐ ${clock(was)}</div>`}
        <div class="actions"><button class="disc btn" id="again"><span class="emo">🔁</span></button><button class="disc btn" id="out"><span class="emo">🏠</span></button></div></div>`;
      $("again").onclick = () => { sfx.rustle(); $("done").innerHTML = ""; rings.forEach(r => { r.got = false; r.pop = 0; r.mesh.scale.setScalar(1); r.mesh.visible = true; r.mesh.material.opacity = 1; }); got = 0; $("rc").textContent = 0; [...$("rdots").children].forEach(b => b.classList.remove("on")); lapFrom = performance.now(); };
      $("out").onclick = () => { sfx.rustle(); window.__go("pick"); };
    }
  }
  if (params.get("u")) { const k = Number(params.get("u")) * N | 0, d = ringPos((k + 1) % N).sub(ringPos((k + N - 1) % N)).normalize(); pos.copy(ringPos(k)).addScaledVector(d, -60); fl.yaw = Math.atan2(-d.x, -d.z); }
  if (params.has("shot")) { pos.set(cx + 520, ground(cx + 520, cz + 300) + 60, cz + 300); fl.yaw = Math.atan2(-(cx - pos.x), -(cz - pos.z)) + 0.35; }
  E.start();
}
