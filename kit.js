// World kit: the photographed sky, the painted ground, real tree and rock models, wind, and the final color grade.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { Q } from "./quality.js";

export const wind = { value: 0 };
const gltf = new GLTFLoader(), texLoader = new THREE.TextureLoader();

// ---------------------------------------------------------------- sky: an HDR photograph lights the whole world; the sun light points where the sun is in the photo
export async function loadSky(renderer, scene, url) {
  const tex = await new RGBELoader().loadAsync(url);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromEquirectangular(tex).texture;
  const { data, width: w, height: h } = tex.image, half = THREE.DataUtils.fromHalfFloat, f = v => (data instanceof Uint16Array ? half(v) : v);
  // on a tablet the backdrop is an ordinary 8-bit picture at half size (the high-precision photo costs more to draw than the land)
  if (Q.lite) {
    const W = w >> 1, Hh = h >> 1, px = new Uint8Array(W * Hh * 4), enc = v => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const i = (y * 2 * w + x * 2) * 4, o = (y * W + x) * 4; px[o] = enc(f(data[i])); px[o + 1] = enc(f(data[i + 1])); px[o + 2] = enc(f(data[i + 2])); px[o + 3] = 255; }
    const bg = new THREE.DataTexture(px, W, Hh); bg.colorSpace = THREE.SRGBColorSpace; bg.flipY = tex.flipY; bg.mapping = THREE.EquirectangularReflectionMapping;
    bg.magFilter = THREE.LinearFilter; bg.minFilter = THREE.LinearMipmapLinearFilter; bg.generateMipmaps = true; bg.needsUpdate = true;
    scene.background = bg;
  } else scene.background = tex;
  let best = -1, bx = 0, by = 0;
  for (let y = 0; y < h / 2; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, l = f(data[i]) + f(data[i + 1]) + f(data[i + 2]); if (l > best) { best = l; bx = x; by = y; } }
  const sun = dirFromUV((bx + 0.5) / w, 1 - (by + 0.5) / h);
  // horizon colour for the haze: average a band just above the horizon
  const hz = new THREE.Color(0, 0, 0); let n = 0;
  for (let y = Math.floor(h * 0.44); y < h * 0.48; y++) for (let x = 0; x < w; x += 4) { const i = (y * w + x) * 4; hz.r += f(data[i]); hz.g += f(data[i + 1]); hz.b += f(data[i + 2]); n++; }
  hz.multiplyScalar(1 / n);
  return { tex, sun, horizon: hz };
}
function dirFromUV(u, v) { const a = (u - 0.5) * Math.PI * 2, el = (v - 0.5) * Math.PI; return new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).normalize(); }

