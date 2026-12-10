// Quality: tablets and phones get the lean path (one direct render, no post effects, no mirror water, light shadows);
// a computer gets the full look. ?q=low|medium|high overrides; a device that cannot hold a smooth frame rate steps down and remembers it.
export const params = new URLSearchParams(location.search);
const LEVELS = ["low", "medium", "high"];
const pickLevel = v => (LEVELS.includes(v) ? v : null);
const touch = matchMedia("(pointer: coarse)").matches || /Android|Mobi|Tablet|iPad/i.test(navigator.userAgent);
export const LEVEL = pickLevel(params.get("q")) || pickLevel(localStorage.getItem("paperSkyQuality")) || (touch ? "medium" : "high");
export { LEVELS };
// px: how many screen pixels to draw at most (the tablet screen is scaled up to fit, which is invisible at arm's length)
export const Q = {
  high:   { lite: false, px: 4.0e6, pr: 1.5, trees: 1,    grass: 1,    shadow: 2048, water: 512, seg: 1,    bloom: true,  msaa: 4, near: 120 },
  medium: { lite: true,  px: 1.25e6, pr: 1.25, trees: 0.5, grass: 0.16, shadow: 1024, water: 0,   seg: 0.6,  bloom: false, msaa: 0, near: 90 },
  low:    { lite: true,  px: 0.8e6, pr: 1,    trees: 0.32, grass: 0.08, shadow: 512,  water: 0,   seg: 0.45, bloom: false, msaa: 0, near: 70 },
}[LEVEL];
window.__quality = LEVEL;
