// Free Fly: four places, real steering (tilt, drag or arrow keys), boost and loop. No rings: just flying.
import * as THREE from "three";
import { Water } from "three/addons/objects/Water.js";
import { createEngine, Q, params } from "../engine.js";
import { makeGround, scatter, mirrorLite } from "../kit.js";
import { makeBalloon } from "../props.js";
import { fbm, ridge, ss, rnd, pick, waterNormals, loadAll, toScreen, canvasTex } from "../util.js";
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

  // ---------------------------------------------------------------- hot air balloons drifting (fly past or over one for a warm burner updraft)
  const balloons = [
    [P.ringR * 0.68, 96, 185, ["#e8442e", "#ffd23f"]],
    [-60, 114, -110, ["#2f6fd6", "#f4f1ea"]],
    [260, 138, -170, ["#7b4bd6", "#ff8fc8", "#ffd23f"]],
    [-165, 122, 250, ["#2fb15a", "#ffd23f", "#f4f1ea"]],
  ].map(([x, y, z, cols], i) => {
    const b = makeBalloon(cols), x0 = cx + x, z0 = cz + z, y0 = Math.max(y, ground(x0, z0) + 66);
    b.position.set(x0, y0, z0); scene.add(b);
    return { mesh: b, x0, y0, z0, i, flare: 0, lastSfx: -10, acc: 0 };
  });
  const SPARK_N = Q.lite ? 96 : 160;
  const sparkTex = canvasTex(64, 64, g => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,252,230,1)"); gr.addColorStop(0.38, "rgba(255,222,138,.65)"); gr.addColorStop(1, "rgba(255,190,80,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  const skPos = new Float32Array(SPARK_N * 3), skSize = new Float32Array(SPARK_N), skAlpha = new Float32Array(SPARK_N);
  const skGeo = new THREE.BufferGeometry();
  skGeo.setAttribute("position", new THREE.BufferAttribute(skPos, 3));
  skGeo.setAttribute("aSize", new THREE.BufferAttribute(skSize, 1));
  skGeo.setAttribute("aAlpha", new THREE.BufferAttribute(skAlpha, 1));
  const skUniforms = { uMap: { value: sparkTex }, uScale: { value: innerHeight * 0.55 } };
  const skMat = new THREE.ShaderMaterial({
    uniforms: skUniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aSize; attribute float aAlpha; varying float vAlpha; uniform float uScale;
      void main(){ vAlpha = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 0.0, 84.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D uMap; varying float vAlpha;
      void main(){ if (vAlpha < 0.01) discard; vec4 c = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(c.rgb, c.a * vAlpha); }`,
  });
  const sparkMesh = new THREE.Points(skGeo, skMat); sparkMesh.frustumCulled = false; sparkMesh.renderOrder = 3; scene.add(sparkMesh);
  addEventListener("resize", () => (skUniforms.uScale.value = innerHeight * 0.55));
  const sparks = Array.from({ length: SPARK_N }, () => ({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, s: 2, phase: 0 }));
  let skCursor = 0;
  function spawnSpark(b, hot) {
    const p = sparks[skCursor]; skCursor = (skCursor + 1) % SPARK_N;
    const a = rnd(0, 6.3), rr = Math.sqrt(Math.random()) * (hot ? 24 : 11);
    p.x = b.mesh.position.x + Math.cos(a) * rr;
    p.z = b.mesh.position.z + Math.sin(a) * rr;
    p.y = b.mesh.position.y + (hot ? rnd(-10, 14) : rnd(8, 16));
    p.vx = Math.cos(a) * rnd(0.5, hot ? 3.2 : 1.0);
    p.vz = Math.sin(a) * rnd(0.5, hot ? 3.2 : 1.0);
    p.vy = hot ? rnd(16, 30) : rnd(7, 13);
    p.max = hot ? rnd(1.4, 2.3) : rnd(1.5, 2.5);
    p.life = p.max; p.s = hot ? rnd(2.8, 5.4) : rnd(1.5, 2.6); p.phase = rnd(0, 6.3);
  }

  // ---------------------------------------------------------------- a loose loop around the middle, used only to pick the starting point
  const N = 10;
  const ringPos = k => { const a = k / N * Math.PI * 2, r = P.ringR + Math.sin(k * 1.7) * 70; const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    let gmax = 0; for (let d = -30; d <= 30; d += 10) gmax = Math.max(gmax, ground(x + Math.cos(a) * d, z + Math.sin(a) * d)); return new THREE.Vector3(x, gmax + 36 + (k % 3) * 8, z); };

  // ---------------------------------------------------------------- your plane, flown by the shared controls
  const start = ringPos(0), toward = ringPos(1).sub(ringPos(N - 1)).normalize();
  const st = start.clone().addScaledVector(toward, -90); st.y = Math.max(st.y, ground(st.x, st.z) + 45);   // start clear of the treetops
  const fl = flyer({ E, hud, ground, home, start: st, yaw: Math.atan2(-toward.x, -toward.z), center: { x: cx, z: cz }, isWater: (x, z) => H(x, z) < -0.5 });
  const pos = fl.pos;
  fl.onTick = (dt, t) => {
    for (const bal of balloons) {
      const b = bal.mesh;
      b.position.x = bal.x0 + Math.sin(t * 0.032 + bal.i * 1.7) * 32;
      b.position.z = bal.z0 + Math.cos(t * 0.026 + bal.i * 2.1) * 24;
      b.position.y = bal.y0 + Math.sin(t * 0.4 + bal.i) * 2.2;
      b.rotation.y += dt * 0.05;
      const dx = pos.x - b.position.x, dz = pos.z - b.position.z, dy = pos.y - b.position.y;
      const hd = Math.hypot(dx, dz);
      const inZone = hd < 54 && dy > -24 && dy < 84;
      if (inZone) {
        bal.flare = Math.min(1, bal.flare + dt * 4.5);
        const fall = (1 - hd / 54 * 0.6) * (1 - Math.max(0, dy - 16) / 76 * 0.5);
        fl.addUpdraft(22 * Math.max(0.25, fall), dt);
        if (t - bal.lastSfx > 2.6) { bal.lastSfx = t; sfx.burner(); }
        // soft deflection around the fabric so the plane glides gracefully past or over the balloon
        const ed = Math.hypot(dx, dy - 1.5, dz);
        if (ed < 15.5 && ed > 0.01) { const push = (15.5 - ed) * Math.min(1, dt * 8); pos.x += dx / ed * push; pos.y += Math.max(0.35, (dy - 1.5) / ed) * push; pos.z += dz / ed * push; }
      } else {
        bal.flare = Math.max(0, bal.flare - dt * 1.4);
      }
      const flm = b.userData.flame, glw = b.userData.glow, f = bal.flare;
      flm.scale.set(1 + f * 0.85, 0.8 + Math.random() * 0.4 + f * 2.4, 1 + f * 0.85);
      if (glw) { glw.scale.setScalar(5 + f * 15 + Math.random() * f * 2.5); glw.material.opacity = 0.35 + f * 0.65; }
      bal.acc += dt * (f > 0.1 ? (Q.lite ? 36 : 62) * f : 2.6);
      while (bal.acc >= 1) { bal.acc -= 1; spawnSpark(bal, f > 0.1); }
    }
    for (let i = 0; i < SPARK_N; i++) {
      const p = sparks[i];
      if (p.life <= 0) { skAlpha[i] = 0; skSize[i] = 0; continue; }
      p.life -= dt;
      if (p.life <= 0) { skAlpha[i] = 0; skSize[i] = 0; continue; }
      p.x += (p.vx + Math.sin(t * 2.5 + p.phase) * 2.4) * dt;
      p.z += (p.vz + Math.cos(t * 2.3 + p.phase) * 2.4) * dt;
      p.y += p.vy * dt;
      const u = 1 - p.life / p.max;
      skPos[i * 3] = p.x; skPos[i * 3 + 1] = p.y; skPos[i * 3 + 2] = p.z;
      skSize[i] = p.s * (0.7 + 0.5 * Math.sin(u * Math.PI));
      skAlpha[i] = 0.85 * Math.sin(Math.min(1, u * 5) * Math.PI * 0.5) * (1 - u);
    }
    skGeo.attributes.position.needsUpdate = true;
    skGeo.attributes.aSize.needsUpdate = true;
    skGeo.attributes.aAlpha.needsUpdate = true;
  };
  ambience(placeId === "island" ? "sea" : placeId === "sunset" ? "lake" : "park");
  if (params.get("u")) { const k = Number(params.get("u")) * N | 0, d = ringPos((k + 1) % N).sub(ringPos((k + N - 1) % N)).normalize(); pos.copy(ringPos(k)).addScaledVector(d, -60); fl.yaw = Math.atan2(-d.x, -d.z); fl.resetTrails(); }
  if (params.has("shot")) { pos.set(cx + 520, ground(cx + 520, cz + 300) + 60, cz + 300); fl.yaw = Math.atan2(-(cx - pos.x), -(cz - pos.z)) + 0.35; fl.resetTrails(); }
  if (params.get("test") === "balloon") { const b = balloons[0].mesh.position; pos.set(b.x + 14, b.y - 3, b.z - 26); fl.yaw = Math.PI + 0.25; fl.resetTrails(); }
  if (params.get("test") === "skim") { pos.set(cx + 560, 5.2, cz - 140); fl.yaw = Math.PI; fl.pitch = -0.05; fl.resetTrails(); }
  if (params.has("debug")) window.__fly = { fl, balloons };
  E.start();
}
