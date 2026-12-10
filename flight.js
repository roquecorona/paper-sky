// The flying controls shared by every Free Fly place: steering (tilt, drag, arrow keys), boost, loop, a following camera,
// a simple HUD (home, ring count, a loop button and a rocket button), wind sound and the ring arrow.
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
  let throttle = 1, yaw = o.yaw || 0, pitch = 0, bank = 0, speed = 0, boost = 0, boostK = 0, loop = 0, loopPitch = 0, bumpAt = 0;
  const LOOP_T = 2.2, BOOST_T = 2.4, fov0 = camera.fov;
  const base = (o.speed || 24) * (0.8 + 0.45 * F.speed), turnRate = 0.75 + F.tricks * 0.35;
  const minAlt = o.minAlt ?? 34, ceiling = o.ceiling ?? 460, radius = o.radius ?? 1250, cx = o.center?.x ?? 0, cz = o.center?.z ?? 0;
  const camBack = o.camBack || 15, camUp = o.camUp || 3.6;
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qc = new THREE.Quaternion(), up = new THREE.Vector3(), camL = new THREE.Vector3(), look = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, "YXZ"), fwd = new THREE.Vector3(), camPos = new THREE.Vector3(), tmp = new THREE.Vector3();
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
    boostK += ((boost > 0 ? 1 : 0) - boostK) * Math.min(1, dt * (boost > 0 ? 6 : 1.5));   // 0..1, how much rocket is on right now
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
      if (loop === 0 && pos.y < ahead + 4) pitch = Math.max(pitch, Math.min(0.5, (ahead + 4 - pos.y) * 0.05));
      if (pos.y < g + 3) { pos.y += (g + 3 - pos.y) * Math.min(1, dt * 10); pitch = Math.max(pitch, 0.35); if (g + 2 - pos.y > 0 && t - bumpAt > 2) { bumpAt = t; sfx.thud(); } }
    }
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
    // the rocket you can feel: the view widens, the wind roars, streaks fly past
    const fv = fov0 + boostK * 16; if (Math.abs(camera.fov - fv) > 0.05) { camera.fov = fv; camera.updateProjectionMatrix(); }
    if (boostK > 0.02) { streaks.style.display = "block"; streaks.style.opacity = boostK.toFixed(2); } else if (streaks.style.display !== "none") streaks.style.display = "none";
    aimSun(pos);
    air.set(speed * (o.windScale || 1.6), boost > 0 ? 1 : 0);
    api.onTick && api.onTick(dt, t);
    hudTick(alt);
  });

  // ---------------------------------------------------------------- the glass HUD: icons, not words
  hud.innerHTML = `${home("pick")}
    ${o.topChip || ""}
    <div id="streaks" style="position:absolute;inset:0;opacity:0;pointer-events:none;background:repeating-conic-gradient(from 0deg at 50% 50%, rgba(255,255,255,0) 0deg 5deg, rgba(255,255,255,.22) 5.5deg 6deg, rgba(255,255,255,0) 6.5deg 11deg);-webkit-mask:radial-gradient(circle at 50% 50%, transparent 32%, #000 70%);mask:radial-gradient(circle at 50% 50%, transparent 32%, #000 70%);animation:zoomout .28s linear infinite;display:none;will-change:transform,opacity"></div>
    <button class="bigbtn btn glass" id="boost" style="right:max(18px,env(safe-area-inset-right));bottom:18px;width:clamp(86px,19vmin,150px);height:clamp(86px,19vmin,150px);font-size:clamp(40px,8.5vmin,62px)">🚀</button>
    <button class="bigbtn btn glass" id="loop" style="right:calc(max(18px,env(safe-area-inset-right)) + clamp(86px,19vmin,150px) + 16px);bottom:18px;width:clamp(66px,14vmin,110px);height:clamp(66px,14vmin,110px);font-size:clamp(30px,6.5vmin,46px)">🔄</button>
    <div id="arrow" style="position:absolute;width:0;height:0;border-left:22px solid transparent;border-right:22px solid transparent;border-bottom:44px solid #ffc83a;filter:drop-shadow(0 3px 2px rgba(0,0,0,.3));display:none"></div>
    <div class="toast" id="toast" style="opacity:0"></div>
    <div class="hint" id="hint">📱 ↔️ ✈️</div>
    ${o.extraHud || ""}`;
  const $ = id => document.getElementById(id);
  const streaks = $("streaks");
  attachDrag(document.body);
  // buttons answer on touch-down, so they work while another finger is steering (a 'click' is dropped during a second touch)
  const press = (id, fn) => $(id).addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); fn(); $(id).animate([{ transform: "scale(.86)" }, { transform: "scale(1)" }], { duration: 220 }); });
  press("boost", () => { boost = BOOST_T; sfx.whoosh(1.4); });
  press("loop", () => { if (loop > 0) return; loop = LOOP_T; sfx.whoosh(0.8); });
  addEventListener("keydown", e => { if (e.key === " ") { boost = BOOST_T; sfx.whoosh(1.4); } if (e.key === "l" || e.key === "L") { if (!loop) { loop = LOOP_T; sfx.whoosh(0.8); } } });
  api.toast = (txt, ms = 1400) => { const el = $("toast"); el.textContent = txt; el.style.opacity = 1; clearTimeout(api.toast.t); api.toast.t = setTimeout(() => (el.style.opacity = 0), ms); };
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
      ar.style.left = innerWidth / 2 + Math.cos(ang) * r - 22 + "px"; ar.style.top = innerHeight / 2 + Math.sin(ang) * r - 22 + "px"; ar.style.transform = `rotate(${ang + Math.PI / 2}rad)`;
    }
  }
  api.confetti = () => { for (let i = 0; i < 90; i++) { const c = document.createElement("div"); c.className = "confetti"; c.style.left = Math.random() * 100 + "vw"; c.style.background = pick(["#ff5a3c", "#ffc83a", "#6fdc5a", "#3d7be4", "#9b5cff", "#ff8fd0"]); c.style.animationDuration = rnd(2, 4) + "s"; c.style.animationDelay = rnd(0, 0.8) + "s"; document.body.appendChild(c); setTimeout(() => c.remove(), 5000); } };
  recenter();
  setTimeout(() => { const h = $("hint"); if (h) h.style.opacity = 0; }, 8000);
  return api;
}
