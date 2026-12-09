import * as THREE from "three";
import { loadVariants } from "./kit.js";
export function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
export function noise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
export function fbm(x, y, o = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * noise(x * f, y * f); f *= 2.02; a *= 0.5; } return s; }
export const ridge = (x, z) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < 6; i++) { let n = 1 - Math.abs(noise(x * f, z * f) * 2 - 1); n *= n; s += a * n * (i ? s * 1.4 + 0.3 : 1); f *= 2.03; a *= 0.5; } return s; };
export const ss = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export function waterNormals() {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"), img = g.createImageData(256, 256);
  const h = (x, y) => Math.sin(x * 0.098) * 0.6 + Math.sin(y * 0.11 + x * 0.05) * 0.5 + Math.sin((x + y) * 0.21) * 0.25 + Math.sin((x - y) * 0.27) * 0.2;
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const dx = h(x + 1, y) - h(x - 1, y), dy = h(x, y + 1) - h(x, y - 1), n = new THREE.Vector3(-dx, -dy, 1.4).normalize(), i = (y * 256 + x) * 4;
    img.data[i] = (n.x * 0.5 + 0.5) * 255; img.data[i + 1] = (n.y * 0.5 + 0.5) * 255; img.data[i + 2] = (n.z * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
export const loadAll = names => Promise.all(names.map(n => loadVariants(`assets/models/${n}.glb`)));
export function canvasTex(w, h, draw, srgb = true) { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
export function woodTex(base = [190, 132, 82], planks = 0) {
  return canvasTex(1024, 512, (g, w, h) => {
    for (let y = 0; y < h; y++) { const v = Math.sin(y * 0.13 + Math.sin(y * 0.021) * 5) * 0.5 + 0.5; g.fillStyle = `rgb(${base[0] + v * 26},${base[1] + v * 20},${base[2] + v * 14})`; g.fillRect(0, y, w, 1); }
    for (let i = 0; i < 160; i++) { g.strokeStyle = `rgba(110,62,26,${rnd(0.05, 0.16)})`; g.lineWidth = rnd(0.5, 2); g.beginPath(); const y = rnd(0, h); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + rnd(-14, 14), w * 0.7, y + rnd(-14, 14), w, y + rnd(-6, 6)); g.stroke(); }
    for (let i = 0; i < 6; i++) { const x = rnd(0, w), y = rnd(0, h); const gr = g.createRadialGradient(x, y, 0, x, y, rnd(6, 16)); gr.addColorStop(0, "rgba(90,48,18,.55)"); gr.addColorStop(1, "rgba(90,48,18,0)"); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, 26, 9, 0, 0, 7); g.fill(); }
    if (planks) { g.fillStyle = "rgba(60,30,10,.5)"; for (let y = 0; y < h; y += h / planks) g.fillRect(0, y, w, 3); }
  });
}
export function toScreen(camera, p, dy = 0) { const v = p.clone(); v.y += dy; v.project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, behind: v.z > 1 }; }
export const up = new THREE.Vector3(0, 1, 0);
