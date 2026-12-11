// Worm Swarm: level data. Maps are built from a fixed seed per level, so every player gets the same map.
(function (G) {
  const WS = (G.WS = G.WS || {});

  WS.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  WS.WORLDS = [
    { name: 'Anthill', faction: 'ants', levels: [0, 1, 2, 3] },
    { name: 'Web Hollow', faction: 'spiders', levels: [4, 5, 6, 7] },
    { name: 'Shell Ridge', faction: 'beetles', levels: [8, 9, 10, 11] },
    { name: 'Hive Peak', faction: 'wasps', levels: [12, 13, 14] },
  ];

  // Level 15 mixes all factions.
  WS.MIXED_ROSTER = [['ants', 'worker'], ['ants', 'acid'], ['spiders', 'weaver'], ['spiders', 'widow'], ['beetles', 'bombardier'], ['beetles', 'rhino'], ['wasps', 'drone'], ['wasps', 'stinger']];

  // Returns the enemy roster for a level: { key: def }
  WS.enemyRoster = function (faction) {
    const F = WS.CONFIG.factions;
    if (faction !== 'mixed') return F[faction].units;
    const out = {};
    for (const [f, k] of WS.MIXED_ROSTER) out[k] = Object.assign({ faction: f }, F[f].units[k]);
    return out;
  };

  WS.factionInfo = function (faction) {
    if (faction === 'mixed') return { name: 'The Bug Alliance', world: 'Hive Peak', tip: 'Every bug kingdom at once: flyers, shells, webs and swarms. Mix your army.' };
    return WS.CONFIG.factions[faction];
  };

  WS.bossInfo = function (faction) {
    if (faction === 'mixed') return { name: 'Swarm Throne', hpMult: 3, every: 18, spawn: ['drone', 3], web: true };
    return WS.CONFIG.bosses[faction];
  };

  WS.buildLevel = function (index) {
    const C = WS.CONFIG;
    const L = C.levels[index];
    const rnd = WS.rng(1009 + index * 7919);
    const [w, h] = C.world.sizes[L.size];
    const inset = C.world.nestInset;
    const playerNest = { x: inset, y: h - inset };
    const enemyNest = { x: w - inset, y: inset };

    const mounds = [];
    const off = [
      { x: w * 0.27, y: h * 0.27 },
      { x: w * 0.73, y: h * 0.73 },
    ];
    if (L.mounds === 1) mounds.push({ x: w / 2, y: h / 2 });
    else if (L.mounds === 2) mounds.push(off[0], off[1]);
    else mounds.push(off[0], { x: w / 2, y: h / 2 }, off[1]);

    // Rocks: obstacles that block ground units.
    const rocks = [];
    const target = Math.round((w * h) / 380000);
    let tries = 0;
    const clear = (x, y, r) => {
      if (Math.hypot(x - playerNest.x, y - playerNest.y) < 380 + r) return false;
      if (Math.hypot(x - enemyNest.x, y - enemyNest.y) < 380 + r) return false;
      for (const m of mounds) if (Math.hypot(x - m.x, y - m.y) < 190 + r) return false;
      for (const o of rocks) if (Math.hypot(x - o.x, y - o.y) < o.r + r + 70) return false;
      return true;
    };
    while (rocks.length < target && tries++ < 4000) {
      const r = 30 + rnd() * 80;
      const x = 80 + rnd() * (w - 160);
      const y = 80 + rnd() * (h - 160);
      if (clear(x, y, r)) rocks.push({ x, y, r, kind: rnd() < 0.7 ? 'rock' : 'stump', seed: rnd() });
    }

    // Decorative puddles / grass (no gameplay effect).
    const decor = [];
    for (let i = 0; i < (w * h) / 220000; i++) decor.push({ x: rnd() * w, y: rnd() * h, r: 20 + rnd() * 60, kind: rnd() < 0.25 ? 'puddle' : 'grass', seed: rnd() });

    // Permanent webs (spider levels).
    const webs = [];
    for (let i = 0; i < (L.webs || 0); i++) {
      for (let k = 0; k < 50; k++) {
        const t = 0.25 + rnd() * 0.5;
        const x = playerNest.x + (enemyNest.x - playerNest.x) * t + (rnd() - 0.5) * w * 0.5;
        const y = playerNest.y + (enemyNest.y - playerNest.y) * t + (rnd() - 0.5) * h * 0.5;
        if (x < 100 || y < 100 || x > w - 100 || y > h - 100) continue;
        if (Math.hypot(x - playerNest.x, y - playerNest.y) < 700) continue;
        webs.push({ x, y, r: 90 + rnd() * 60, life: Infinity });
        break;
      }
    }

    // Spider ambushes: hidden groups that wake up when worms come close.
    const ambush = [];
    for (let i = 0; i < (L.ambush || 0); i++) {
      const t = 0.3 + rnd() * 0.4;
      const x = playerNest.x + (enemyNest.x - playerNest.x) * t + (rnd() - 0.5) * 900;
      const y = playerNest.y + (enemyNest.y - playerNest.y) * t + (rnd() - 0.5) * 700;
      const units = i % 2 === 0 ? [['jumper', 6 + index]] : [['jumper', 3 + index], ['widow', 1]];
      ambush.push({ x, y, units });
    }

    return {
      index,
      id: index + 1,
      def: L,
      faction: L.faction,
      w,
      h,
      playerNest,
      enemyNest,
      mounds,
      rocks,
      decor,
      webs,
      ambush,
      seed: 1009 + index * 7919,
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
