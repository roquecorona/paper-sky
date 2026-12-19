// Sound: everything is made live in the browser with the Web Audio API, so it follows the game (wind rises with speed, and so on).
// No voices. say() stays as a silent stub so older calls do nothing.
export const say = () => Promise.resolve();
let ctx = null, master = null, noiseBuf = null;
function ac() {
  if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = muted() ? 0 : 0.9; master.connect(ctx.destination); }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}
const unlock = () => { ac(); if (ctx.state === "running") ["pointerdown", "pointerup", "touchend", "click", "keydown"].forEach(k => removeEventListener(k, unlock, true)); };
["pointerdown", "pointerup", "touchend", "click", "keydown"].forEach(k => addEventListener(k, unlock, true));
// sound can be switched off on the home screen; the choice is remembered on this device
export const muted = () => localStorage.getItem("paperSky.mute") === "1";
export function setMuted(m) { localStorage.setItem("paperSky.mute", m ? "1" : "0"); if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05); }
export const awake = () => ctx && ctx.state === "running";
function noise() {   // pink-ish noise, two seconds, looped
  if (noiseBuf) return noiseBuf;
  const c = ac(), n = c.sampleRate * 2; noiseBuf = c.createBuffer(1, n, c.sampleRate); const d = noiseBuf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
  return noiseBuf;
}
const src = (loop = true) => { const s = ac().createBufferSource(); s.buffer = noise(); s.loop = loop; return s; };
function burst({ dur = 0.3, f0 = 800, f1 = 800, q = 1, type = "bandpass", vol = 0.4, attack = 0.01, at = 0 }) {
  const c = ac(), s = src(false), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + at;
  f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
}
function tone(freq, at, dur, type = "sine", vol = 0.2, to = null) {
  const c = ac(), o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  tap() { burst({ dur: 0.05, f0: 3000, f1: 2000, q: 2, vol: 0.25 }); },                 // a dry paper tap for buttons
  rustle() { for (let i = 0; i < 7; i++) burst({ dur: 0.04 + Math.random() * 0.05, f0: 2500 + Math.random() * 3500, f1: 1800, q: 1.5, vol: 0.18 + Math.random() * 0.2, at: i * 0.035 + Math.random() * 0.02 }); },
  crease() { burst({ dur: 0.35, f0: 1200, f1: 5200, q: 0.8, vol: 0.25, attack: 0.25 }); for (let i = 0; i < 12; i++) burst({ dur: 0.02, f0: 4000, f1: 3500, q: 3, vol: 0.12, at: 0.05 + i * 0.022 }); },
  pop() { sfx.tap(); },
  whoosh(power = 1) { burst({ dur: 0.55, f0: 300, f1: 2200 * power + 600, q: 0.9, vol: 0.5 * power + 0.15, attack: 0.08 }); },
  puff() { burst({ dur: 0.45, f0: 500, f1: 180, q: 0.6, type: "lowpass", vol: 0.5, attack: 0.03 }); },
  land() { burst({ dur: 0.6, f0: 2600, f1: 700, q: 0.7, vol: 0.3, attack: 0.02 }); burst({ dur: 0.12, f0: 220, f1: 120, q: 1, type: "lowpass", vol: 0.5 }); },
  thud() { burst({ dur: 0.2, f0: 300, f1: 90, q: 1, type: "lowpass", vol: 0.6 }); },
  chime() { [1318, 1760, 2637].forEach((f, i) => tone(f, i * 0.06, 0.9 - i * 0.2, "sine", 0.12)); },
  thermal() { burst({ dur: 1.2, f0: 250, f1: 900, q: 0.7, vol: 0.3, attack: 0.4 }); tone(392, 0, 0.8, "sine", 0.05, 784); },
  burner() { burst({ dur: 1.05, f0: 220, f1: 520, q: 0.65, type: "lowpass", vol: 0.48, attack: 0.14 }); burst({ dur: 0.9, f0: 550, f1: 1150, q: 0.9, vol: 0.24, attack: 0.18 }); tone(330, 0.06, 0.65, "sine", 0.045, 587); },
  splash() { burst({ dur: 0.42, f0: 1900, f1: 3400, q: 0.8, vol: 0.22, attack: 0.04 }); burst({ dur: 0.28, f0: 700, f1: 1400, q: 1.1, vol: 0.14, attack: 0.02 }); },
  stretch() { burst({ dur: 0.18, f0: 900, f1: 1500, q: 4, vol: 0.12 }); },
  cheer() {     // a small crowd: many voiced-noise "yay"s, then claps
    for (let i = 0; i < 14; i++) { const at = Math.random() * 0.3, f = 500 + Math.random() * 600; burst({ dur: 1.1 + Math.random() * 0.6, f0: f, f1: f * 1.3, q: 6, vol: 0.06, attack: 0.15, at }); }
    for (let i = 0; i < 26; i++) burst({ dur: 0.05, f0: 1800 + Math.random() * 1500, f1: 1200, q: 1.2, vol: 0.2 + Math.random() * 0.2, at: 0.4 + Math.random() * 1.8 });
  },
  medal() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.09, 0.6, "triangle", 0.1)); },
};

