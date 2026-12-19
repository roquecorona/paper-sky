// The flying controls shared by every Free Fly place: steering (tilt, drag, arrow keys), boost, loop, a following camera,
// a simple HUD (home, ring count, a loop button and a rocket button), wind sound and the ring arrow.
import * as THREE from "three";
import { toScreen, pick, rnd, canvasTex } from "./util.js";
import { sfx, windBed, skimBed } from "./audio.js";
import { Q } from "./quality.js";
import { readSteer, attachDrag, recenter } from "./input.js";
import { flight, makePlane } from "./props.js";
import { active } from "./store.js";
import { disc, toaster, confetti } from "./ui.js";

export function flyer(o) {
  const { E, hud, ground, home } = o;
  const { scene, camera, aimSun, updates } = E;
  const F = flight(active());
  const plane = makePlane(active()); plane.scale.setScalar(o.planeScale || 2.2); scene.add(plane);
  const pos = o.start.clone();
  let throttle = 1, yaw = o.yaw || 0, pitch = 0, bank = 0, speed = 0, boost = 0, boostK = 0, loop = 0, loopPitch = 0, bumpAt = 0, updraftT = 0, updraftK = 0, skimK = 0, splashAt = -10;
  const LOOP_T = 2.2, BOOST_T = 2.4, fov0 = camera.fov;
  const base = (o.speed || 24) * (0.8 + 0.45 * F.speed), turnRate = 0.75 + F.tricks * 0.35;
  const minAlt = o.minAlt ?? 34, ceiling = o.ceiling ?? 460, radius = o.radius ?? 1250, cx = o.center?.x ?? 0, cz = o.center?.z ?? 0;
  const camBack = o.camBack || 15, camUp = o.camUp || 3.6;
  const isWater = o.isWater || (() => false);
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qc = new THREE.Quaternion(), up = new THREE.Vector3(), camL = new THREE.Vector3(), look = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, "YXZ"), fwd = new THREE.Vector3(), rightV = new THREE.Vector3(), camPos = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmp3 = new THREE.Vector3();
  let camStarted = false;
  const air = windBed(), skimAudio = skimBed();
  const clamp1 = v => THREE.MathUtils.clamp(v, -1, 1);
  const wrap = d => { while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

  // ---------------------------------------------------------------- wingtip air ribbons (soft vapor trails on boost, loops, turns and updrafts)
  const RIB_N = Q.lite ? 28 : 40;
  const ribMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute float aAlpha; attribute float aWarm; varying float vAlpha; varying float vWarm; varying vec2 vUv; varying float vDist;
      void main(){ vAlpha = aAlpha; vWarm = aWarm; vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vAlpha; varying float vWarm; varying vec2 vUv; varying float vDist;
      void main(){ float e = sin(vUv.y * 3.14159265); float soft = e * e;
        float fade = smoothstep(0.0, 0.1, vUv.x) * (1.0 - smoothstep(0.32, 1.0, vUv.x)) * smoothstep(4.0, 11.0, vDist);
        float a = vAlpha * soft * fade; if (a < 0.004) discard;
        vec3 col = mix(vec3(0.96, 0.98, 1.0), vec3(1.0, 0.92, 0.72), vWarm);
        gl_FragColor = vec4(col, a); }`,
  });
  function makeRibbon(localTip) {
    const posA = new Float32Array(RIB_N * 2 * 3), uvA = new Float32Array(RIB_N * 2 * 2), alpA = new Float32Array(RIB_N * 2), wrmA = new Float32Array(RIB_N * 2);
    const idx = [];
    for (let i = 0; i < RIB_N; i++) { const u = i / (RIB_N - 1); uvA[i * 4] = u; uvA[i * 4 + 1] = 0; uvA[i * 4 + 2] = u; uvA[i * 4 + 3] = 1; }
    for (let i = 0; i < RIB_N - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(posA, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvA, 2));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpA, 1));
    geo.setAttribute("aWarm", new THREE.BufferAttribute(wrmA, 1));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, ribMat); mesh.frustumCulled = false; mesh.renderOrder = 3; scene.add(mesh);
    const pts = Array.from({ length: RIB_N }, () => ({ x: 0, y: 0, z: 0, a: 0, w: 0 }));
    return { localTip, pts, posA, alpA, wrmA, geo, init: false };
  }
  const tipPts = plane.userData.tips || [new THREE.Vector3(-1.8, 0.3, 1.5), new THREE.Vector3(1.8, 0.3, 1.5)];
  const ribbons = tipPts.map(makeRibbon);
  function resetRibbons() { ribbons.forEach(r => (r.init = false)); }
  function stepRibbons(dt, headA, headW) {
    plane.updateMatrixWorld();
    for (const r of ribbons) {
      tmp.copy(r.localTip).applyMatrix4(plane.matrixWorld);
      if (!r.init) {
        for (let i = 0; i < RIB_N; i++) { r.pts[i].x = tmp.x; r.pts[i].y = tmp.y; r.pts[i].z = tmp.z; r.pts[i].a = 0; r.pts[i].w = 0; }
        r.init = true;
      } else {
        const dx = tmp.x - r.pts[1].x, dy = tmp.y - r.pts[1].y, dz = tmp.z - r.pts[1].z;
        if (dx * dx + dy * dy + dz * dz >= 1.7) {
          for (let i = RIB_N - 1; i >= 1; i--) {
            const p = r.pts[i], q0 = r.pts[i - 1];
            p.x = q0.x; p.y = q0.y; p.z = q0.z; p.a = q0.a; p.w = q0.w;
          }
        }
        r.pts[0].x = tmp.x; r.pts[0].y = tmp.y; r.pts[0].z = tmp.z; r.pts[0].a = headA; r.pts[0].w = headW;
      }
      const decay = Math.max(0, 1 - dt * 0.72);
      for (let i = 1; i < RIB_N; i++) r.pts[i].a *= decay;
      for (let i = 0; i < RIB_N; i++) {
        const p = r.pts[i], prev = r.pts[Math.max(0, i - 1)], next = r.pts[Math.min(RIB_N - 1, i + 1)];
        tmp2.set(prev.x - next.x, prev.y - next.y, prev.z - next.z);
        if (tmp2.lengthSq() < 1e-6) tmp2.copy(fwd); else tmp2.normalize();
        tmp3.set(camera.position.x - p.x, camera.position.y - p.y, camera.position.z - p.z).cross(tmp2);
        if (tmp3.lengthSq() < 1e-6) tmp3.copy(rightV); else tmp3.normalize();
        const u = i / (RIB_N - 1), hw = (0.12 + u * 0.22) * (1 + p.w * 0.14);
        const k = i * 6;
        r.posA[k] = p.x - tmp3.x * hw; r.posA[k + 1] = p.y - tmp3.y * hw; r.posA[k + 2] = p.z - tmp3.z * hw;
        r.posA[k + 3] = p.x + tmp3.x * hw; r.posA[k + 4] = p.y + tmp3.y * hw; r.posA[k + 5] = p.z + tmp3.z * hw;
        r.alpA[i * 2] = r.alpA[i * 2 + 1] = p.a;
        r.wrmA[i * 2] = r.wrmA[i * 2 + 1] = p.w;
      }
      r.geo.attributes.position.needsUpdate = true;
      r.geo.attributes.aAlpha.needsUpdate = true;
      r.geo.attributes.aWarm.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------- water skimming: sunlit spray fanning out beside the wings and a white V-wake on the water
  const SPRAY_N = Q.lite ? 130 : 210;
  const sprayTex = canvasTex(64, 64, g => {
    const gr = g.createRadialGradient(32, 32, 1, 32, 32, 30);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.28, "rgba(240,252,255,0.85)"); gr.addColorStop(0.62, "rgba(215,244,255,0.28)"); gr.addColorStop(1, "rgba(200,240,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  const spPos = new Float32Array(SPRAY_N * 3), spSize = new Float32Array(SPRAY_N), spAlpha = new Float32Array(SPRAY_N);
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
  spGeo.setAttribute("aSize", new THREE.BufferAttribute(spSize, 1));
  spGeo.setAttribute("aAlpha", new THREE.BufferAttribute(spAlpha, 1));
  const spUniforms = { uMap: { value: sprayTex }, uScale: { value: innerHeight * 0.55 } };
  const spMat = new THREE.ShaderMaterial({
    uniforms: spUniforms, transparent: true, depthWrite: false,
    vertexShader: `attribute float aSize; attribute float aAlpha; varying float vAlpha; uniform float uScale;
      void main(){ vAlpha = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 0.0, 64.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D uMap; varying float vAlpha;
      void main(){ if (vAlpha < 0.01) discard; vec4 c = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(c.rgb, c.a * vAlpha); }`,
  });
  const sprayMesh = new THREE.Points(spGeo, spMat); sprayMesh.frustumCulled = false; sprayMesh.renderOrder = 3; scene.add(sprayMesh);
  addEventListener("resize", () => (spUniforms.uScale.value = innerHeight * 0.55));
  const spray = Array.from({ length: SPRAY_N }, () => ({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, s0: 1, s1: 2, foam: false }));
  let spCursor = 0, spAcc = 0;
  function spawnSpray(sideSign, foam, intensity) {
    const p = spray[spCursor]; spCursor = (spCursor + 1) % SPRAY_N;
    const spread = (foam ? rnd(1.4, 3.8) : rnd(1.8, 4.4)) * sideSign;
    const ahead = foam ? rnd(-1.2, 2.0) : rnd(0.2, 3.8);
    p.x = pos.x + rightV.x * spread + fwd.x * ahead;
    p.z = pos.z + rightV.z * spread + fwd.z * ahead;
    p.y = foam ? 0.35 : 0.55 + rnd(0, 0.8);
    const out = (foam ? rnd(5.5, 11.5) : rnd(9.5, 18.0)) * (0.55 + intensity * 0.65) * sideSign;
    const carry = speed * (foam ? 0.25 : 0.68);
    p.vx = rightV.x * out + fwd.x * carry + rnd(-0.8, 0.8);
    p.vz = rightV.z * out + fwd.z * carry + rnd(-0.8, 0.8);
    p.vy = foam ? 0 : rnd(7.5, 15.5) * (0.45 + intensity * 0.65);
    p.max = foam ? rnd(0.95, 1.5) : rnd(0.55, 0.95);
    p.life = p.max; p.foam = foam;
    p.s0 = (foam ? rnd(2.2, 3.8) : rnd(0.9, 1.9)) * (0.7 + intensity * 0.45);
    p.s1 = p.s0 * (foam ? 2.1 : 1.7);
  }
  function stepSpray(dt, intensity) {
    if (intensity > 0.04) {
      spAcc += dt * (Q.lite ? 70 : 120) * (0.4 + intensity * 0.8);
      while (spAcc >= 1) { spAcc -= 1; const sg = Math.random() < 0.5 ? -1 : 1; spawnSpray(sg, Math.random() < 0.35, intensity); }
    } else spAcc = 0;
    let alive = false;
    for (let i = 0; i < SPRAY_N; i++) {
      const p = spray[i];
      if (p.life <= 0) { spAlpha[i] = 0; spSize[i] = 0; continue; }
      alive = true; p.life -= dt;
      if (p.life <= 0) { spAlpha[i] = 0; spSize[i] = 0; continue; }
      p.x += p.vx * dt; p.z += p.vz * dt;
      if (!p.foam) { p.vy -= 17.5 * dt; p.y = Math.max(0.28, p.y + p.vy * dt); p.vx *= 1 - dt * 1.3; p.vz *= 1 - dt * 1.3; }
      else { p.vx *= 1 - dt * 2.0; p.vz *= 1 - dt * 2.0; }
      const u = 1 - p.life / p.max;
      spPos[i * 3] = p.x; spPos[i * 3 + 1] = p.y; spPos[i * 3 + 2] = p.z;
      spSize[i] = p.s0 + (p.s1 - p.s0) * u;
      spAlpha[i] = (p.foam ? 0.68 : 0.88) * Math.sin(Math.min(1, u * 5) * Math.PI * 0.5) * (1 - u);
    }
    if (alive || intensity > 0) {
      spGeo.attributes.position.needsUpdate = true;
      spGeo.attributes.aSize.needsUpdate = true;
      spGeo.attributes.aAlpha.needsUpdate = true;
    }
  }

  const api = {
    pos, plane, get speed() { return speed; }, get yaw() { return yaw; }, set yaw(v) { yaw = v; },
    get pitch() { return pitch; }, set pitch(v) { pitch = v; }, get bank() { return bank; }, set bank(v) { bank = v; },
    get skim() { return skimK; }, get updraft() { return updraftK; },
    fwd, alt: 0, onTick: null, helper: null,
    addUpdraft(lift, dt) {
      updraftT = 0.25;
      pos.y = Math.min(ceiling, pos.y + lift * dt);
      pitch = Math.min(0.45, pitch + 0.42 * dt);
      speed = Math.min(base * 1.9, speed + 7 * dt);
    },
    triggerBoost() { boost = BOOST_T; sfx.whoosh(1.4); },
    triggerLoop() { if (loop > 0) return; loop = LOOP_T; sfx.whoosh(0.8); },
    resetTrails: resetRibbons,
  };

  updates.push((dt, t) => {
    const s = readSteer(), h = api.helper ? api.helper(yaw, pitch) : { x: 0, y: 0 }, free = 1 - Math.min(1, Math.abs(s.x) + Math.abs(s.y));
    const sx = clamp1(s.x + h.x * 0.2 * free), sy = clamp1(s.y + h.y * 0.15 * free);
    const g = ground(pos.x, pos.z), alt = pos.y - g; api.alt = alt;
    const overWater = isWater(pos.x, pos.z);
    const aheadX = pos.x + fwd.x * speed * 0.65, aheadZ = pos.z + fwd.z * speed * 0.65;
    const aheadWater = overWater && isWater(aheadX, aheadZ);
    const effMinAlt = aheadWater ? 7 : minAlt;
    boost = Math.max(0, boost - dt);
    boostK += ((boost > 0 ? 1 : 0) - boostK) * Math.min(1, dt * (boost > 0 ? 6 : 1.5));   // 0..1, how much rocket is on right now
    updraftT = Math.max(0, updraftT - dt);
    updraftK += ((updraftT > 0 ? 1 : 0) - updraftK) * Math.min(1, dt * (updraftT > 0 ? 6 : 2));
    const targetSpeed = base * throttle * (1 + boostK * 1.6) * (1 - pitch * 0.35);
    speed += (targetSpeed - speed) * Math.min(1, dt * (boost > 0 ? 5 : 1.2));
    if (loop > 0) {
      // the loop: one smooth turn, slow in and slow out so there is never a kick
      loop = Math.max(0, loop - dt); const k = 1 - loop / LOOP_T;
      loopPitch = Math.PI * 2 * (k * k * (3 - 2 * k)); bank += (0 - bank) * Math.min(1, dt * 4); pitch += (0 - pitch) * Math.min(1, dt * 3);
      if (loop === 0) loopPitch = 0;
    } else {
      bank += (sx * 0.85 - bank) * Math.min(1, dt * 2.5);
      let pt = sy * 0.55;
      if (alt < effMinAlt) pt = Math.max(pt, (effMinAlt - alt) / effMinAlt * (aheadWater ? 0.32 : 0.6));    // over open water you can swoop low to skim; hills still lift the nose
      if (pos.y > ceiling) pt = Math.min(pt, -0.3);                          // and the sky has a soft ceiling
      pitch += (pt - pitch) * Math.min(1, dt * 2);
      if (Math.hypot(pos.x - cx, pos.z - cz) > radius) yaw += wrap(Math.atan2(-(cx - pos.x), -(cz - pos.z)) - yaw) * dt * 0.8;   // far out: turn for home
    }
    yaw -= bank * turnRate * dt;
    e.set(pitch + loopPitch, yaw, -bank); q.setFromEuler(e);
    fwd.set(0, 0, -1).applyQuaternion(q);
    rightV.set(1, 0, 0).applyQuaternion(q);
    if (!api.frozen) pos.addScaledVector(fwd, speed * dt);
    if (o.hardFloor) { const fl0 = g + minAlt * 0.6; if (pos.y < fl0) { pos.y += (fl0 - pos.y) * Math.min(1, dt * 3); pitch = Math.max(pitch, 0.2); } }   // cities: an invisible cushion keeps you above the rooftops
    else {
      const ahead = ground(pos.x + fwd.x * speed * 0.6, pos.z + fwd.z * speed * 0.6);   // a hill coming up: lift the nose early
      const aheadClear = aheadWater ? 2.5 : 4;
      if (loop === 0 && pos.y < ahead + aheadClear) pitch = Math.max(pitch, Math.min(0.5, (ahead + aheadClear - pos.y) * 0.05));
      if (pos.y < g + 3) {
        pos.y += (g + 3 - pos.y) * Math.min(1, dt * 10);
        pitch = Math.max(pitch, overWater ? 0.16 : 0.35);
        if (!overWater && g + 2 - pos.y > 0 && t - bumpAt > 2) { bumpAt = t; sfx.thud(); }
      }
    }
    api.onTick && api.onTick(dt, t);
    plane.position.copy(pos); plane.quaternion.copy(q); plane.rotateZ(Math.sin(t * 1.3) * 0.03);
    // the camera rides behind; during a loop it turns with the plane (its 'up' follows the wings), blended in and out, so the screen never flips
    const kl = loop > 0 ? Math.sin(Math.PI * (1 - loop / LOOP_T)) : 0, w = Math.min(1, kl * 2.2);
    e.set(pitch * 0.5, yaw, 0); q2.setFromEuler(e); qc.copy(q2).slerp(q, w);
    const back = camBack * (1 + boostK * 0.35);
    camL.set(0, camUp, back).applyQuaternion(qc).add(pos);
    if (loop === 0) camL.y = Math.max(camL.y, ground(camL.x, camL.z) + 3);
    if (!camStarted) { camera.position.copy(camL); camStarted = true; }
    camera.position.lerp(camL, Math.min(1, dt * (loop > 0 ? 9 : 5)));
    up.set(0, 1, 0).applyQuaternion(qc); camera.up.copy(up);
    look.set(0, 1.5 - (o.lookDown || 0) * 30, 0).applyQuaternion(qc);
    camera.lookAt(tmp.copy(pos).addScaledVector(fwd, 10).add(look));
    // wingtip ribbons & water skimming wake
    const turnA = Math.max(0, (Math.abs(bank) - 0.16) / 0.65) * 0.45;
    const headA = Math.min(0.58, Math.max(turnA, loop > 0 ? 0.56 : 0, boostK * 0.58, updraftK * 0.52));
    const headW = Math.min(1, Math.max(boostK * 0.55, updraftK));
    stepRibbons(dt, headA, headW);
    const prevSkim = skimK;
    skimK = (overWater && loop === 0 && pos.y < 14.5) ? THREE.MathUtils.clamp(1 - (pos.y - 3) / 11.5, 0, 1) : 0;
    if (skimK > 0.15 && prevSkim <= 0.08 && t - splashAt > 1.4) { splashAt = t; sfx.splash(); }
    stepSpray(dt, skimK);
    skimAudio.set(skimK * Math.min(1, speed / 20));
    // the rocket you can feel: the view widens, the wind roars, streaks fly past
    const fv = fov0 + boostK * 16; if (Math.abs(camera.fov - fv) > 0.05) { camera.fov = fv; camera.updateProjectionMatrix(); }
    if (boostK > 0.02) { streaks.style.display = "block"; streaks.style.opacity = boostK.toFixed(2); } else if (streaks.style.display !== "none") streaks.style.display = "none";
    aimSun(pos);
    air.set(speed * (o.windScale || 1.6), boost > 0 || updraftK > 0.2 ? 1 : 0);
    hudTick(alt);
    const bOn = boost > 0, lOn = loop > 0;   // the disc glows while its trick is running
    if (bOn !== api._b) { api._b = bOn; $("boost")?.classList.toggle("on", bOn); }
    if (lOn !== api._l) { api._l = lOn; $("loop")?.classList.toggle("on", lOn); }
  });

  // ---------------------------------------------------------------- the HUD: home, what you are collecting, a loop disc and a rocket disc. Nothing else.
  hud.innerHTML = `${home("pick")}
    ${o.topChip || ""}
    <div id="streaks" style="position:absolute;inset:0;opacity:0;pointer-events:none;background:repeating-conic-gradient(from 0deg at 50% 50%, rgba(255,255,255,0) 0deg 5deg, rgba(255,255,255,.16) 5.5deg 6deg, rgba(255,255,255,0) 6.5deg 11deg);-webkit-mask:radial-gradient(circle at 50% 50%, transparent 38%, #000 75%);mask:radial-gradient(circle at 50% 50%, transparent 38%, #000 75%);animation:zoomout .28s linear infinite;display:none;will-change:transform,opacity"></div>
    ${disc("loop", "🔄", "--d:max(60px,13.2rem);right:calc(var(--edge) + max(80px,18rem) + 3rem);bottom:4.4rem")}
    ${disc("boost", "🚀", "--d:max(80px,18rem);right:var(--edge);bottom:3.4rem", "hot")}
    <div id="arrow" style="position:absolute;width:0;height:0;border-left:2.8rem solid transparent;border-right:2.8rem solid transparent;border-bottom:5.4rem solid var(--sun);filter:drop-shadow(0 .5rem .4rem rgba(0,0,0,.3));display:none"></div>
    <div class="toast" id="toast"></div>
    <div class="tag hint" id="hint"><span class="emo">📱</span><span class="emo">↔️</span><span class="emo">✈️</span></div>
    ${o.extraHud || ""}`;
  const $ = id => document.getElementById(id);
  const streaks = $("streaks");
  attachDrag(document.body);
  // buttons answer on touch-down, so they work while another finger is steering (a 'click' is dropped during a second touch)
  const press = (id, fn) => $(id).addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); fn(); $(id).animate([{ transform: "translateY(.5rem) scale(.9)" }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(.2,1.6,.4,1)" }); });
  press("boost", () => { boost = BOOST_T; sfx.whoosh(1.4); });
  press("loop", () => { if (loop > 0) return; loop = LOOP_T; sfx.whoosh(0.8); });
  addEventListener("keydown", e => { if (e.key === " ") { boost = BOOST_T; sfx.whoosh(1.4); } if (e.key === "l" || e.key === "L") { if (!loop) { loop = LOOP_T; sfx.whoosh(0.8); } } });
  api.toast = toaster($("toast"));
  api.target = null;   // a world point to show an edge arrow toward, when it is off screen
  let shown = 0;
  function hudTick(alt) {
    if (++shown % 4) return;
    const ar = $("arrow"), T = api.target;
    if (!T) { ar.style.display = "none"; return; }
    const p = toScreen(camera, T), on = !p.behind && p.x > 40 && p.x < innerWidth - 40 && p.y > 40 && p.y < innerHeight - 40;
    ar.style.display = on ? "none" : "block";
    if (!on) {
      let dx = p.x - innerWidth / 2, dy = p.y - innerHeight / 2; if (p.behind) { dx = -dx; dy = -dy; }
      const ang = Math.atan2(dy, dx), r = Math.min(innerWidth, innerHeight) * 0.36;
      const hw = ar.offsetWidth / 2 || 22; ar.style.left = innerWidth / 2 + Math.cos(ang) * r - hw + "px"; ar.style.top = innerHeight / 2 + Math.sin(ang) * r - hw + "px"; ar.style.transform = `rotate(${ang + Math.PI / 2}rad)`;
    }
  }
  api.confetti = confetti;
  recenter();
  setTimeout(() => { const h = $("hint"); if (h) h.style.opacity = 0; }, 6000);
  return api;
}
