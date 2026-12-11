// Path quality check: send a group across each map and measure how much farther than a straight line they walk.
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = { console, Math, Date, Object, Array, Map, Set, Float32Array, Int32Array, Uint8Array, Infinity, JSON };
ctx.globalThis = ctx; vm.createContext(ctx);
for (const f of ['config.js', 'levels.js', 'world.js', 'ai.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', f), 'utf8'), ctx, { filename: f });
const WS = ctx.WS;
let settle = 0, worst = 0, tot = 0, n = 0, turnsT = 0;
for (const li of [0, 4, 8, 12]) {
  for (let trial = 0; trial < 6; trial++) {
    const W = WS.createWorld(li, { empty: true }); W.units.length = 0; W.pop = [0, 0];
    const rnd = WS.rng(trial * 31 + li);
    const sx = W.w * (0.15 + rnd() * 0.2), sy = W.h * (0.6 + rnd() * 0.3), tx = W.w * (0.65 + rnd() * 0.25), ty = W.h * (0.1 + rnd() * 0.3);
    const us = [];
    for (let k = 0; k < 30; k++) us.push(W.makeUnit(0, W.defs[0].wriggler, sx + (rnd() - 0.5) * 120, sy + (rnd() - 0.5) * 120));
    for (const u of us) { u.dist = 0; u.turns = 0; u.lastA = null; }
    W.command(us, 'move', tx, ty);
    let firstIdle = -1;
    for (let t = 0; t < 30 * 120; t++) {
      if (firstIdle < 0 && us.some((u) => u.order.kind === 'idle')) firstIdle = W.time;
      W.tick(1 / 30);
      for (const u of us) {
        const d = Math.hypot(u.x - u.px, u.y - u.py); u.dist += d;
        if (d > 0.5) { const a = Math.atan2(u.y - u.py, u.x - u.px); if (u.lastA !== null) { let da = Math.abs(a - u.lastA); if (da > Math.PI) da = 2 * Math.PI - da; if (da > 1.2) u.turns++; } u.lastA = a; }
      }
      if (us.every((u) => u.order.kind === 'idle')) break;
    }
    const straight = Math.hypot(tx - sx, ty - sy);
    const ratio = us.reduce((a, u) => a + u.dist, 0) / us.length / straight;
    const turns = us.reduce((a, u) => a + u.turns, 0) / us.length;
    const left = us.filter((u) => Math.hypot(u.x - tx, u.y - ty) > 300).length;
    worst = Math.max(worst, ratio); tot += ratio; n++; turnsT += turns;
    if (process.env.V) console.log('L' + (li + 1), 'ratio', ratio.toFixed(2), 'sharp turns', turns.toFixed(1), 'stranded', left, 'first arrived', firstIdle.toFixed(0), 'all settled', W.time.toFixed(0));
    settle += W.time - firstIdle;
  }
}
console.log('avg path/straight', (tot / n).toFixed(3), 'worst', worst.toFixed(2), 'sharp turns/unit', (turnsT / n).toFixed(1), 'settle s', (settle / n).toFixed(1));
