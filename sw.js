// Paper Sky offline: on the first visit every file of the game is saved on the device; after that it plays with no internet.
// Made by tools/build_sw.py; the version changes on every build so tablets pick up the new game.
const CACHE = "paper-sky-20261210142830";
const FILES = [
"./",
"assets/icons/icon-192.png",
"assets/icons/icon-512.png",
"assets/menu-bg.jpg",
"assets/menu-build.jpg",
"assets/menu-contest.jpg",
"assets/menu-fly.jpg",
"assets/models/birches.glb",
"assets/models/bush2.glb",
"assets/models/bushes.glb",
"assets/models/flowers.glb",
"assets/models/palms.glb",
"assets/models/pines2.glb",
"assets/models/rocklarge.glb",
"assets/models/rocks2.glb",
"assets/models/tree1.glb",
"assets/models/tree2.glb",
"assets/models/tree3.glb",
"assets/models/tree4.glb",
"assets/models/trees.glb",
"assets/scene-forest.jpg",
"assets/scene-island.jpg",
"assets/scene-sunset.jpg",
"assets/scene-valley.jpg",
"assets/tex/aerial_grass_rock_diff_1k.jpg",
"assets/tex/aerial_grass_rock_nor_gl_1k.jpg",
"assets/tex/belfast_sunset_puresky_2k.hdr",
"assets/tex/coast_sand_01_diff_1k.jpg",
"assets/tex/coast_sand_01_nor_gl_1k.jpg",
"assets/tex/forest_ground_04_diff_1k.jpg",
"assets/tex/forest_ground_04_nor_gl_1k.jpg",
"assets/tex/kloofendal_48d_partly_cloudy_puresky_2k.hdr",
"assets/tex/rock_face_diff_1k.jpg",
"assets/tex/rock_face_nor_gl_1k.jpg",
"assets/tex/snow_02_diff_1k.jpg",
"assets/tex/snow_02_nor_gl_1k.jpg",
"assets/ui/bg-home.jpg",
"assets/ui/bg-pick.jpg",
"assets/ui/card.jpg",
"assets/ui/kraft.jpg",
"assets/ui/paper.jpg",
"assets/ui/place-forest.jpg",
"assets/ui/place-island.jpg",
"assets/ui/place-sunset.jpg",
"assets/ui/place-valley.jpg",
"assets/ui/print-build.jpg",
"assets/ui/print-fly.jpg",
"assets/ui/print-throw.jpg",
"assets/ui/tape.png",
"audio.js",
"engine.js",
"flight.js",
"index.html",
"input.js",
"kit.js",
"lib/addons/loaders/DRACOLoader.js",
"lib/addons/loaders/GLTFLoader.js",
"lib/addons/loaders/RGBELoader.js",
"lib/addons/math/SimplexNoise.js",
"lib/addons/objects/Sky.js",
"lib/addons/objects/Water.js",
"lib/addons/postprocessing/BokehPass.js",
"lib/addons/postprocessing/EffectComposer.js",
"lib/addons/postprocessing/GTAOPass.js",
"lib/addons/postprocessing/MaskPass.js",
"lib/addons/postprocessing/OutputPass.js",
"lib/addons/postprocessing/Pass.js",
"lib/addons/postprocessing/RenderPass.js",
"lib/addons/postprocessing/SAOPass.js",
"lib/addons/postprocessing/SMAAPass.js",
"lib/addons/postprocessing/ShaderPass.js",
"lib/addons/postprocessing/UnrealBloomPass.js",
"lib/addons/shaders/BokehShader.js",
"lib/addons/shaders/CopyShader.js",
"lib/addons/shaders/DepthLimitedBlurShader.js",
"lib/addons/shaders/GTAOShader.js",
"lib/addons/shaders/LuminosityHighPassShader.js",
"lib/addons/shaders/OutputShader.js",
"lib/addons/shaders/PoissonDenoiseShader.js",
"lib/addons/shaders/SAOShader.js",
"lib/addons/shaders/SMAAShader.js",
"lib/addons/shaders/UnpackDepthRGBAShader.js",
"lib/addons/utils/BufferGeometryUtils.js",
"lib/three.module.js",
"main.js",
"manifest.json",
"props.js",
"quality.js",
"scenes/build.js",
"scenes/contest.js",
"scenes/fly.js",
"store.js",
"ui.js",
"util.js"
];
self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for (let i = 0; i < FILES.length; i += 6) await c.addAll(FILES.slice(i, i + 6));   // a few at a time, gentle on a tablet
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("paper-sky-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(e.request); }
    catch (err) { if (e.request.mode === "navigate") return (await c.match("./")) || Response.error(); throw err; }
  })());
});