// ---------------------------------------------------------------- ground: grass, forest floor, sand, rock and snow blended by height and slope
function tex(url, srgb = true) { const t = texLoader.load(url); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
export function groundMaterial() {
  const T = "assets/tex/", u = {
    tGrass: { value: tex(T + "aerial_grass_rock_diff_1k.jpg") }, tForest: { value: tex(T + "forest_ground_04_diff_1k.jpg") },
    tRock: { value: tex(T + "rock_face_diff_1k.jpg") }, tSnow: { value: tex(T + "snow_02_diff_1k.jpg") }, tSand: { value: tex(T + "coast_sand_01_diff_1k.jpg") },
    nGrass: { value: tex(T + "aerial_grass_rock_nor_gl_1k.jpg", false) }, nRock: { value: tex(T + "rock_face_nor_gl_1k.jpg", false) },
  };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0, vertexColors: true, envMapIntensity: 0.6 });
  if (Q.lite) m.defines = { LITE: "" };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = "attribute vec4 splat; varying vec4 vSplat; varying vec3 vWP; varying vec3 vWN;\n" + sh.vertexShader.replace("#include <fog_vertex>", "#include <fog_vertex>\n vSplat = splat; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);");
    sh.fragmentShader = `uniform sampler2D tGrass, tForest, tRock, tSnow, tSand, nGrass, nRock; varying vec4 vSplat; varying vec3 vWP; varying vec3 vWN;
#ifdef LITE
vec3 tri(sampler2D t, vec3 p, vec3 n, float s) { return texture2D(t, (abs(n.y) > 0.7 ? p.xz : abs(n.x) > abs(n.z) ? p.zy : p.xy) * s).rgb; }
vec3 two(sampler2D t, vec2 q, float s) { return texture2D(t, q * s).rgb; }
#else
vec3 tri(sampler2D t, vec3 p, vec3 n, float s) { vec3 b = pow(abs(n), vec3(5.0)); b /= b.x + b.y + b.z; return texture2D(t, p.zy * s).rgb * b.x + texture2D(t, p.xz * s).rgb * b.y + texture2D(t, p.xy * s).rgb * b.z; }
vec3 two(sampler2D t, vec2 q, float s) { return mix(texture2D(t, q * s).rgb, texture2D(t, q * s * 0.23 + 0.37).rgb, 0.45); }
#endif
` + sh.fragmentShader
      .replace("#include <map_fragment>", `
  vec3 wn = normalize(vWN); vec2 q = vWP.xz;
  vec3 grass = two(tGrass, q, 0.05);
  float gl = dot(grass, vec3(0.333));
  grass = mix(vec3(gl), grass, 1.25) * vec3(0.55, 0.98, 0.4);            // lush, a touch of Hyrule
  vec3 col = grass;
  col = mix(col, two(tForest, q, 0.09) * vec3(0.9, 1.0, 0.8), vSplat.w);
  col = mix(col, two(tSand, q, 0.12) * 1.12, vSplat.x);
  vec3 rk = tri(tRock, vWP, wn, 0.03);
  col = mix(col, mix(vec3(dot(rk, vec3(0.333))), rk, 0.45) * vec3(0.98, 0.97, 0.95), vSplat.y);
  vec3 snow = two(tSnow, q, 0.05) * vec3(0.9, 0.95, 1.02);
  snow *= 0.9 + 0.1 * wn.y;                                                  // a cool tint where the snow turns away from the sky
  col = mix(col, snow, vSplat.z);
  diffuseColor.rgb *= col;`)
      .replace("#include <normal_fragment_maps>", `
  { vec3 nt = texture2D(nGrass, vWP.xz * 0.05).xyz * 2.0 - 1.0; nt.xy *= 0.8 * (1.0 - vSplat.y);
#ifndef LITE
    vec3 nr = texture2D(nRock, vWP.xz * 0.03).xyz * 2.0 - 1.0; nr.xy *= 1.2;
    nt = normalize(mix(nt, nr, vSplat.y));
#endif
    vec3 N = normalize(vWN), T = normalize(vec3(1.0, 0.0, 0.0) - N * N.x), B = cross(N, T);
    normal = normalize(mat3(viewMatrix) * normalize(T * nt.x - B * nt.y + N * nt.z)); }`);
  };
  return m;
}
// a height function becomes a mesh: splat weights from height, slope and grove noise, a gentle macro tint in the vertex colours
// vertices crowd into the middle where the plane flies (inner: half-width of the fine area) and spread out toward the far edges
export function makeGround(scene, size, seg, H, weigh, { inner = 0, center = [0, 0] } = {}) {
  const geo = new THREE.PlaneGeometry(size, size, seg, seg); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, half = size / 2, f = 0.72;
  const warp = (v, c) => { if (!inner) return v; const a = Math.abs(v) / half, sgn = Math.sign(v);
    const lo = Math.min(half, inner + Math.abs(c)) / half;   // fine part reaches past the centre's offset
    return a <= f ? sgn * a / f * lo * half : sgn * (lo + (a - f) / (1 - f) * (1 - lo)) * half; };
  for (let i = 0; i < p.count; i++) { const x = warp(p.getX(i), center[0]), z = warp(p.getZ(i), center[1]); p.setXYZ(i, x, H(x, z), z); }
  geo.computeVertexNormals();
  const n = geo.attributes.normal, sp = new Float32Array(p.count * 4), cl = new Float32Array(p.count * 3), w = [0, 0, 0, 0], c = [1, 1, 1];
  for (let i = 0; i < p.count; i++) { weigh(w, c, p.getX(i), p.getY(i), p.getZ(i), 1 - n.getY(i)); sp.set(w, i * 4); cl.set(c, i * 3); }
  geo.setAttribute("splat", new THREE.BufferAttribute(sp, 4)); geo.setAttribute("color", new THREE.BufferAttribute(cl, 3));
  const m = new THREE.Mesh(geo, groundMaterial()); m.receiveShadow = true; m.renderOrder = 1; scene.add(m); return m;   // drawn after the trees, so hidden ground is skipped
}