// ---------------------------------------------------------------- continuous beds: wind past the paper, and the place around you
export function windBed() {
  const c = ac(), s = src(), lp = c.createBiquadFilter(), bp = c.createBiquadFilter(), g = c.createGain(), flutter = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
  lp.type = "lowpass"; bp.type = "bandpass"; bp.Q.value = 0.7; g.gain.value = 0;
  lfo.frequency.value = 0.3; lg.gain.value = 0.25; lfo.connect(lg).connect(flutter.gain); flutter.gain.value = 1;
  s.connect(lp).connect(bp).connect(flutter).connect(g).connect(master); s.start(); lfo.start();
  // speed in m/s (or world units a second); 0 silences it
  return { set(speed, gust = 0) { if (!awake()) return; const k = Math.min(1, speed / 60), t = c.currentTime; g.gain.setTargetAtTime(0.05 + k * 0.4 + gust * 0.2, t, 0.25); lp.frequency.setTargetAtTime(400 + k * 3600, t, 0.25); bp.frequency.setTargetAtTime(300 + k * 1400, t, 0.25); lfo.frequency.setTargetAtTime(0.2 + k * 1.5, t, 0.5); },
    stop() { g.gain.setTargetAtTime(0, c.currentTime, 0.2); } };
}
export function skimBed() {
  const c = ac(), s = src(), bp = c.createBiquadFilter(), hp = c.createBiquadFilter(), g = c.createGain();
  bp.type = "bandpass"; bp.frequency.value = 2100; bp.Q.value = 0.65;
  hp.type = "highpass"; hp.frequency.value = 900; g.gain.value = 0;
  s.connect(hp).connect(bp).connect(g).connect(master); s.start();
  return { set(level) { if (!awake()) return; const k = Math.max(0, Math.min(1, level)), t = c.currentTime; g.gain.setTargetAtTime(k * 0.28, t, 0.08); bp.frequency.setTargetAtTime(1400 + k * 1600, t, 0.12); },
    stop() { g.gain.setTargetAtTime(0, c.currentTime, 0.15); } };
}
export function ambience(kind) {
  const c = ac(), out = c.createGain(); out.gain.value = 0; out.connect(master); out.gain.setTargetAtTime(1, c.currentTime, 1.5);
  if (kind === "sea" || kind === "lake") {        // waves: noise swelling and falling through a slow lowpass
    const s = src(), lp = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(), l2 = c.createGain();
    lp.type = "lowpass"; lp.frequency.value = 700; l.frequency.value = kind === "sea" ? 0.11 : 0.18; lg.gain.value = 500; l2.gain.value = kind === "sea" ? 0.12 : 0.05;
    l.connect(lg).connect(lp.frequency); l.connect(l2).connect(g.gain); g.gain.value = kind === "sea" ? 0.16 : 0.06;
    s.connect(lp).connect(g).connect(out); s.start(); l.start();
  }
  setInterval(() => {         // birds: quick falling and rising whistles
    if (awake() && Math.random() < 0.6) { const f = 2400 + Math.random() * 2400, n = 2 + (Math.random() * 4 | 0); for (let i = 0; i < n; i++) tone(f * (1 + Math.random() * 0.15), i * 0.11, 0.09, "sine", 0.025, f * (Math.random() < 0.5 ? 0.7 : 1.35)); }
  }, 1700);
  return out;
}
export function quiet() {}
export function replay() {}
export const sayMany = async () => {};
