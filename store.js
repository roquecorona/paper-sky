// What the game remembers on this tablet: the hangar of saved planes, which one is in use, and the distance records.
const KEY = "paperSky.v2";
let n = 0;
export const newId = () => "p" + Date.now().toString(36) + (n++);
export const DEFAULT_DESIGN = { fold: "dart", color: "#f3efe4", pattern: "stripes", ink: "#2f6fd6", sticker: "star", clip: false, tips: "up" };
const DEFAULT = {
  designs: [
    { id: "p1", name: "Blue Bolt", ...DEFAULT_DESIGN, sticker: "⚡" },
    { id: "p2", name: "Sky Glider", ...DEFAULT_DESIGN, fold: "glider", color: "#fff6d6", pattern: "dots", ink: "#ff5a3c", sticker: "star" },
  ],
  active: "p1",
  best: 0, bestPath: null, bestPlane: null, throws: 0,
  medals: {},
  rings: 0,
};
export function load() { try { return Object.assign(structuredClone(DEFAULT), JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { return structuredClone(DEFAULT); } }
export const state = load();
export function commit() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { state.designs.forEach(d => delete d.thumb); localStorage.setItem(KEY, JSON.stringify(state)); } }
export const active = () => state.designs.find(d => d.id === state.active) || state.designs[0];
export const PLAYER = { name: "Roque", color: "#2f6fd6" };
