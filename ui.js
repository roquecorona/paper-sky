// Shared screen pieces in the paper kit: card disc buttons, the home disc, big pop-up words, confetti, the hangar picker,
// and keeping the game sideways on a tablet or phone.
import { state, commit, active } from "./store.js";
import { planeThumb } from "./props.js";
import { sfx } from "./audio.js";

export const home = (to = "menu") => `<button class="disc home btn" onclick="__go('${to}')" aria-label="home"><span class="emo">🏠</span></button>`;
// a round card button; style carries its place and size (--d)
export const disc = (id, emoji, style = "", cls = "") => `<button class="disc btn ${cls}" id="${id}" style="${style}"><span class="emo">${emoji}</span></button>`;
export function thumb(d) { if (!d.thumb || d.tv !== 2) { d.thumb = planeThumb(d); d.tv = 2; commit(); } return d.thumb; }

// big words that pop over the world and fade
export function toaster(el) {
  let t = 0;
  return (txt, ms = 1400) => { if (!el || !el.isConnected) return; el.textContent = txt; el.classList.add("show"); clearTimeout(t); t = setTimeout(() => el.classList.remove("show"), ms); };
}
export function confetti(n = 90) {
  const cols = ["#ff6b4a", "#ffc83a", "#2fb35f", "#3d9bff", "#9b6bff", "#ff8fd0"];
  for (let i = 0; i < n; i++) { const c = document.createElement("div"); c.className = "confetti"; c.style.left = Math.random() * 100 + "vw"; c.style.background = cols[i % cols.length];
    c.style.animationDuration = 2 + Math.random() * 2 + "s"; c.style.animationDelay = Math.random() * 0.8 + "s"; document.body.appendChild(c); setTimeout(() => c.remove(), 5200); }
}

// the planes in the hangar, to pick the one you fly
export function hangarPicker(onPick) {
  const el = document.createElement("div"); el.className = "overlay";
  el.innerHTML = `<div class="sheet"><div class="tape"></div><div class="grid">${state.designs.map(d =>
    `<button data-id="${d.id}" class="plane-card btn${d.id === state.active ? " on" : ""}"><img src="${thumb(d)}" alt=""></button>`).join("")}</div></div>`;
  document.body.appendChild(el);
  el.addEventListener("click", e => { if (e.target === el) { sfx.tap(); el.remove(); } });
  el.querySelectorAll("[data-id]").forEach(b => b.onclick = () => { sfx.rustle(); state.active = b.dataset.id; commit(); el.remove(); onPick && onPick(active()); });
}

// sideways only: an installed game is locked by its manifest; in a browser the screen asks to be turned, and locks when it can
const installed = matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches;
export function keepSideways() {
  const lock = () => { try { screen.orientation?.lock?.("landscape").catch(() => {}); } catch {} };
  if (installed || document.fullscreenElement) lock();
  document.addEventListener("fullscreenchange", () => document.fullscreenElement && lock());
}
