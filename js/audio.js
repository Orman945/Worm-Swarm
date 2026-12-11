// Worm Swarm: tiny synthesized sound effects (WebAudio, no files). Real sounds come in milestone M9.
(function (G) {
  const WS = (G.WS = G.WS || {});
  let ctx = null, master = null, muted = false;
  const last = {};
  function ensure() {
    if (ctx) return ctx;
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.35; master.connect(ctx.destination); } catch (e) { ctx = null; }
    return ctx;
  }
  function tone(freq, dur, type, vol, slide) {
    if (muted || !ensure()) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    g.gain.setValueAtTime(vol || 0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function limited(name, gap, fn) { const n = performance.now(); if (last[name] && n - last[name] < gap) return; last[name] = n; fn(); }
  WS.sfx = {
    unlock: ensure,
    setMuted(m) { muted = m; },
    get muted() { return muted; },
    setVolume(v) { if (ensure()) master.gain.value = 0.5 * v; },
    summon() { tone(220, 0.12, 'triangle', 0.25, 1.8); },
    select() { limited('sel', 60, () => tone(660, 0.05, 'square', 0.08)); },
    move() { limited('mv', 80, () => tone(440, 0.07, 'triangle', 0.12, 1.3)); },
    attack() { limited('atk', 80, () => tone(300, 0.09, 'sawtooth', 0.1, 0.7)); },
    death(big) { limited('death', 45, () => tone(big ? 110 : 180 + Math.random() * 120, 0.08, 'square', 0.05, 0.5)); },
    nestHit() { limited('nest', 600, () => tone(90, 0.25, 'sawtooth', 0.18, 0.6)); },
    mound(good) { tone(good ? 520 : 200, 0.2, 'triangle', 0.2, good ? 1.5 : 0.7); },
    alert() { limited('alert', 1500, () => { tone(400, 0.12, 'square', 0.12); setTimeout(() => tone(300, 0.15, 'square', 0.12), 140); }); },
    deny() { limited('deny', 150, () => tone(120, 0.1, 'square', 0.1)); },
    win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.25), i * 130)); },
    lose() { [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.22), i * 170)); },
  };
})(typeof window !== 'undefined' ? window : globalThis);
