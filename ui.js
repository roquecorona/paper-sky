// Shared bits of screen: the home button, the "your plane" chip, and the hangar picker used by every mode.
import { state, commit, active } from "./store.js";
import { planeThumb } from "./props.js";
import { sfx } from "./audio.js";

export const home = (to = "menu") => `<button class="home btn" onclick="__go('${to}')">🏠</button>`;
export function thumb(d) { if (!d.thumb || d.tv !== 2) { d.thumb = planeThumb(d); d.tv = 2; commit(); } return d.thumb; }
// the chip in the corner: the plane you will fly; tap it to choose another
export function planeChip() {
  const d = active();
  return `<button class="who btn" id="planeChip"><img src="${thumb(d)}" style="width:72px;height:45px;object-fit:contain">🔄</button>`;
}
export function wireChip(onChange) { const b = document.getElementById("planeChip"); if (b) b.onclick = () => { sfx.tap(); hangarPicker(onChange); }; }
export function hangarPicker(onPick) {
  const el = document.createElement("div");
  el.style.cssText = "position:fixed;inset:0;z-index:40;background:rgba(20,40,80,.55);display:grid;place-items:center;pointer-events:auto";
  el.innerHTML = `<div class="banner" style="position:static;transform:none;max-width:92vw"><div style="font-size:40px">✈️</div>
    <div style="display:flex;flex-wrap:wrap;gap:14px;justify-content:center;margin-top:14px">${state.designs.map(d => `
      <button data-id="${d.id}" class="btn hgc${d.id === state.active ? " on" : ""}" style="width:190px;color:#2b2620">
        <img src="${thumb(d)}" style="width:170px;height:106px;object-fit:contain;display:block"></button>`).join("")}</div>
    <button class="go btn" id="hpClose">✖</button></div>`;
  document.body.appendChild(el);
  el.querySelectorAll("[data-id]").forEach(b => b.onclick = () => { sfx.rustle(); state.active = b.dataset.id; commit(); el.remove(); onPick && onPick(active()); });
  el.querySelector("#hpClose").onclick = () => { sfx.tap(); el.remove(); };
}