// ---------------------------------------------------------------- models: each file holds one or more variants; each variant is a few meshes sharing a base point
const patched = new WeakSet();
function foliage(mat) {
  if (patched.has(mat)) return; patched.add(mat);
  mat.transparent = false; mat.alphaTest = 0.45; mat.side = THREE.DoubleSide; mat.depthWrite = true;
  mat.onBeforeCompile = sh => {
    sh.uniforms.uWind = wind;
    sh.vertexShader = "uniform float uWind;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
  #ifdef USE_INSTANCING
    vec3 ip = instanceMatrix[3].xyz;
  #else
    vec3 ip = vec3(0.0);
  #endif
  float hh = max(0.0, transformed.y);
  float sw = sin(uWind * 1.3 + ip.x * 0.05 + ip.z * 0.07) * 0.6 + sin(uWind * 3.7 + position.x * 3.0 + position.z * 2.0 + ip.x) * 0.25;
  transformed.x += sw * hh * 0.022; transformed.z += sw * hh * 0.016;`);
  };
}
export async function loadVariants(url) {
  const g = (await gltf.loadAsync(url)).scene; g.updateMatrixWorld(true);
  const root = g.getObjectByName("RootNode") || g;
  const groups = root.children.filter(ch => { let m = false; ch.traverse(o => (m = m || o.isMesh)); return m; });
  return groups.map(grp => {
    const box = new THREE.Box3().setFromObject(grp), c = box.getCenter(new THREE.Vector3()), parts = [];
    grp.traverse(o => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone().applyMatrix4(o.matrixWorld); geo.translate(-c.x, -box.min.y, -c.z);
      const mat = o.material; if (/leav|flower|grass|plant|bush/i.test(mat.name) || mat.transparent) foliage(mat);
      mat.envMapIntensity = 0.5;
      parts.push({ geo, mat });
    });
    return { parts, height: box.max.y - box.min.y, name: grp.name };
  });
}
// place many copies of one variant. Trees near the camera are the real models; every other tree is a cheap stand-in
// (the model photographed once onto two crossed cards). Which trees count as near is refilled as the camera moves.
let R = null; export function useRenderer(r) { R = r; }
const sets = [], cards = new Map(), last = new THREE.Vector3(1e9, 0, 0);
export const lod = { near: Q.near || 120 };
export function updateLOD(cam, force) {
  if (!force && cam.position.distanceToSquared(last) < 144) return;
  last.copy(cam.position); const px = last.x, pz = last.z, r2 = lod.near * lod.near;
  for (const S of sets) {
    let nf = 0, ni = 0;
    for (let i = 0; i < S.n; i++) {
      const dx = S.x[i] - px, dz = S.z[i] - pz;
      if (!S.imp || dx * dx + dz * dz < r2) { for (const m of S.full) { m.setMatrixAt(nf, S.mats[i]); m.setColorAt(nf, S.cols[i]); } nf++; }
      else { S.imp.setMatrixAt(ni, S.mats[i]); S.imp.setColorAt(ni, S.cols[i]); ni++; }
    }
    for (const m of S.full) { m.count = nf; m.visible = nf > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    if (S.imp) { S.imp.count = ni; S.imp.instanceMatrix.needsUpdate = true; if (S.imp.instanceColor) S.imp.instanceColor.needsUpdate = true; }
  }
}
// the lake mirror shows only the cheap stand-ins (wrap a Water's onBeforeRender with this)
export function mirrorLite(fn) { return function (...a) { const was = sets.map(S => S.full[0].visible); sets.forEach(S => { if (S.imp) S.full.forEach(m => (m.visible = false)); });
  try { fn.apply(this, a); } finally { sets.forEach((S, i) => S.full.forEach(m => (m.visible = was[i]))); } }; }
export function scatter(scene, variant, list, { shadow = true, tint = 0.12 } = {}) {
  if (!list.length) return;
  const q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  const n = list.length, S = { n, x: new Float32Array(n), z: new Float32Array(n), mats: [], cols: [], full: [], imp: null };
  list.forEach((t, i) => { e.set(t.tilt || 0, t.r, 0); q.setFromEuler(e); s.setScalar(t.s); if (t.sy) s.y *= t.sy;
    S.mats.push(new THREE.Matrix4().compose(p.set(t.x, t.y, t.z), q, s)); S.x[i] = t.x; S.z[i] = t.z;
    const k = 1 - tint / 2 + Math.random() * tint; S.cols.push(new THREE.Color(k * (t.warm || 1), k, k * (2 - (t.warm || 1)))); });
  const make = (geo, mat, cast) => { const im = new THREE.InstancedMesh(geo, mat, n); im.setColorAt(0, S.cols[0]); im.count = 0; im.frustumCulled = false;
    im.castShadow = cast; im.receiveShadow = !!cast; im.matrixAutoUpdate = false; scene.add(im); return im; };
  const card = variant.height > 1.2 && !variant.noCard ? cardFor(scene, variant) : null;
  variant.parts.forEach(({ geo, mat }) => S.full.push(make(geo, mat, shadow && !(Q.lite && card))));   // on a tablet only small props near the ground cast; trees do not
  if (card) S.imp = make(card.geo, card.mat, false);
  sets.push(S); last.set(1e9, 0, 0);
}
function cardFor(scene, v) {
  if (cards.has(v)) return cards.get(v);
  if (!R) return null;
  const S = 256, rt = new THREE.WebGLRenderTarget(S, S, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const sc = new THREE.Scene(); sc.environment = scene.environment; sc.environmentIntensity = 0.75;
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.2); sun.position.set(3, 5, 4); sc.add(sun, new THREE.HemisphereLight(0xbfe0ff, 0x4a6a24, 0.3));
  const g = new THREE.Group(); v.parts.forEach(({ geo, mat }) => g.add(new THREE.Mesh(geo, mat))); sc.add(g);
  const box = new THREE.Box3().setFromObject(g), sz = box.getSize(new THREE.Vector3()), half = Math.max(sz.x, sz.z, sz.y) / 2, h = sz.y;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, -100, 100); cam.position.set(0, h / 2, 10); cam.lookAt(0, h / 2, 0);
  const prev = R.getRenderTarget(), pc = R.getClearColor(new THREE.Color()), pa = R.getClearAlpha();
  R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.clear(); R.render(sc, cam); R.setRenderTarget(prev); R.setClearColor(pc, pa);
  const W = half * 2, geo = new THREE.BufferGeometry(), pos = [], uv = [], idx = [];
  for (const a of [0, Math.PI / 2]) {
    const cx = Math.cos(a) * W / 2, cz = Math.sin(a) * W / 2, b = pos.length / 3;
    pos.push(-cx, h / 2 - half, -cz, cx, h / 2 - half, cz, cx, h / 2 + half, cz, -cx, h / 2 + half, -cz); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  const c = { geo, mat: new THREE.MeshBasicMaterial({ map: rt.texture, color: 0x9aa48c, alphaTest: 0.45, side: THREE.DoubleSide, fog: true }) };
  cards.set(v, c); return c;
}

// ---------------------------------------------------------------- the camera finish: saturation, contrast, a warm sun tone and a soft vignette, in display space
export const gradeShader = {
  uniforms: { tDiffuse: { value: null }, sat: { value: 1.1 }, con: { value: 1.06 }, vig: { value: 0.28 }, warm: { value: new THREE.Vector3(1.02, 1.0, 0.97) } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float sat, con, vig; uniform vec3 warm; varying vec2 vUv;
void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 x = c.rgb * warm;
  float l = dot(x, vec3(0.2126, 0.7152, 0.0722)); x = mix(vec3(l), x, sat);
  x = (x - 0.5) * con + 0.5;
  vec2 d = vUv - 0.5; x *= 1.0 - vig * smoothstep(0.25, 0.85, length(d * vec2(1.25, 1.0)));
  gl_FragColor = vec4(clamp(x, 0.0, 1.0), c.a); }`,
};
