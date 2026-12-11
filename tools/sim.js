// Headless balance check: a scripted "player bot" plays each level. Usage: node tools/sim.js [runs] [playerTier] [stars]
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = { console, Math, Date, Object, Array, Map, Set, Float32Array, Int32Array, Uint8Array, Infinity, JSON };
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['config.js', 'levels.js', 'world.js', 'ai.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', f), 'utf8'), ctx, { filename: f });
const WS = ctx.WS, C = WS.CONFIG;
const runs = +process.argv[2] || 3, ptier = process.argv[3] !== undefined ? +process.argv[3] : 2, stars = +process.argv[4] || 45;
const unlocked = C.unitOrder.filter((k) => !C.unlocks[k] || stars >= C.unlocks[k]);
const only = process.env.LEVEL ? [+process.env.LEVEL - 1] : C.levels.map((_, i) => i);
for (const i of only) {
  let wins = 0, times = [], ms = 0, peak = 0;
  for (let r = 0; r < runs; r++) {
    const lv = i + 1, pts = Math.min(25, process.env.UP ? Math.round(lv * 2.2) : 0); const ups = { hp: 0, dmg: 0, income: 0, cost: 0, nest: 0 }; const ord = ['dmg', 'hp', 'income', 'cost', 'nest']; for (let p = 0; p < pts; p++) ups[ord[p % 5]]++; const W = WS.createWorld(i, { unlocked, upgrades: ups });
    W.rnd = WS.rng(r * 977 + 13);
    const enemy = WS.createAI(W, 1, W.L.ai);
    const player = WS.createAI(W, 0, ptier, { waveInterval: 40, minWave: 20 });
    const dt = 1 / C.simHz, t0 = Date.now();
    while (!W.result && W.time < 900) { enemy.update(dt); player.update(dt); W.tick(dt); peak = Math.max(peak, W.units.length); }
    ms += (Date.now() - t0) / (W.time * C.simHz);
    if (W.result === 'win') { wins++; times.push(Math.round(W.time)); }
    if (process.env.V) console.log('  run', r, W.result, Math.round(W.time), 'pop', W.pop, 'nests', W.nests.map((n) => Math.round(n.hp)), 'mounds', W.mounds.map((m) => m.owner), 'fields', W.grid.stats.built);
  }
  console.log(`L${i + 1} ${C.levels[i].faction.padEnd(7)} ai${C.levels[i].ai} win ${wins}/${runs} times ${times.join(',')} par ${C.levels[i].par} | ${ms.toFixed(2)} ms/tick peak ${peak}`);
}
