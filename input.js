// Steering: tilt the tablet (calibrated to however it is held when flying starts), or drag a finger, or arrow keys.
// steer.x: -1 left .. 1 right; steer.y: -1 dive .. 1 climb.
export const steer = { x: 0, y: 0, source: "none" };
let base = null, tilt = { x: 0, y: 0, live: false }, drag = null, keys = {};
const clamp = v => Math.max(-1, Math.min(1, v));

addEventListener("deviceorientation", e => {
  if (e.beta == null) return;
  const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  // in landscape the steering-wheel tilt is beta, the nose up and down is gamma
  let roll, pitch;
  if (ang === 90) { roll = e.beta; pitch = -e.gamma; }
  else if (ang === 270 || ang === -90) { roll = -e.beta; pitch = e.gamma; }
  else { roll = e.gamma; pitch = e.beta; }
  if (!base) base = { roll, pitch };
  const wrap = d => ((d + 90) % 180 + 180) % 180 - 90;          // held near upright, gamma flips from +90 to -90: fold it back
  const dz = v => Math.abs(v) < 0.08 ? 0 : (v - Math.sign(v) * 0.08) / 0.92;   // a small dead zone so a steady hand flies straight
  const tx = dz(clamp(wrap(roll - base.roll) / 22)), ty = dz(clamp(wrap(pitch - base.pitch) / 18));
  tilt.x += (tx - tilt.x) * 0.35; tilt.y += (ty - tilt.y) * 0.35; tilt.live = true;   // smooth out the shake
});
export function recenter() { base = null; tilt.x = tilt.y = 0; }
addEventListener("orientationchange", () => recenter());
if (screen.orientation) screen.orientation.addEventListener("change", () => recenter());
addEventListener("blur", () => { keys = {}; drag = null; });

export function attachDrag(el) {
  el.addEventListener("pointerdown", e => { if (e.target.closest?.("button,.btn,.sheet")) return; drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 }; });
  addEventListener("pointermove", e => { if (!drag || e.pointerId !== drag.id) return; drag.x = clamp((e.clientX - drag.x0) / 110); drag.y = clamp(-(e.clientY - drag.y0) / 110); });
  const end = e => { if (drag && e.pointerId === drag.id) drag = null; };
  addEventListener("pointerup", end); addEventListener("pointercancel", end);
}
addEventListener("keydown", e => (keys[e.key] = true));
addEventListener("keyup", e => (keys[e.key] = false));

export function readSteer() {
  const kx = (keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0), ky = (keys.ArrowUp || keys.w ? 1 : 0) - (keys.ArrowDown || keys.s ? 1 : 0);
  if (drag) { steer.x = drag.x; steer.y = drag.y; steer.source = "touch"; }
  else if (kx || ky) { steer.x = kx; steer.y = ky; steer.source = "keys"; }
  else if (tilt.live) { steer.x = tilt.x; steer.y = tilt.y; steer.source = "tilt"; }
  else { steer.x = 0; steer.y = 0; steer.source = "none"; }
  return steer;
}
