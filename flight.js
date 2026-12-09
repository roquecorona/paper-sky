// The flying controls shared by every Free Fly place: steering (tilt, drag, arrow keys), boost, loop, a following camera,
// the glass HUD (speed and height dials, boost and loop buttons), wind sound and the ring arrow.
import * as THREE from "three";
import { toScreen, pick, rnd } from "./util.js";
import { sfx, windBed } from "./audio.js";
import { readSteer, attachDrag, recenter } from "./input.js";
import { flight, makePlane } from "./props.js";
import { active } from "./store.js";

export function flyer(o) {
  const { E, hud, ground, home } = o;
  const { scene, camera, aimSun, updates } = E;
  const F = flight(active());
  const plane = makePlane(active()); plane.scale.setScalar(o.planeScale || 2.2); scene.add(plane);
  const pos = o.start.clone();
  let throttle = 1, yaw = o.yaw || 0, pitch = 0, bank = 0, speed = 0, boost = 0, loop = 0, loopPitch = 0, bumpAt = 0;
  const base = (o.speed || 24) * (0.8 + 0.45 * F.speed), turnRate = 0.75 + F.tricks * 0.35;
  const minAlt = o.minAlt ?? 34, ceiling = o.ceiling ?? 460, radius = o.radius ?? 1250, cx = o.center?.x ?? 0, cz = o.center?.z ?? 0;
  const camBack = o.camBack || 15, camUp = o.camUp || 3.6;
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, "YXZ"), fwd = new THREE.Vector3(), camPos = new THREE.Vector3(), tmp = new THREE.Vector3();
  let camStarted = false;
  const air = windBed();
  const clamp1 = v => THREE.MathUtils.clamp(v, -1, 1);
  const wrap = d => { while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
  const api = { pos, plane, get speed() { return speed; }, get yaw() { return yaw; }, set yaw(v) { yaw = v; }, fwd, alt: 0, onTick: null, helper: null };

  updates.push((dt, t) => {
    const s = readSteer(), h = api.helper ? api.helper(yaw, pitch) : { x: 0, y: 0 }, free = 1 - Math.min(1, Math.abs(s.x) + Math.abs(s.y));
    const sx = clamp1(s.x + h.x * 0.2 * free), sy = clamp1(s.y + h.y * 0.15 * free);
    const g = ground(pos.x, pos.z), alt = pos.y - g; api.alt = alt;
    boost = Math.max(0, boost - dt);
        const targetSpeed = base * throttle * (boost > 0 ? 1.8 : 1) * (1 - pitch * 0.35);
    speed += (targetSpeed - speed) * Math.min(1, dt * (boost > 0 ? 3 : 1.2));
    if (loop > 0) {
      loop -= dt; loopPitch += dt * (Math.PI * 2 / 2.4); bank += (0 - bank) * Math.min(1, dt * 4);
      if (loop <= 0) { loopPitch = 0; pitch = 0; }
    } else {
      bank += (sx * 0.85 - bank) * Math.min(1, dt * 2.5);
      let pt = sy * 0.55;
      if (alt < minAlt) pt = Math.max(pt, (minAlt - alt) / minAlt * 0.6);    // the ground gently pushes the nose up
      if (pos.y > ceiling) pt = Math.min(pt, -0.3);                          // and the sky has a soft ceiling
      pitch += (pt - pitch) * Math.min(1, dt * 2);
      if (Math.hypot(pos.x - cx, pos.z - cz) > radius) yaw += wrap(Math.atan2(-(cx - pos.x), -(cz - pos.z)) - yaw) * dt * 0.8;   // far out: turn for home
    }
    yaw -= bank * turnRate * dt;
    e.set(pitch + loopPitch, yaw, -bank); q.setFromEuler(e);
    fwd.set(0, 0, -1).applyQuaternion(q);
    if (!api.frozen) pos.addScaledVector(fwd, speed * dt);
    if (o.hardFloor) { const fl0 = g + minAlt * 0.6; if (pos.y < fl0) { pos.y += (fl0 - pos.y) * Math.min(1, dt * 3); pitch = Math.max(pitch, 0.2); } }   // cities: an invisible cushion keeps you above the rooftops
    else {
      const ahead = ground(pos.x + fwd.x * speed * 0.6, pos.z + fwd.z * speed * 0.6);   // a hill coming up: lift the nose early
      if (pos.y < ahead + 4) pitch = Math.max(pitch, Math.min(0.5, (ahead + 4 - pos.y) * 0.05));
      if (pos.y < g + 3) { pos.y += (g + 3 - pos.y) * Math.min(1, dt * 10); pitch = Math.max(pitch, 0.35); if (g + 2 - pos.y > 0 && t - bumpAt > 2) { bumpAt = t; sfx.thud(); } }
    }
    plane.position.copy(pos); plane.quaternion.copy(q); plane.rotateZ(Math.sin(t * 1.3) * 0.03);
    if (loop > 0) camPos.set(0, camUp * 0.85, camBack * 0.87).applyQuaternion(q).add(pos);
    else { e.set(pitch * 0.5, yaw, 0); camPos.set(0, camUp, camBack).applyQuaternion(q2.setFromEuler(e)).add(pos); }
    camPos.y = Math.max(camPos.y, ground(camPos.x, camPos.z) + 3);
    if (!camStarted) { camera.position.copy(camPos); camStarted = true; }
    camera.position.lerp(camPos, Math.min(1, dt * 4));
    camera.lookAt(tmp.copy(pos).addScaledVector(fwd, 10).add(new THREE.Vector3(0, 1.5 - (o.lookDown || 0) * 30, 0)));
    aimSun(pos);
    air.set(speed * (o.windScale || 1.6), boost > 0 ? 1 : 0);
    api.onTick && api.onTick(dt, t);
    hudTick(alt);
  });

  // ---------------------------------------------------------------- the glass HUD: icons, not words
  const dial = (c, id, icon, num) => `<div class="gauge" style="left:${num}px"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="6"/><circle id="${id}" cx="50" cy="50" r="46" fill="none" stroke="${c}" stroke-width="6" stroke-dasharray="0 400" transform="rotate(-90 50 50)" stroke-linecap="round"/></svg><div><b id="${id}n">0</b><span style="font-size:22px">${icon}</span></div></div>`;
  hud.innerHTML = `${home("pick")}
    ${o.topChip || ""}
    ${dial("#7fd8ff", "gs", "💨", 24)}${dial("#9be88f", "gh", "⛰️", 166)}
    <button class="bigbtn btn glass" id="boost" style="right:26px;bottom:26px;font-size:60px">🚀</button>
    <button class="bigbtn btn glass" id="loop" style="right:190px;bottom:40px;width:110px;height:110px;font-size:46px">🔄</button>
    <div id="arrow" style="position:absolute;width:0;height:0;border-left:22px solid transparent;border-right:22px solid transparent;border-bottom:44px solid #ffc83a;filter:drop-shadow(0 3px 2px rgba(0,0,0,.3));display:none"></div>
    <div class="toast" id="toast" style="opacity:0"></div>
    <div class="hint" id="hint">📱 ↔️ ✈️</div>
    <div class="glass" id="thr" style="position:absolute;right:30px;top:50%;transform:translateY(-50%);width:64px;height:260px;border-radius:32px;pointer-events:auto;touch-action:none">
      <div style="position:absolute;left:50%;top:8px;transform:translateX(-50%);font-size:22px">🐇</div>
      <div style="position:absolute;left:50%;bottom:8px;transform:translateX(-50%);font-size:22px">🐢</div>
      <div style="position:absolute;left:29px;top:44px;bottom:44px;width:6px;border-radius:3px;background:rgba(255,255,255,.35)"></div>
      <div id="thrk" style="position:absolute;left:12px;width:40px;height:40px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#fff,#d9dde3);box-shadow:0 3px 8px rgba(0,0,0,.35)"></div></div>
    ${o.extraHud || ""}`;
  const $ = id => document.getElementById(id);
  attachDrag(document.body);
  // speed slider: drag the knob up for fast, down for slow (0.35x to 1.6x); it never steers the plane
  const thr = $("thr"), knob = $("thrk"), T0 = 0.35, T1 = 1.6;
  const showThr = () => { const k = (throttle - T0) / (T1 - T0); knob.style.top = 44 + (1 - k) * (260 - 88) - 20 + "px"; };
  const setThr = e => { const r = thr.getBoundingClientRect(), k = THREE.MathUtils.clamp(1 - (e.clientY - r.top - 44) / (r.height - 88), 0, 1); throttle = T0 + k * (T1 - T0); showThr(); };
  thr.addEventListener("pointerdown", e => { e.stopPropagation(); thr.setPointerCapture(e.pointerId); setThr(e); });
  thr.addEventListener("pointermove", e => { if (thr.hasPointerCapture(e.pointerId)) { e.stopPropagation(); setThr(e); } });
  showThr();
  addEventListener("keydown", e => { if (e.key === "=" || e.key === "+" || e.key === "PageUp") { throttle = Math.min(T1, throttle + 0.1); showThr(); } if (e.key === "-" || e.key === "PageDown") { throttle = Math.max(T0, throttle - 0.1); showThr(); } });
  $("boost").onclick = () => { boost = 1.6; sfx.whoosh(1.2); };
  $("loop").onclick = () => { if (loop > 0) return; loop = 2.4; loopPitch = 0; pitch = 0; sfx.whoosh(0.8); };
  api.toast = (txt, ms = 1400) => { const el = $("toast"); el.textContent = txt; el.style.opacity = 1; clearTimeout(api.toast.t); api.toast.t = setTimeout(() => (el.style.opacity = 0), ms); };
  api.target = null;   // a world point to show an edge arrow toward, when it is off screen
  let shown = 0;
  function hudTick(alt) {
    if (++shown % 4) return;
    const sp = Math.round(speed * (o.speedShow || 1.6)), ht = Math.max(0, Math.round(alt / (o.heightDiv || 2)));
    $("gsn").textContent = sp; $("ghn").textContent = ht;
    $("gs").setAttribute("stroke-dasharray", `${Math.min(289, sp / (o.speedMax || 90) * 289)} 400`); $("gh").setAttribute("stroke-dasharray", `${Math.min(289, ht / (o.heightMax || 120) * 289)} 400`);
    const ar = $("arrow"), T = api.target;
    if (!T) { ar.style.display = "none"; return; }
    const p = toScreen(camera, T), on = !p.behind && p.x > 40 && p.x < innerWidth - 40 && p.y > 40 && p.y < innerHeight - 40;
    ar.style.display = on ? "none" : "block";
    if (!on) {
      let dx = p.x - innerWidth / 2, dy = p.y - innerHeight / 2; if (p.behind) { dx = -dx; dy = -dy; }
      const ang = Math.atan2(dy, dx), r = Math.min(innerWidth, innerHeight) * 0.36;
      ar.style.left = innerWidth / 2 + Math.cos(ang) * r - 22 + "px"; ar.style.top = innerHeight / 2 + Math.sin(ang) * r - 22 + "px"; ar.style.transform = `rotate(${ang + Math.PI / 2}rad)`;
    }
  }
  api.confetti = () => { for (let i = 0; i < 90; i++) { const c = document.createElement("div"); c.className = "confetti"; c.style.left = Math.random() * 100 + "vw"; c.style.background = pick(["#ff5a3c", "#ffc83a", "#6fdc5a", "#3d7be4", "#9b5cff", "#ff8fd0"]); c.style.animationDuration = rnd(2, 4) + "s"; c.style.animationDelay = rnd(0, 0.8) + "s"; document.body.appendChild(c); setTimeout(() => c.remove(), 5000); } };
  recenter();
  setTimeout(() => { const h = $("hint"); if (h) h.style.opacity = 0; }, 8000);
  return api;
}
