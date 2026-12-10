// Paper Sky: the menus (plain HTML, instant) and the router to the 3D screens.
// Each 3D screen is its own page load (#fly-valley, #build, #contest), so the tablet frees one scene before building the next.
import { sfx, muted, setMuted } from "./audio.js";
import { home, disc, thumb, hangarPicker, keepSideways } from "./ui.js";
import { state, commit, active } from "./store.js";

const hud = document.getElementById("hud");
if (new URLSearchParams(location.search).has("shot")) document.head.insertAdjacentHTML("beforeend", "<style>#hud{display:none!important}</style>");
const route = location.hash.slice(1) || "menu";
// moving between screens reloads the page; the loading card goes up first so the change is never a blank flash
export const go = h => {
  const had = document.getElementById("loading");
  if (!had) { document.body.insertAdjacentHTML("beforeend", `<div id="loading" style="opacity:0"><div style="text-align:center"><div class="pl emo">✈️</div><div class="bar"><i></i></div></div></div>`);
    requestAnimationFrame(() => requestAnimationFrame(() => (document.getElementById("loading").style.opacity = 1))); }
  setTimeout(() => { location.hash = h; location.reload(); }, had ? 0 : 180);
};
window.__go = go;
keepSideways();
// save the whole game on this device so it plays offline (not on the local test server, where files change constantly)
if ("serviceWorker" in navigator && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
  const hadOne = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").catch(() => {});
  // a newer game was saved in the background: switch to it at once on the menus, never in the middle of a flight
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadOne && (route === "menu" || route === "pick")) location.reload(); });
}

export const PLACES = [
  { id: "valley", name: "Valley", pic: "assets/ui/place-valley.jpg", emoji: "🏔️" },
  { id: "island", name: "Island", pic: "assets/ui/place-island.jpg", emoji: "🏝️" },
  { id: "forest", name: "Forest", pic: "assets/ui/place-forest.jpg", emoji: "🌲" },
  { id: "sunset", name: "Sunset", pic: "assets/ui/place-sunset.jpg", emoji: "🌅" },
];
const MEDAL = d => (d >= 75 ? "🌈" : d >= 50 ? "🥇" : d >= 35 ? "🥈" : d >= 20 ? "🥉" : "⭐");

function screen(html, bg) {
  document.getElementById("loading")?.remove();
  hud.style.pointerEvents = "auto";
  hud.innerHTML = `<div id="screen" style="background-image:url('${bg}')">${html}</div>`;
}
const tap = (sel, fn) => document.querySelectorAll(sel).forEach(el => el.addEventListener("click", () => { sfx.rustle(); fn(el); }));
const flyingPlane = `<svg viewBox="0 0 190 120"><path class="path" d="M10 100 C60 90 90 60 120 40" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M118 42 L185 8 L150 70 L138 52 Z" fill="#fff"/><path d="M118 42 L138 52 L150 70 Z" fill="#c9d7ea"/></svg>`;

if (route === "menu") {
  const print = (to, pic, label, emoji, color, badge = "") => `<button class="print btn" data-to="${to}"><div class="tape-top"></div><div class="ph" style="background-image:url('${pic}')"></div>
    <div class="lb"><span class="dot emo" style="background:${color}">${emoji}</span>${label}</div>${badge ? `<div class="badge">${badge}</div>` : ""}</button>`;
  const me = active();
  screen(`<div class="logo">Paper Sky${flyingPlane}</div>
    <div class="prints" style="top:29rem">
      ${print("pick", "assets/ui/print-fly.jpg", "Fly", "✈️", "var(--sky)", state.rings ? `⭐ ${state.rings}` : "")}
      ${print("build", "assets/ui/print-build.jpg", "Build", "✂️", "var(--coral)")}
      ${print("contest", "assets/ui/print-throw.jpg", "Throw", "🏆", "var(--sun)", state.best ? `${MEDAL(state.best)} ${state.best.toFixed(1)} m` : "")}
    </div>
    <button class="tag myplane btn" id="mine"><img src="${thumb(me)}" alt="">${me.name || ""}</button>
    ${disc("sound", muted() ? "🔇" : "🔊", "right:var(--edge);bottom:3.4rem")}`, "assets/ui/bg-home.jpg");
  document.querySelectorAll(".print").forEach(el => (el.style.pointerEvents = "auto"));
  tap(".print", el => go(el.dataset.to));
  document.getElementById("mine").onclick = () => { sfx.tap(); hangarPicker(() => go("menu")); };
  document.getElementById("sound").onclick = e => { const m = !muted(); setMuted(m); e.currentTarget.querySelector(".emo").textContent = m ? "🔇" : "🔊"; if (!m) sfx.tap(); };
} else if (route === "pick") {
  screen(`${home()}<div class="title">Where to?</div>
    <div class="prints" style="top:25rem;gap:3rem">${PLACES.map(p => `<button class="print card btn${p.id === (state.lastPlace || "valley") ? " sel" : ""}" data-to="fly-${p.id}">
      <div class="ph" style="background-image:url('${p.pic}')"></div><div class="lb">${p.name}</div><div class="stamp emo">${p.emoji}</div></button>`).join("")}</div>`, "assets/ui/bg-pick.jpg");
  document.querySelectorAll(".print").forEach(el => (el.style.pointerEvents = "auto"));
  tap(".print", el => { state.lastPlace = el.dataset.to.split("-")[1]; commit(); go(el.dataset.to); });
} else {
  const mode = route.split("-")[0];
  const mod = mode === "fly" ? "./scenes/fly.js" : mode === "build" ? "./scenes/build.js" : mode === "contest" ? "./scenes/contest.js" : null;
  if (!mod) go("menu");
  else {
    try {
      const scene = await import(mod);
      await scene.run({ hud, route, go, home });
    } catch (err) {
      console.error(err);
      const l = document.getElementById("loading");
      if (l) l.innerHTML = `<div style="text-align:center"><div class="emo" style="font-size:12rem">😕</div><div style="display:flex;gap:4rem;justify-content:center;margin-top:4rem;height:13rem">
        ${disc("eh", "🏠", "position:relative")}${disc("er", "🔄", "position:relative")}</div></div>`;
      document.getElementById("eh")?.addEventListener("click", () => { location.hash = "menu"; location.reload(); });
      document.getElementById("er")?.addEventListener("click", () => location.reload());
      throw err;
    }
    const l = document.getElementById("loading"); if (l) { l.style.opacity = 0; setTimeout(() => l.remove(), 600); }
  }
}
