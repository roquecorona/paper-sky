// Distance Challenge, one player: pull back and let go to throw, then fly it: drag up to float, down to zoom, sideways to steer
// into the warm air bubbles. Five throws a round; the best throw ever flies beside you as a see-through ghost.
import * as THREE from "three";
import { createEngine, Q } from "../engine.js";
import { makeGround, scatter } from "../kit.js";
import { makePlane, makeBalloon, makeFlag, grassField, flight } from "../props.js";
import { fbm, ridge, ss, rnd, pick, loadAll, canvasTex, woodTex, toScreen, up } from "../util.js";
import { sfx, windBed, ambience } from "../audio.js";
import { recenter, readSteer, attachDrag } from "../input.js";
import { state, commit, active } from "../store.js";
import { disc, toaster, confetti } from "../ui.js";

const U = 4;                       // world units per meter: the chalk lines every 40 units are 10 meters apart
const THROWS = 5;
const MEDALS = [["rainbow", 75, "🌈"], ["gold", 50, "🥇"], ["silver", 35, "🥈"], ["bronze", 20, "🥉"]];

export async function run({ hud, home, go }) {
  const E = createEngine({});
  const { scene, camera, aimSun, updates } = E;
  const hz = await E.sky();
  scene.fog = new THREE.Fog(hz, 400, 4200);
  const H = (x, z) => {
    const f = Math.max(ss(85, 170, Math.abs(z)), ss(440, 520, x), ss(-55, -140, x));
    const r = Math.hypot(x - 110, z);
    return fbm(x * 0.02, z * 0.02, 3) * 0.6 + f * (fbm(x * 0.006 + 4, z * 0.006, 4) * 34 + 3) + ss(800, 1700, r) * (ridge(x * 0.0022, z * 0.0022 + 7) + 0.1) * 520;
  };
  makeGround(scene, 6000, Math.round(340 * Q.seg), H, (w, c, x, y, z, slope) => {
    w[0] = 0; w[1] = Math.min(1, ss(0.32, 0.55, slope) * ss(8, 30, y) + ss(200, 320, y) * 0.75); w[2] = ss(330, 450, y) * (1 - ss(0.62, 0.8, slope) * 0.8);
    const field = Math.abs(z) < 95 && x > -60 && x < 440;
    w[3] = field ? 0 : ss(0.5, 0.62, fbm(x * 0.01 + 50, z * 0.01, 3)) * (1 - w[1]) * 0.7;
    const k = field ? 0.7 : 0.88 + fbm(x * 0.005, z * 0.005, 3) * 0.24; c[0] = c[1] = c[2] = k;
  }, { inner: 700, center: [200, 0] });
  // a lawn of real blades with mown stripes; chalk lines kept clear
  const lineAt = x => { for (let k = 1; k <= 10; k++) if (Math.abs(x - k * 40) < 0.6) return true; return false; };
  grassField(scene, { count: Math.round(300000 * Q.grass), area: [-30, 420, -80, 80], H, height: 1.0, color: 0x4f9a32,
    skip: (x, z) => (lineAt(x) && Math.abs(z) < 55) || (x > -18 && x < 2 && Math.abs(z) < 9), tint: x => (Math.floor((x + 1000) / 10) % 2 ? 1.0 : 0.84) });
  const chalk = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  for (let k = 1; k <= 10; k++) {
    const x = k * 40, line = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 110), chalk); line.rotation.x = -Math.PI / 2; line.position.set(x, H(x, 0) + 0.06, 0); line.receiveShadow = true; scene.add(line);
    [-58, 58].forEach(z => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 9, 10), new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.4 })); pole.position.set(x, H(x, z) + 4.5, z); pole.castShadow = true; scene.add(pole);
      const t = canvasTex(256, 160, (g, w, h) => { g.fillStyle = ["#e8442e", "#f5b021", "#4cb83a", "#2f6fd6", "#7b4bd6", "#ff6fae", "#23395d", "#16b8c8", "#ff8a1c", "#9b5cff"][k - 1]; g.fillRect(0, 0, w, h); g.fillStyle = "#fff"; g.font = "bold 96px Trebuchet MS"; g.textAlign = "center"; g.fillText(k * 10 + "m", w / 2, 116); });
      const flag = makeFlag(t); flag.position.set(x + 3, H(x, z) + 7, z); scene.add(flag);
    });
  }
  // bunting on a rope along both sides
  const ropeMat = new THREE.LineBasicMaterial({ color: 0x5a4a3a });
  const postGeo = new THREE.CylinderGeometry(0.22, 0.22, 11, 10), postMat = new THREE.MeshStandardMaterial({ map: woodTex([150, 100, 60]) });
  [-64, 64].forEach(z => {
    const pts = []; for (let x = -20; x <= 420; x += 2) pts.push(new THREE.Vector3(x, 10.6 - Math.abs(Math.sin(((x + 20) / 40) * Math.PI)) * 1.6, z));
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ropeMat));
    const bp = [], bc = [], col = new THREE.Color();   // all the pennants on one rope are one mesh
    pts.forEach((p, i) => { if (i % 2) return; col.set([0xe8442e, 0xf5b021, 0x2f6fd6, 0x4cb83a, 0xff6fae][(i / 2) % 5]);
      bp.push(p.x - 0.9, p.y, p.z, p.x + 0.9, p.y, p.z, p.x, p.y - 2.2, p.z); for (let k = 0; k < 3; k++) bc.push(col.r, col.g, col.b); });
    const bg = new THREE.BufferGeometry(); bg.setAttribute("position", new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute("color", new THREE.Float32BufferAttribute(bc, 3)); bg.computeVertexNormals();
    const bunting = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 })); bunting.castShadow = true; scene.add(bunting);
    for (let x = -20; x <= 420; x += 40) { const post = new THREE.Mesh(postGeo, postMat); post.position.set(x, 5.5, z); post.castShadow = true; scene.add(post); }
  });
  // the launch stage: painted planks, a red rim and steps
  const stage = new THREE.Group(), plank = new THREE.MeshStandardMaterial({ map: woodTex([200, 150, 96], 8), roughness: 0.7 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(14, 6, 14), [new THREE.MeshStandardMaterial({ color: 0xf2ebe0, roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: 0xf2ebe0, roughness: 0.8 }), plank, plank, new THREE.MeshStandardMaterial({ color: 0xf2ebe0, roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: 0xf2ebe0, roughness: 0.8 })]); deck.position.y = 3; stage.add(deck);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.8, 14.4), new THREE.MeshStandardMaterial({ color: 0xd8402a, roughness: 0.5 })); rim.position.y = 5.7; stage.add(rim);
  for (let s = 0; s < 3; s++) { const st = new THREE.Mesh(new THREE.BoxGeometry(2, 2 * (s + 1), 6), plank); st.position.set(-12 + s * 2, s + 1, 0); stage.add(st); }
  stage.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } }); stage.position.set(-8, H(-8, 0), 0); scene.add(stage);
  // trees, hedges and flowers around the park
  const [t1, t2, t3, t4, broad, pines, bushes, bush2, flowers] = await loadAll(["tree1", "tree2", "tree3", "tree4", "trees", "pines2", "bushes", "bush2", "flowers"]);
  const buckets = new Map(), put = (v, it) => { if (!buckets.has(v)) buckets.set(v, []); buckets.get(v).push(it); };
  const few = (l, n) => l.filter(v => v.height > 1.2).slice(0, n);
  const broadAll = [...few(t1, 3), ...few(t2, 3), ...few(t3, 3), ...few(t4, 3), ...few(broad, 4)], pineAll = few(pines.filter(v => v.height > 3), 8);
  let n = 0; const maxT = Math.round(1400 * Q.trees);
  for (let i = 0; i < 40000 && n < maxT; i++) {
    const x = rnd(-500, 900), z = rnd(-700, 700), y = H(x, z);
    if (Math.abs(z) < 92 && x > -70 && x < 450) continue; if (y > 260) continue;
    if (fbm(x * 0.01, z * 0.01, 2) < 0.42) continue;
    const v = y > 40 || Math.random() < 0.2 ? pick(pineAll) : pick(broadAll);
    put(v, { x, y: y - 0.4, z, s: 3.8 * rnd(0.75, 1.3) * (7 / Math.max(4, v.height)), r: rnd(0, 6.3), tilt: rnd(-0.04, 0.04), warm: rnd(0.97, 1.06) }); n++;
  }
  for (let x = -40; x < 440; x += rnd(3, 6)) [-1, 1].forEach(sg => { const z = sg * rnd(78, 90); put(pick([...bushes, ...bush2]), { x, y: H(x, z) - 0.2, z, s: rnd(2.2, 3.4), r: rnd(0, 6.3) }); if (Math.random() < 0.2) { const z2 = sg * rnd(70, 76); put(pick(flowers), { x: x + rnd(-2, 2), y: H(x, z2), z: z2, s: rnd(3, 4.5), r: rnd(0, 6.3) }); } });
  buckets.forEach((list, v) => scatter(scene, v, list, { shadow: true }));
  const bal = makeBalloon(["#e8442e", "#ffd23f"]); bal.position.set(430, 150, -260); scene.add(bal); updates.push((dt, t) => { bal.position.y = 150 + Math.sin(t * 0.4) * 2; bal.userData.flame.scale.y = 0.8 + Math.random() * 0.4; });

  // ---------------------------------------------------------------- the game
  const LAUNCH_Y = H(-2, 0) + 2.75 * U;        // the stage top (1.5 m) plus a thrower's hand
  let design = active(), F = flight(design), plane = null, ghost = null, phase = "aim", throwN = 0, wind = 0, sessionBest = 0, stallSaid = 0;
  const sim = { x: 0, y: 2.75, z: 0, vx: 0, vy: 0, vz: 0, t: 0, ground: false, slide: 0, ctl: 0 };
  let path = [], pathT = 0;
  const trail = [], puffMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }), puffGeo = new THREE.SphereGeometry(0.3, 10, 10);
  const m4 = new THREE.Matrix4(), camWant = new THREE.Vector3(), look3 = new THREE.Vector3(), flatQ = new THREE.Quaternion(), flatE = new THREE.Euler();
  let camStarted = false, trailT = 0, marker = null;
  const world = (x, y, z, v = new THREE.Vector3()) => v.set(-2 + x * U, H(-2 + x * U, z * U) + y * U, z * U);
  const air = windBed(); ambience("park");
  const dispose = o => { scene.remove(o); o.traverse(c => { c.geometry?.dispose(); c.material?.map?.dispose(); c.material?.dispose?.(); }); };

  function buildPlanes() {
    if (plane) dispose(plane); plane = makePlane(design); plane.scale.setScalar(2); scene.add(plane);
    if (ghost) dispose(ghost); ghost = null;
    if (state.bestPath && state.bestPlane) {
      ghost = makePlane(state.bestPlane); ghost.scale.setScalar(2);
      ghost.traverse(o => { if (o.material) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.32; o.material.depthWrite = false; o.castShadow = false; } });
      ghost.visible = false; scene.add(ghost);
    }
  }

  // ---------------------------------------------------------------- warm air bubbles: columns of rising sparkles; fly into one and it lifts you
  const thermals = [];
  const sparkTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.4, "rgba(255,240,200,.6)"); r.addColorStop(1, "rgba(255,240,200,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  function placeThermals() {
    thermals.forEach(t => dispose(t.obj)); thermals.length = 0;
    const n = 3;
    for (let i = 0; i < n; i++) {
      const x = 16 + i * 20 + rnd(0, 14), z = rnd(-5, 5), r = 2.6, obj = new THREE.Group(), base = world(x, 0, z).clone();
      const N = 160, pos = new Float32Array(N * 3), seed = [];
      for (let k = 0; k < N; k++) { const a = rnd(0, 6.3), rr = Math.sqrt(Math.random()) * r * U; seed.push([Math.cos(a) * rr, rnd(0, 18 * U), Math.sin(a) * rr, rnd(0.6, 1.4)]); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: sparkTex, size: 1.1, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe7b0 }));
      const col = new THREE.Mesh(new THREE.CylinderGeometry(r * U, r * U * 0.8, 18 * U, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff1cc, transparent: true, opacity: 0.035, side: THREE.DoubleSide, depthWrite: false }));
      col.position.y = 9 * U; obj.add(pts, col); obj.position.copy(base); scene.add(obj);
      thermals.push({ x, z, r, obj, seed, geo, hit: false });
    }
  }
  updates.push((dt, t) => thermals.forEach(th => { const a = th.geo.attributes.position; th.seed.forEach((s, k) => { s[1] = (s[1] + dt * 9 * s[3]) % (18 * U); a.setXYZ(k, s[0] + Math.sin(t + k) * 0.6, s[1], s[2]); }); a.needsUpdate = true; }));

  // ---------------------------------------------------------------- physics in meters: lift across the air flow, drag against it, gravity down
  // ctl (-1 zoom .. 1 float) tips the nose: more lift and more drag nose-up; too slow and it stalls and drops
  function step(dt, live = true) {
    if (sim.ground) { sim.slide = Math.max(0, sim.slide - dt * 6); sim.x += sim.slide * dt; return; }
    const u = sim.ctl, ax_ = sim.vx - wind, ay_ = sim.vy, s = Math.hypot(ax_, ay_) || 1e-6, k = Math.min(1.25, (s / F.trim) ** 2), g = 9.8;
    const stalled = s < F.trim * 0.45 * (1 + 0.3 * u) * (F.steady ? 0.85 : 1);
    const low = stalled || sim.noLow ? 1 : 0.7 + 0.3 * Math.min(1, sim.y / 1.2);            // gliding low over the grass: the air cushion makes it carry farther
    const cl = (stalled ? 0.35 : 1) * (1 + 0.4 * u), cd = (1 + 0.6 * u * u) / F.ld * low;
    sim.vx += (g * k * cl * (-ay_ / s) + g * cd * k * (-ax_ / s)) * dt;
    sim.vy += (g * k * cl * (ax_ / s) + g * cd * k * (-ay_ / s) - g) * dt;
    if (live) {
      for (const th of thermals) { const d = Math.hypot(sim.x - th.x, sim.z - th.z); if (d < th.r && sim.y < 18) { sim.vy += 7 * (1 - d / th.r * 0.5) * dt; if (!th.hit) { th.hit = true; sfx.thermal(); toast("⬆️", 1000); } } }
      if (stalled && sim.t - stallSaid > 2 && sim.t > 0.6) { stallSaid = sim.t; toast("🐢", 1000); }
    }
    sim.vz += (sim.steer * 4 - sim.vz * 1.2) * dt;
    sim.x += sim.vx * dt; sim.y += sim.vy * dt; sim.z += sim.vz * dt; sim.t += dt;
    if (sim.y <= 0.15) {
      // a fast, flat touchdown skips once, like a stone on water; a steep or slow one lands
      if (!sim.skipped && sim.vx > F.trim * 0.45 && sim.vy > -3.5) { sim.skipped = true; sim.y = 0.2; sim.vy = Math.max(1.0, -sim.vy * 0.4 + 0.8); sim.vx *= 0.8; if (live) { sfx.thud(); toast("💫", 900); } return; }
      sim.y = 0.15; sim.ground = true; sim.slide = Math.max(0, sim.vx * 0.3); if (live) sfx.land();
    }
  }

  // ---------------------------------------------------------------- aiming: pull back on the plane like a slingshot
  // Touch anywhere and drag back: the band is drawn from the plane by exactly the drag, the longer the pull the harder the throw (full power at
  // about a third of the screen, on any size), and the direction is the opposite of the pull. Pulling down throws up. The angle changes smoothly,
  // never jumping, even when the pull is straight down or slightly forward.
  let pull = null; const maxPull = () => Math.min(innerWidth, innerHeight) * 0.42, MIN_P = 0.12;
  const launch = () => {
    const p = Math.min(1, Math.hypot(pull.dx, pull.dy) / maxPull());
    const back = Math.max(0, -pull.dx) + Math.abs(pull.dy) * 0.35 + 6;          // how far behind; never zero or negative, so the angle cannot flip
    const ang = THREE.MathUtils.clamp(Math.atan2(pull.dy, back), -0.12, 0.8);
    return { p, ang, v0: 5 + Math.pow(p, 0.85) * 10 };
  };
  function preview() {   // the first part of the flight path as dots, so aiming means something but the finish is still a surprise
    const svg = document.getElementById("aimsvg"); if (!svg) return;
    if (!pull) { svg.innerHTML = ""; return; }
    const { v0, ang, p } = launch(), save = { ...sim };
    let dots = "";
    if (p >= MIN_P) {
      Object.assign(sim, { x: 0, y: 2.75, z: 0, vx: v0 * Math.cos(ang), vy: v0 * Math.sin(ang), vz: 0, t: 0, ground: false, ctl: 0, steer: 0, skipped: true });
      const v = new THREE.Vector3();
      for (let i = 1; i <= 14; i++) { for (let k = 0; k < 4; k++) step(0.015, false); const s = toScreen(camera, world(sim.x, sim.y, sim.z, v)); dots += `<circle cx="${s.x}" cy="${s.y}" r="${8 - i * 0.35}" fill="#fff" opacity="${1 - i / 16}"/>`; }
      Object.assign(sim, save);
    }
    const ps = toScreen(camera, plane.position), hx = ps.x + pull.dx, hy = ps.y + pull.dy, col = p < MIN_P ? "#cfd6df" : p > 0.85 ? "#ff5a3c" : "#ff8a1c";
    svg.innerHTML = `<line x1="${ps.x}" y1="${ps.y}" x2="${hx}" y2="${hy}" stroke="${col}" stroke-width="${6 + p * 6}" stroke-linecap="round"/>
      <circle cx="${hx}" cy="${hy}" r="${16 + p * 10}" fill="${col}" stroke="#fff" stroke-width="4"/>${dots}`;
  }
  const endPull = () => { pull = null; preview(); };
  addEventListener("pointerdown", e => { if (pull || phase !== "aim" || e.target.closest?.("button,.btn,.sheet")) return; stopHand(); pull = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, last: 0 }; preview(); });
  addEventListener("pointermove", e => { if (!pull || e.pointerId !== pull.id) return; pull.dx = e.clientX - pull.x0; pull.dy = e.clientY - pull.y0;
    const p = launch().p; if (Math.abs(p - pull.last) > 0.12) { pull.last = p; sfx.stretch(); } });
  addEventListener("pointerup", e => {
    if (!pull || e.pointerId !== pull.id) return; const l = launch(); endPull();
    if (l.p >= MIN_P) { navigator.vibrate?.(25); release(l); }
    else if (phase === "aim") hint(`<span class="emo">👈</span><span class="emo">✈️</span>`);   // too small a pull: show what to do instead of nothing
  });
  addEventListener("pointercancel", e => { if (pull && e.pointerId === pull.id) endPull(); });   // Android took the touch away: drop the pull, never leave it stuck
  addEventListener("blur", () => pull && endPull());

  // one puff of wind per throw: a push forward and up, best used when the plane starts to sink
  function blow() {
    if (phase !== "flight" || sim.puffed || sim.ground) return;
    sim.puffed = true; sim.vx += 0.9; sim.vy = Math.max(sim.vy, 0) + 0.9; sfx.puff(); toast("🌬️", 800);
    const pb = $("puff"); pb.animate([{ transform: "scale(.85)" }, { transform: "scale(1)" }], { duration: 260 }); pb.style.opacity = .35; pb.classList.remove("on");
  }
  function release({ v0, ang, p }) {
    if (phase !== "aim") return;
    phase = "flight"; throwN++;
    Object.assign(sim, { x: 0, y: 2.75, z: 0, vx: v0 * Math.cos(ang), vy: v0 * Math.sin(ang), vz: 0, t: 0, ground: false, slide: 0, ctl: 0, steer: 0, skipped: false, puffed: false });
    path = []; pathT = 0; stallSaid = 0; recenter();
    sfx.whoosh(0.5 + p); show("dist", true); stopHand(); hint(`<span class="emo">👆</span><span class="emo">🪶</span>&nbsp;&nbsp;<span class="emo">👇</span><span class="emo">⚡</span>`); setTimeout(() => phase === "flight" && hint(""), 3000);
    if (ghost) ghost.visible = true;
    const pb = $("puff"); if (pb) { pb.style.display = ""; pb.style.opacity = 1; pb.classList.add("on"); }
  }

  updates.push((dt, t) => {
    const p = plane.position;
    if (phase === "aim") {
      const l = pull ? launch() : { p: 0, ang: 0.2 };
      world(-l.p * 0.5, 2.75 - l.p * 0.2, 0, p); plane.rotation.set(0, -Math.PI / 2, 0); plane.rotateX(l.ang); plane.rotateZ(Math.sin(t * 40) * 0.03 * l.p * l.p);   // drawn back and trembling at full stretch
      camWant.set(-22, LAUNCH_Y + 4, 12); look3.set(30, LAUNCH_Y - 5, 0);
      if (pull) preview(); air.set(2);
    } else if (phase === "flight" || phase === "landed") {
      const s = readSteer(); sim.ctl = phase === "flight" ? s.y : 0; sim.steer = phase === "flight" ? s.x : 0;
      for (let i = 0; i < 4; i++) step(dt / 4);
      world(sim.x, sim.y, sim.z, p);
      if (!sim.ground) {
        const v = new THREE.Vector3(sim.vx, sim.vy, sim.vz);
        m4.lookAt(p, p.clone().add(v), up); plane.quaternion.setFromRotationMatrix(m4); plane.rotateZ(-sim.steer * 0.5 + Math.sin(t * 2) * 0.06);
        trailT += dt; if (trailT > 0.09) { trailT = 0; const d = new THREE.Mesh(puffGeo, puffMat); d.position.copy(p); scene.add(d); trail.push(d); }
        pathT += dt; if (pathT > 0.1) { pathT -= 0.1; path.push([+sim.x.toFixed(2), +sim.y.toFixed(2), +sim.z.toFixed(2)]); }
        air.set(Math.hypot(sim.vx, sim.vy) * 4);
      } else { flatQ.setFromEuler(flatE.set(0.04, -Math.PI / 2, 0.08)); plane.quaternion.slerp(flatQ, Math.min(1, dt * 6)); p.y = H(p.x, p.z) + 0.9; air.set(0); }
      if (ghost && ghost.visible) {   // the record flight, replayed at the same moment in time
        const bp = state.bestPath, f = sim.t / 0.1, i = Math.min(bp.length - 1, Math.floor(f)), j = Math.min(bp.length - 1, i + 1), k = f - Math.floor(f);
        const a = world(...bp[i]).clone(), b = world(...bp[j]).clone(), gp = a.clone().lerp(b, k); ghost.position.copy(gp);
        if (b.distanceTo(a) > 0.01) { m4.lookAt(a, b, up); ghost.quaternion.setFromRotationMatrix(m4); }
      }
      camWant.set(p.x - 40, Math.max(p.y, H(p.x, p.z) + 6) + 8, p.z + 28); look3.set(p.x + 8, p.y - 2, p.z);
      const sc = toScreen(camera, p, 3.5), d = $("dist"); d.style.left = sc.x + "px"; d.style.top = sc.y + "px"; d.textContent = Math.max(0, sim.x).toFixed(1) + " m";
      if (phase === "flight" && sim.ground && sim.slide < 0.05) landed();
    }
    if (!camStarted) { camera.position.copy(camWant); camStarted = true; }
    camera.position.lerp(camWant, Math.min(1, dt * 2)); camera.lookAt(look3);
    aimSun(new THREE.Vector3(camera.position.x + 40, 0, 0));
    if (marker) { const s = toScreen(camera, marker.position, 8), el = $("rec"); if (el) { el.style.display = s.behind ? "none" : "block"; el.style.left = s.x + "px"; el.style.top = s.y + "px"; } }
  });

  // ---------------------------------------------------------------- what the screen shows
  const medalOf = d => MEDALS.find(m => d >= m[1]);
  const windIcon = () => wind > 1.2 ? "➜➜" : wind > 0.4 ? "➜" : wind < -0.4 ? "⬅" : "·";
  // the top of the screen: five little planes for the five throws, and a windsock that points the way the wind blows
  function frame() {
    const cur = Math.min(throwN + (phase === "aim" ? 1 : 0), THROWS);
    const planes = Array.from({ length: THROWS }, (_, i) => `<span class="emo" style="font-size:${i + 1 === cur && phase !== "done" ? 4.4 : 3.2}rem;opacity:${i + 1 < cur || phase === "done" ? .3 : 1};filter:${i + 1 < cur || phase === "done" ? "grayscale(1)" : "none"}">✈️</span>`).join("");
    hud.innerHTML = `${home()}
      <div class="tag mid" style="gap:1rem">${planes}</div>
      <div class="tag" style="right:var(--edge);top:3rem;padding:1.2rem 2.8rem"><span class="emo">🎐</span><span style="font-size:4rem;color:${wind < -0.4 ? "#b43a22" : "var(--brown)"}">${windIcon()}</span></div>
      ${marker ? `<div class="flagtag" id="rec">⭐ ${state.best.toFixed(1)} m</div>` : ""}
      <svg id="aimsvg" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"></svg>
      <div class="emo" id="hand" style="position:absolute;font-size:8rem;pointer-events:none;display:none">👆</div>
      <div class="dist" id="dist" style="display:none"></div>
      <div class="toast" id="toast"></div>
      <div class="tag hint" id="hint" style="display:none"></div>
      ${disc("puff", "🌬️", "--d:max(80px,18rem);right:var(--edge);bottom:3.4rem;display:none", "hot")}
      <div id="ban"></div>`;
    const pb = $("puff");
    pb.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); blow(); });
    toast = toaster($("toast"));
  }
  const $ = id => document.getElementById(id);
  const show = (id, on) => { const e = $(id); if (e) e.style.display = on ? "" : "none"; };
  const hint = html => { const h = $("hint"); if (!h) return; h.innerHTML = html; show("hint", !!html); };
  let toast = () => {};
  const banner = html => { $("ban").innerHTML = html; };
  // a hand shows the pull: from the plane, back and down, then it lets go
  let handAnim = null;
  function aimHint() {
    hint(""); const h = $("hand"); if (!h || state.throws > 6) return;
    const ps = toScreen(camera, plane.position); h.style.display = "block";
    handAnim = h.animate([{ transform: `translate(${ps.x - 30}px, ${ps.y - 10}px)`, opacity: 0 }, { transform: `translate(${ps.x - 30}px, ${ps.y - 10}px)`, opacity: 1, offset: .15 },
      { transform: `translate(${ps.x - 30 - innerWidth * .12}px, ${ps.y - 10 + innerHeight * .14}px)`, opacity: 1, offset: .7 }, { transform: `translate(${ps.x - 30 - innerWidth * .12}px, ${ps.y - 10 + innerHeight * .14}px)`, opacity: 0 }],
      { duration: 1900, iterations: Infinity, delay: 600 });
  }
  const stopHand = () => { handAnim?.cancel(); handAnim = null; show("hand", false); };

  function placeMarker() {
    if (marker) dispose(marker); if (!state.best || !state.bestPath) { marker = null; return; }
    const last = state.bestPath[state.bestPath.length - 1], g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 8), new THREE.MeshStandardMaterial({ color: 0xf4f4f4 })); pole.position.y = 3; pole.castShadow = true; g.add(pole);
    const f = makeFlag(canvasTex(128, 96, c => { c.fillStyle = "#2f6fd6"; c.fillRect(0, 0, 128, 96); c.font = "64px sans-serif"; c.textAlign = "center"; c.fillText("⭐", 64, 72); }), 3, 2.2); f.position.set(1.5, 5, 0); g.add(f);
    const x = -2 + state.best * U, z = last[2] * U + 6; g.position.set(x, H(x, z), z); scene.add(g); marker = g;
  }
  function nextThrow() {
    if (throwN >= THROWS) return finish();
    phase = "aim"; wind = rnd(-0.6, 2);
    trail.forEach(d => scene.remove(d)); trail.length = 0;
    Object.assign(sim, { x: 0, y: 2.75, z: 0, vx: 0, vy: 0, vz: 0, t: 0, ground: false, slide: 0, ctl: 0, steer: 0 });
    if (ghost) ghost.visible = false;
    placeThermals(); frame(); aimHint();
    
  }
  // after each throw: a card with the distance (and a medal or a record when there is one); it moves on by itself, or on a tap
  async function landed() {
    phase = "landed"; hint(""); show("puff", false);
    const d = Math.round(Math.max(0, sim.x) * 10) / 10; sessionBest = Math.max(sessionBest, d); state.throws++;
    path.push([+sim.x.toFixed(2), 0.15, +sim.z.toFixed(2)]);
    const record = d > (state.best || 0), m = medalOf(d), newMedal = m && !state.medals[m[0]];
    if (record) { state.best = d; state.bestPath = path; state.bestPlane = { ...design, thumb: undefined }; placeMarker(); }
    if (m) state.medals[m[0]] = true;
    commit();
    show("dist", false);
    if (record && d > 5) { sfx.cheer(); confetti(60); } else sfx.chime();
    if (newMedal) setTimeout(() => sfx.medal(), 500);
    banner(`<div class="sheet result" id="card" style="width:52rem;padding:4rem 4rem 3.6rem"><div class="tape"></div>
      ${m ? `<div class="medal emo" style="width:12rem;height:12rem;font-size:6.6rem">${m[2]}</div>` : ""}
      <div class="big" style="font-size:13rem">${d.toFixed(1)}<small> m</small></div>
      ${record ? `<div class="ribbon">New record!</div>` : newMedal ? `<div class="ribbon" style="background:var(--sun);color:var(--brown)">New medal!</div>` : ""}</div>`);
    let gone = false; const next = () => { if (gone) return; gone = true; banner(""); buildPlanes(); nextThrow(); };
    $("card").addEventListener("pointerdown", next); setTimeout(next, newMedal || record ? 3600 : 2600);
  }
  // the end of a round: the best throw, the medals so far, and two discs
  function finish() {
    phase = "done"; frame();
    const shelf = MEDALS.slice().reverse().map(m => `<span class="emo${state.medals[m[0]] ? " got" : ""}">${m[2]}</span>`).join("");
    banner(`<div class="sheet result"><div class="tape"></div><div class="medal emo">🏆</div>
      <div class="big">${sessionBest.toFixed(1)}<small> m</small></div><div class="sub">⭐ ${state.best.toFixed(1)} m</div>
      <div class="shelf">${shelf}</div>
      <div class="actions"><button class="disc btn" id="again"><span class="emo">🔁</span></button><button class="disc btn" id="out"><span class="emo">🏠</span></button></div></div>`);
    $("again").onclick = () => { sfx.rustle(); go("contest"); };
    $("out").onclick = () => { sfx.rustle(); go("menu"); };
    sfx.cheer(); confetti();
  }

  attachDrag(document.body);
  hud.style.pointerEvents = "none";
  window.__contest = { simulate(p, ang, opt = {}) {   // test aid: the whole flight computed at once, no drawing
      const save = { ...sim }, v0 = 5 + Math.pow(p, 0.85) * 10; let skipped = false;
      Object.assign(sim, { x: 0, y: 2.75, z: 0, vx: v0 * Math.cos(ang), vy: v0 * Math.sin(ang), vz: 0, t: 0, ground: false, slide: 0, ctl: opt.ctl || 0, steer: 0, skipped: !!opt.noSkip, puffed: false, noLow: !!opt.noLow });
      for (let i = 0; i < 6000 && !(sim.ground && sim.slide < 0.05); i++) { if (opt.puffAt && !sim.puffed && sim.vy < opt.puffAt) { sim.puffed = true; sim.vx += 0.9; sim.vy = Math.max(sim.vy, 0) + 0.9; } step(0.01, false); skipped = skipped || (sim.skipped && !opt.noSkip); }
      const r = { x: +sim.x.toFixed(1), skipped }; Object.assign(sim, save); return r; },
    release: (p = 0.8, ang = 0.2) => release({ p, ang, v0: 5 + Math.pow(p, 0.85) * 10 }), get phase() { return phase; }, get sim() { return sim; } };
  buildPlanes(); placeMarker();
  E.start();
  nextThrow();
}
