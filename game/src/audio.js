// audio.js — tiny WebAudio synth: every sound is made here, no files.
// Thuds scale with impact speed, booms are filtered noise, wins are a
// three-note chirp. The context wakes on the first user gesture.

let ctx = null;
let lastThud = 0;

export function wakeAudio() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx?.state === 'suspended') ctx.resume();
}

function env(gain, t0, peak, dur) {
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
}

export function playSound(name, opt = {}) {
  if (!ctx) return;
  const t0 = ctx.currentTime;
  if (name === 'thud') {
    if (t0 - lastThud < 0.05) return;
    lastThud = t0;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(90 + Math.random() * 30, t0);
    o.frequency.exponentialRampToValueAtTime(42, t0 + 0.12);
    env(g, t0, Math.min(0.5, 0.1 + (opt.speed || 3) * 0.05), 0.14);
    o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + 0.16);
  } else if (name === 'pop') {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(520, t0);
    o.frequency.exponentialRampToValueAtTime(90, t0 + 0.09);
    env(g, t0, 0.22, 0.1);
    o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + 0.11);
  } else if (name === 'boom') {
    const len = ctx.sampleRate * 0.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t0);
    f.frequency.exponentialRampToValueAtTime(60, t0 + 0.45);
    const g = ctx.createGain(); env(g, t0, 0.7, 0.5);
    src.connect(f).connect(g).connect(ctx.destination); src.start(t0);
  } else if (name === 'click') {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = 660;
    env(g, t0, 0.12, 0.06);
    o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + 0.07);
  } else if (name === 'win') {
    [523, 659, 784].forEach((fr, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = fr;
      const t = t0 + i * 0.11;
      env(g, t, 0.22, 0.22);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.24);
    });
  }
}
