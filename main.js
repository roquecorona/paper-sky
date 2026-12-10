// Paper Sky: the menus (plain HTML, instant) and the router to the 3D screens.
// Each 3D screen is its own page load (#fly-valley, #build, #contest), so the tablet frees one scene before building the next.
import { sfx } from "./audio.js";
import { home, planeChip, wireChip } from "./ui.js";

const hud = document.getElementById("hud");
if (new URLSearchParams(location.search).has("shot")) document.head.insertAdjacentHTML("beforeend", "<style>#hud{display:none!important}</style>");
const route = location.hash.slice(1) || "menu";
export const go = h => { location.hash = h; location.reload(); };
window.__go = go;
// save the whole game on this device so it plays offline (not on the local test server, where files change constantly)
if ("serviceWorker" in navigator && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
  const hadOne = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").catch(() => {});
  // a newer game was saved in the background: switch to it at once on the menus, never in the middle of a flight
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadOne && (route === "menu" || route === "pick")) location.reload(); });
}

export const PLACES = [
  { id: "valley", name: "Mountain Valley", pic: "assets/scene-valley.jpg", emoji: "🏔️" },
  { id: "island", name: "Sunny Island", pic: "assets/scene-island.jpg", emoji: "🏝️" },
  { id: "forest", name: "Pine Forest", pic: "assets/scene-forest.jpg", emoji: "🌲" },
  { id: "sunset", name: "Sunset Lake", pic: "assets/scene-sunset.jpg", emoji: "🌅" },
];

function screen(html, top = "", bg = "assets/menu-bg.jpg") {
  document.getElementById("loading").remove();
  hud.style.pointerEvents = "auto";
  hud.innerHTML = `<div id="screen" style="background-image:url('${bg}')"><div class="wrap">${html}</div></div>${top}`;
}
const tap = (sel, fn) => document.querySelectorAll(sel).forEach(el => el.addEventListener("click", () => { sfx.rustle(); fn(el); }));
const tile = (to, pic, label, emoji, cls = "") => `<button class="tile btn ${cls}" data-to="${to}"><div class="pic" data-e="${emoji}" style="background-image:url('${pic}')"></div><div>${label}</div></button>`;
// a picture that is missing still shows its emoji
const fixPics = () => document.querySelectorAll(".tile .pic").forEach(p => { const url = p.style.backgroundImage.slice(5, -2); const img = new Image(); img.onerror = () => { p.style.backgroundImage = "linear-gradient(#bfe3ff,#7fb6e8)"; p.textContent = p.dataset.e; }; img.src = url; });

if (route === "menu") {
  screen(`<div class="logo">Paper Sky</div><div class="row">
    ${tile("pick", "assets/menu-fly.jpg", "Free Fly", "✈️")}
    ${tile("build", "assets/menu-build.jpg", "Workshop", "✂️")}
    ${tile("contest", "assets/menu-contest.jpg", "Distance Challenge", "🏆")}</div>`, planeChip());
  fixPics(); wireChip(() => go("menu"));
  tap(".tile", el => go(el.dataset.to));
} else if (route === "pick") {
  screen(`<div class="q">Where do you want to fly?</div><div class="row" style="max-width:1100px">
    ${PLACES.map(s => tile("fly-" + s.id, s.pic, s.name, s.emoji, "small")).join("")}</div>`, home() + planeChip());
  fixPics(); wireChip(() => go("pick"));
  tap(".tile", el => go(el.dataset.to));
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
      if (l) l.innerHTML = `<div style="text-align:center">😕<br><button class="btn" style="margin-top:20px;padding:18px 34px;border-radius:999px;font-size:30px;font-weight:900;background:#fff;color:#23395d" onclick="location.hash='menu';location.reload()">🏠</button> <button class="btn" style="margin-top:20px;padding:18px 34px;border-radius:999px;font-size:30px;background:#fff" onclick="location.reload()">🔄</button></div>`;
      throw err;
    }
    const l = document.getElementById("loading"); if (l) { l.style.opacity = 0; setTimeout(() => l.remove(), 600); }
  }
}
