// Worm Swarm: simulation (no DOM). Units, nests, mounds, combat, economy, pathing.
(function (G) {
  const WS = (G.WS = G.WS || {});

  // ---------- Spatial hash ----------
  class Hash {
    constructor(w, h, cell) {
      this.cell = cell;
      this.cols = Math.ceil(w / cell) + 1;
      this.rows = Math.ceil(h / cell) + 1;
      this.n = this.cols * this.rows;
      this.start = new Int32Array(this.n + 1);
      this.fillp = new Int32Array(this.n);
      this.items = [];
    }
    build(units) {
      const s = this.start, cs = this.cell, cols = this.cols, rows = this.rows;
      s.fill(0);
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        let cx = (u.x / cs) | 0, cy = (u.y / cs) | 0;
        if (cx < 0) cx = 0; else if (cx >= cols) cx = cols - 1;
        if (cy < 0) cy = 0; else if (cy >= rows) cy = rows - 1;
        const c = cy * cols + cx;
        u._c = c;
        s[c + 1]++;
      }
      for (let i = 0; i < this.n; i++) s[i + 1] += s[i];
      this.fillp.set(s.subarray(0, this.n));
      const items = this.items;
      items.length = units.length;
      for (let i = 0; i < units.length; i++) { const u = units[i]; items[this.fillp[u._c]++] = u; }
    }
    near(x, y, r, out) {
      const cs = this.cell, cols = this.cols, rows = this.rows;
      let x0 = Math.floor((x - r) / cs), x1 = Math.floor((x + r) / cs), y0 = Math.floor((y - r) / cs), y1 = Math.floor((y + r) / cs);
      if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 >= cols) x1 = cols - 1; if (y1 >= rows) y1 = rows - 1;
      let n = 0;
      const s = this.start, it = this.items;
      for (let cy = y0; cy <= y1; cy++) {
        const row = cy * cols;
        for (let cx = x0; cx <= x1; cx++) {
          const c = row + cx;
          for (let k = s[c], e = s[c + 1]; k < e; k++) out[n++] = it[k];
        }
      }
      return n;
    }
  }

  // ---------- Obstacle grid + flow fields ----------
  const HEAP_D = [], HEAP_C = [];
  class Grid {
    constructor(w, h, cell, rocks) {
      this.cell = cell;
      this.cols = Math.ceil(w / cell);
      this.rows = Math.ceil(h / cell);
      this.n = this.cols * this.rows;
      this.block = new Uint8Array(this.n);
      for (let cy = 0; cy < this.rows; cy++)
        for (let cx = 0; cx < this.cols; cx++) {
          const x = (cx + 0.5) * cell, y = (cy + 0.5) * cell;
          for (const r of rocks) if (Math.hypot(x - r.x, y - r.y) < r.r + 10) { this.block[cy * this.cols + cx] = 1; break; }
        }
      this.cache = new Map();
      this.stats = { built: 0 };
    }
    idx(x, y) {
      let cx = Math.floor(x / this.cell), cy = Math.floor(y / this.cell);
      if (cx < 0) cx = 0; else if (cx >= this.cols) cx = this.cols - 1;
      if (cy < 0) cy = 0; else if (cy >= this.rows) cy = this.rows - 1;
      return cy * this.cols + cx;
    }
    nearestOpen(c) {
      if (!this.block[c]) return c;
      const seen = new Uint8Array(this.n), q = [c];
      seen[c] = 1;
      for (let qi = 0; qi < q.length; qi++) {
        const k = q[qi];
        if (!this.block[k]) return k;
        const cx = k % this.cols, cy = (k / this.cols) | 0;
        const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dy] of nb) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= this.cols || ny >= this.rows) continue;
          const nk = ny * this.cols + nx;
          if (!seen[nk]) { seen[nk] = 1; q.push(nk); }
        }
      }
      return c;
    }
    field(x, y, optional) {
      const c = this.nearestOpen(this.idx(x, y));
      let f = this.cache.get(c);
      if (f) { this.cache.delete(c); this.cache.set(c, f); return f; }
      if (optional) { if (this.budget <= 0) return null; this.budget--; }
      f = this.build(c);
      this.cache.set(c, f);
      if (this.cache.size > 64) this.cache.delete(this.cache.keys().next().value);
      return f;
    }
    build(target) {
      this.stats.built++;
      const n = this.n, cols = this.cols, rows = this.rows, block = this.block;
      const dist = new Float32Array(n).fill(Infinity);
      dist[target] = 0;
      let hn = 0;
      const push = (d, c) => {
        let i = hn++;
        HEAP_D[i] = d; HEAP_C[i] = c;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (HEAP_D[p] <= HEAP_D[i]) break;
          const td = HEAP_D[p], tc = HEAP_C[p];
          HEAP_D[p] = HEAP_D[i]; HEAP_C[p] = HEAP_C[i]; HEAP_D[i] = td; HEAP_C[i] = tc;
          i = p;
        }
      };
      const pop = () => {
        const c = HEAP_C[0];
        hn--;
        if (hn > 0) {
          HEAP_D[0] = HEAP_D[hn]; HEAP_C[0] = HEAP_C[hn];
          let i = 0;
          for (;;) {
            const l = 2 * i + 1, r = l + 1;
            let m = i;
            if (l < hn && HEAP_D[l] < HEAP_D[m]) m = l;
            if (r < hn && HEAP_D[r] < HEAP_D[m]) m = r;
            if (m === i) break;
            const td = HEAP_D[m], tc = HEAP_C[m];
            HEAP_D[m] = HEAP_D[i]; HEAP_C[m] = HEAP_C[i]; HEAP_D[i] = td; HEAP_C[i] = tc;
            i = m;
          }
        }
        return c;
      };
      push(0, target);
      while (hn > 0) {
        const d0 = HEAP_D[0];
        const c = pop();
        if (d0 > dist[c]) continue;
        const cx = c % cols, cy = (c / cols) | 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = cx + dx, ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
            const nk = ny * cols + nx;
            if (block[nk]) continue;
            if (dx && dy && (block[cy * cols + nx] || block[ny * cols + cx])) continue;
            const nd = dist[c] + (dx && dy ? 1.414 : 1);
            if (nd < dist[nk]) { dist[nk] = nd; push(nd, nk); }
          }
      }
      return { dist, target };
    }
    // Line of sight across the obstacle grid (ground units).
    los(x0, y0, x1, y1) {
      const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy), step = this.cell * 0.5, n = Math.ceil(d / step);
      const c0 = this.idx(x0, y0);
      for (let k = 1; k < n; k++) { const t = k / n; const c = this.idx(x0 + dx * t, y0 + dy * t); if (c !== c0 && this.block[c]) return false; }
      return true;
    }
    // Follows the flow field a few cells ahead and returns the farthest cell centre the unit can see,
    // so units walk in straight segments instead of zig-zagging cell by cell.
    lookahead(f, x, y, out) {
      const cols = this.cols, rows = this.rows, block = this.block, dist = f.dist, cell = this.cell;
      let c = this.idx(x, y), found = false;
      for (let step = 0; step < 14; step++) {
        if (c === f.target) break;
        const cx = c % cols, cy = (c / cols) | 0;
        let best = block[c] ? Infinity : dist[c], bn = -1;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = cx + dx, ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
            const nk = ny * cols + nx;
            if (block[nk]) continue;
            if (dx && dy && (block[cy * cols + nx] || block[ny * cols + cx])) continue;
            if (dist[nk] < best) { best = dist[nk]; bn = nk; }
          }
        if (bn < 0) break;
        c = bn;
        const px = ((c % cols) + 0.5) * cell, py = (((c / cols) | 0) + 0.5) * cell;
        if (step > 0 && !this.los(x, y, px, py)) break;
        out.x = px; out.y = py; found = true;
      }
      return found;
    }
    // Writes a unit direction into out; returns false if already at the target cell.
    dir(f, x, y, out) {
      const cols = this.cols, rows = this.rows, block = this.block, dist = f.dist, cell = this.cell;
      const c = this.idx(x, y);
      if (c === f.target) return false;
      const cx = c % cols, cy = (c / cols) | 0;
      let best = block[c] ? Infinity : dist[c], bn = -1;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const nk = ny * cols + nx;
          if (block[nk]) continue;
          if (dx && dy && (block[cy * cols + nx] || block[ny * cols + cx])) continue;
          const d = dist[nk] + (dx && dy ? 0.414 : 0) * 0.01;
          if (d < best) { best = d; bn = nk; }
        }
      if (bn < 0) return false;
      const tx = ((bn % cols) + 0.5) * cell, ty = (((bn / cols) | 0) + 0.5) * cell;
      let ex = tx - x, ey = ty - y;
      const l = Math.hypot(ex, ey) || 1;
      out.x = ex / l; out.y = ey / l;
      return true;
    }
  }

  // ---------- World ----------
  const BUF = new Array(4096);
  const DIR = { x: 0, y: 0 };

  WS.createWorld = function (levelIndex, opts) {
    opts = opts || {};
    const C = WS.CONFIG;
    const lvl = WS.buildLevel(levelIndex);
    const L = lvl.def;
    const up = opts.upgrades || {};
    const upPer = {};
    for (const u of C.upgrades.list) upPer[u.id] = (up[u.id] || 0) * u.per;
    const boss = L.boss ? WS.bossInfo(lvl.faction) : null;

    // Team unit definitions with multipliers baked in.
    const defs = [{}, {}];
    for (const k of C.unitOrder) {
      const b = C.units[k];
      defs[0][k] = Object.assign({}, b, {
        type: k, team: 0,
        hp: b.hp * (1 + upPer.hp), dmg: b.dmg * (1 + upPer.dmg),
        cost: Math.max(1, Math.round(b.cost * (1 + upPer.cost))),
        baseCost: b.cost,
      });
    }
    const roster = WS.enemyRoster(lvl.faction);
    for (const k in roster) {
      const b = roster[k];
      defs[1][k] = Object.assign({}, b, { type: k, team: 1, hp: b.hp * L.hp, dmg: b.dmg * L.dmg, baseCost: b.cost });
    }
    // Ambush/boss units may use a type outside the roster.
    const ensureDef = (k) => {
      if (defs[1][k]) return defs[1][k];
      for (const f in C.factions) if (C.factions[f].units[k]) {
        const b = C.factions[f].units[k];
        defs[1][k] = Object.assign({}, b, { type: k, team: 1, hp: b.hp * L.hp, dmg: b.dmg * L.dmg, baseCost: b.cost, faction: f, offRoster: true });
        return defs[1][k];
      }
    };

    const unlocked = opts.unlocked || C.unitOrder.slice();
    const nestHp0 = C.nest.hp * (1 + upPer.nest);
    const nests = [
      { team: 0, isNest: true, x: lvl.playerNest.x, y: lvl.playerNest.y, r: C.nest.radius, hp: nestHp0, maxHp: nestHp0, alive: true, cd: 0, def: { air: false, role: 'nest' }, armor: 0, dmgMult: 1 },
      { team: 1, isNest: true, x: lvl.enemyNest.x, y: lvl.enemyNest.y, r: C.nest.radius * (boss ? 1.3 : 1), hp: L.nestHp * (boss ? boss.hpMult : 1), maxHp: L.nestHp * (boss ? boss.hpMult : 1), alive: true, cd: 0, def: { air: false, role: 'nest' }, armor: boss && boss.armor ? boss.armor : 0, dmgMult: boss && boss.dmgMult ? boss.dmgMult : 1, boss, bossT: boss && boss.every ? boss.every : 0 },
    ];

    const W = {
      lvl, L, defs, nests, unlocked, boss,
      w: lvl.w, h: lvl.h,
      time: 0,
      tickN: 0,
      units: [],
      projectiles: [],
      webs: lvl.webs.map((wb) => Object.assign({}, wb)),
      mounds: lvl.mounds.map((m, i) => ({ id: i, x: m.x, y: m.y, r: C.economy.moundRadius, owner: -1, capTeam: -1, capT: 0 })),
      dirt: [C.economy.startDirt, L.startDirt],
      income: [0, 0],
      incomeMult: [1 + upPer.income, L.income],
      cooldowns: [{}, {}],
      pop: [0, 0],
      popCap: [C.popCap, C.enemyPopCap],
      rally: { x: 0, y: 0 },
      result: null,
      events: [],
      fx: { splats: [], floats: [], particles: [] },
      stats: { summoned: {}, lost: {}, kills: 0, dirtEarned: 0, commands: 0, peakUnits: 0, enemyLost: 0 },
      focus: [false, false],
      nextId: 1,
      hash: new Hash(lvl.w, lvl.h, C.world.hashCell),
      grid: new Grid(lvl.w, lvl.h, C.world.gridCell, lvl.rocks),
      rnd: WS.rng(lvl.seed ^ 0x5bd1e995),
    };

    const pn = nests[0], en = nests[1];
    const toward = (a, b, d) => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; return { x: a.x + (dx / l) * d, y: a.y + (dy / l) * d }; };
    W.rally = toward(pn, { x: W.w / 2, y: W.h / 2 }, C.nest.radius + 160);
    W.staging = [W.rally, toward(en, { x: W.w / 2, y: W.h / 2 }, C.nest.radius + 160)];

    // ---------- helpers ----------
    W.emit = function (e) { if (W.events.length < 500) W.events.push(e); };

    function makeUnit(team, def, x, y) {
      const u = {
        id: W.nextId++, team, def, type: def.type,
        x, y, px: x, py: y, vx: 0, vy: 0, face: team === 0 ? -0.6 : 2.5,
        hp: def.hp, maxHp: def.hp, r: def.r, alive: true,
        cd: W.rnd() * 0.5, retT: W.rnd() * C.combat.retargetSec, target: null,
        order: { kind: 'idle' }, stunT: 0, burrowed: false, popCd: 0, hidden: false,
        healT: W.rnd() * C.combat.healTick, spawnT: def.spawnEvery || 0, webT: def.webEvery ? def.webEvery * W.rnd() : 0,
        stuck: 0, task: 'home', selected: false, hitT: 0, phase: W.rnd() * 6.28,
      };
      W.units.push(u);
      W.pop[team]++;
      return u;
    }
    W.makeUnit = makeUnit;

    function spawnAround(team, def, n, cx, cy, spread) {
      const out = [];
      for (let i = 0; i < n; i++) {
        const a = W.rnd() * Math.PI * 2, d = W.rnd() * spread;
        out.push(makeUnit(team, def, cx + Math.cos(a) * d, cy + Math.sin(a) * d));
      }
      return out;
    }

    W.canSummon = function (team, key) {
      const def = defs[team][key];
      if (!def) return 'missing';
      if (team === 0 && unlocked.indexOf(key) < 0) return 'locked';
      if ((W.cooldowns[team][key] || 0) > 0) return 'cooldown';
      if (W.dirt[team] < def.cost) return 'dirt';
      if (W.pop[team] + 1 > W.popCap[team]) return 'pop';
      return null;
    };

    W.summon = function (team, key) {
      if (W.result) return null;
      const why = W.canSummon(team, key);
      if (why) return null;
      const def = defs[team][key];
      W.dirt[team] -= def.cost;
      W.cooldowns[team][key] = def.cooldown || 0;
      const nest = nests[team];
      const exit = toward(nest, { x: W.w / 2, y: W.h / 2 }, nest.r + 30);
      const n = Math.min(def.squad, W.popCap[team] - W.pop[team]);
      const us = spawnAround(team, def, n, exit.x, exit.y, 26);
      if (team === 0) {
        W.command(us, 'amove', W.rally.x, W.rally.y, null, true);
        W.stats.summoned[key] = (W.stats.summoned[key] || 0) + n;
      }
      W.emit({ type: 'summon', team, key, n, x: exit.x, y: exit.y });
      return us;
    };

    // Give an order to a group of units.
    W.command = function (us, kind, x, y, target, silent) {
      us = us.filter((u) => u.alive);
      if (!us.length) return;
      if (!silent) W.stats.commands++;
      if (kind === 'stop') {
        for (const u of us) { u.order = { kind: 'idle' }; u.target = null; }
        return;
      }
      if (kind === 'attack' && target) {
        const o = { kind: 'attack', target };
        for (const u of us) { u.order = o; u.target = target; u.stuck = 0; }
        return;
      }
      x = Math.max(20, Math.min(W.w - 20, x));
      y = Math.max(20, Math.min(W.h - 20, y));
      const o = { kind, x, y, field: W.grid.field(x, y), arrive: 26 + Math.sqrt(us.length) * 11 };
      // Keep the group's shape: each unit walks to its own spot around the clicked point.
      let cx = 0, cy = 0, rsum = 0;
      for (const u of us) { cx += u.x; cy += u.y; rsum += u.r * u.r; }
      cx /= us.length; cy /= us.length;
      let spread = 0;
      for (const u of us) spread = Math.max(spread, Math.hypot(u.x - cx, u.y - cy));
      const want = Math.sqrt(rsum) * 2.1 + 10;
      const k = spread > want ? want / spread : 1;
      for (const u of us) {
        u.order = o; u.stuck = 0; u.losT = 0; u.wpx = undefined;
        if (kind === 'move') u.target = null;
        u.gx = Math.max(u.r, Math.min(W.w - u.r, x + (u.x - cx) * k));
        u.gy = Math.max(u.r, Math.min(W.h - u.r, y + (u.y - cy) * k));
        if (!u.def.air && W.grid.block[W.grid.idx(u.gx, u.gy)]) { u.gx = x; u.gy = y; }
      }
    };

    function dmgTo(u, t) {
      let d = u.def.dmg;
      if (t.isNest) d *= 1 - (t.armor || 0);
      else if (!u.def.ranged && t.def.armor) d *= 1 - t.def.armor;
      return d;
    }

    function damage(t, d, srcTeam) {
      if (!t.alive) return;
      t.hp -= d;
      t.hitT = 0.12;
      if (t.isNest) {
        W.emit({ type: 'nestHit', team: t.team });
        if (t.hp <= 0) {
          t.hp = 0; t.alive = false;
          W.result = t.team === 1 ? 'win' : 'lose';
          W.emit({ type: 'end', result: W.result });
        }
        return;
      }
      if (t.hp <= 0) kill(t, srcTeam);
    }

    function kill(u, srcTeam) {
      if (!u.alive) return;
      u.alive = false;
      const reward = (u.def.baseCost / u.def.squad) * C.economy.killRewardPct;
      const k = srcTeam === undefined ? 1 - u.team : srcTeam;
      W.dirt[k] += reward;
      if (k === 0) {
        W.stats.dirtEarned += reward; W.stats.kills++;
        if (W.fx.floats.length < C.fx.maxFloats) W.fx.floats.push({ x: u.x, y: u.y - 8, t: 0, text: '+' + (reward < 1.5 ? reward.toFixed(1) : Math.round(reward)) });
      }
      if (u.team === 0) W.stats.lost[u.type] = (W.stats.lost[u.type] || 0) + 1;
      else W.stats.enemyLost++;
      const sp = W.fx.splats;
      if (sp.length >= C.fx.maxSplats) sp.shift();
      sp.push({ x: u.x, y: u.y, r: u.r * (1.3 + W.rnd() * 0.6), team: u.team, type: u.type, air: !!u.def.air, t: 0, rot: W.rnd() * 6.28 });
      W.emit({ type: 'death', team: u.team, x: u.x, y: u.y, big: u.r > 12 });
    }
    W.kill = kill;

    function attack(u, t) {
      if (u.def.ranged) {
        W.projectiles.push({ x: u.x, y: u.y, tx: t.x, ty: t.y, t, dmg: dmgTo(u, t), team: u.team, splash: u.def.splash || 0, kind: u.type, air: !!u.def.air });
      } else {
        damage(t, dmgTo(u, t), u.team);
      }
      if (u.def.webEvery && u.webT <= 0 && !t.isNest && !t.def.air) {
        u.webT = u.def.webEvery;
        W.webs.push({ x: t.x, y: t.y, r: C.combat.webRadius, life: C.combat.webLifeSec, born: W.time });
      }
    }

    function acquire(u) {
      const R = Math.max(C.combat.aggroRadius, (u.def.range || 0) + 40);
      const n = W.hash.near(u.x, u.y, R, BUF);
      let best = null, bd = R * R;
      const focus = W.focus[u.team];
      const canAir = !!u.def.ranged;
      for (let i = 0; i < n; i++) {
        const v = BUF[i];
        if (v.team === u.team || !v.alive || v.burrowed || v.hidden) continue;
        if (v.def.air && !canAir) continue;
        const dx = v.x - u.x, dy = v.y - u.y;
        let d2 = dx * dx + dy * dy;
        if (d2 > R * R) continue;
        if (v.def.taunt) d2 *= C.combat.tauntWeight;
        if (focus && (v.def.role === 'ranged' || v.def.role === 'support')) d2 *= C.combat.focusWeight;
        if (d2 < bd) { bd = d2; best = v; }
      }
      if (!best) {
        const en = nests[1 - u.team];
        if (en.alive && Math.hypot(en.x - u.x, en.y - u.y) < R + en.r) best = en;
      }
      return best;
    }

    function inWeb(u) {
      for (const wb of W.webs) { const dx = u.x - wb.x, dy = u.y - wb.y; if (dx * dx + dy * dy < wb.r * wb.r) return true; }
      return false;
    }

    // Ground steering: straight at the goal when it is visible, otherwise toward a look-ahead
    // waypoint on the flow field. Result goes into DIR; returns false to mean "go straight".
    function steer(u, gx, gy, field, dt) {
      u.losT -= dt;
      const moved = u.wpx === undefined || Math.hypot(u.wpx - u.x, u.wpy - u.y) < 24;
      if (u.losT > 0 && !moved && u.wpGoalX === gx && u.wpGoalY === gy) {
        if (u.wpx === null) return false;
      } else {
        u.losT = 0.35 + W.rnd() * 0.3;
        u.wpGoalX = gx; u.wpGoalY = gy;
        if (W.grid.los(u.x, u.y, gx, gy)) { u.wpx = null; return false; }
        const f = field || W.grid.field(gx, gy, true);
        if (!f || !W.grid.lookahead(f, u.x, u.y, DIR)) { u.wpx = null; return false; }
        u.wpx = DIR.x; u.wpy = DIR.y;
      }
      const ex = u.wpx - u.x, ey = u.wpy - u.y, l = Math.hypot(ex, ey) || 1;
      DIR.x = ex / l; DIR.y = ey / l;
      return true;
    }

    // ---------- tick ----------
    W.tick = function (dt) {
      if (W.result) return;
      W.time += dt;
      W.tickN++;
      const units = W.units;
      // Economy
      for (let t = 0; t < 2; t++) {
        let owned = 0;
        for (const m of W.mounds) if (m.owner === t) owned++;
        W.income[t] = (C.economy.baseIncome + owned * C.economy.moundIncome) * W.incomeMult[t];
        W.dirt[t] += W.income[t] * dt;
        const cds = W.cooldowns[t];
        for (const k in cds) if (cds[k] > 0) cds[k] -= dt;
      }

      W.hash.build(units);
      W.grid.budget = 3; // max new flow fields per tick (keeps big fights smooth)
      const cfg = C.combat;

      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        if (!u.alive) continue;
        u.px = u.x; u.py = u.y;
        if (u.hitT > 0) u.hitT -= dt;
        const def = u.def;

        if (u.hidden) {
          if ((W.tickN + u.id) % 8 === 0) {
            const n = W.hash.near(u.x, u.y, 170, BUF);
            for (let k = 0; k < n; k++) if (BUF[k].team !== u.team && BUF[k].alive) { revealAround(u.x, u.y); break; }
          }
          continue;
        }
        if (u.stunT > 0) { u.stunT -= dt; u.vx = u.vy = 0; continue; }
        u.cd -= dt;
        if (u.popCd > 0) u.popCd -= dt;
        if (def.webEvery) u.webT -= dt;

        // Support: heal + birth
        if (def.heal) {
          u.healT -= dt;
          if (u.healT <= 0) {
            u.healT = cfg.healTick;
            const n = W.hash.near(u.x, u.y, def.healRadius, BUF);
            for (let k = 0; k < n; k++) {
              const v = BUF[k];
              if (v.team === u.team && v.alive && v.hp < v.maxHp && Math.hypot(v.x - u.x, v.y - u.y) < def.healRadius) v.hp = Math.min(v.maxHp, v.hp + def.heal * cfg.healTick);
            }
          }
        }
        if (def.spawnEvery) {
          u.spawnT -= dt;
          if (u.spawnT <= 0) {
            u.spawnT = def.spawnEvery;
            if (W.pop[u.team] < W.popCap[u.team]) {
              const nu = makeUnit(u.team, defs[u.team][def.spawnType], u.x + (W.rnd() - 0.5) * 20, u.y + (W.rnd() - 0.5) * 20);
              nu.order = u.order.kind === 'move' ? { kind: 'idle' } : u.order; nu.gx = u.gx; nu.gy = u.gy;
              if (u.team === 0) W.stats.summoned[def.spawnType] = (W.stats.summoned[def.spawnType] || 0) + 1;
            }
          }
        }

        const o = u.order;
        let t = u.target;
        if (t && (!t.alive || t.burrowed || t.hidden)) t = u.target = null;
        if (o.kind === 'attack') {
          if (!o.target.alive || o.target.burrowed) { u.order = { kind: 'idle' }; t = u.target = null; }
          else t = u.target = o.target;
        }
        if (o.kind !== 'move' && o.kind !== 'attack' && def.dmg > 0) {
          u.retT -= dt;
          if (u.retT <= 0) {
            u.retT = cfg.retargetSec * (0.7 + W.rnd() * 0.6);
            const nt = acquire(u);
            // Keep the current target unless the new one is clearly closer (stops units dithering between targets).
            if (nt && t && nt !== t && t.alive && !t.isNest) {
              const dc = (t.x - u.x) ** 2 + (t.y - u.y) ** 2, dn = (nt.x - u.x) ** 2 + (nt.y - u.y) ** 2;
              const reachT = ((def.range || cfg.meleeReach) + u.r + t.r) ** 2;
              if (dc <= reachT * 1.2 || dn > dc * 0.6) { /* keep */ } else t = u.target = nt;
            } else if (nt) t = u.target = nt;
            else if (t && Math.hypot(t.x - u.x, t.y - u.y) > cfg.aggroRadius * 1.5) t = u.target = null;
          }
        }

        let mx = 0, my = 0, moving = false;
        if (t && def.dmg > 0) {
          const dx = t.x - u.x, dy = t.y - u.y, d = Math.hypot(dx, dy) || 1;
          const reach = (def.range || cfg.meleeReach) + u.r + t.r;
          if (d <= reach) {
            u.face = Math.atan2(dy, dx);
            if (u.burrowed) surface(u);
            if (u.cd <= 0) { u.cd = def.cd; attack(u, t); }
          } else {
            moving = true;
            if (def.air || d < cfg.chaseDirectDist) { mx = dx / d; my = dy / d; }
            else if (steer(u, t.x, t.y, null, dt)) { mx = DIR.x; my = DIR.y; }
            else { mx = dx / d; my = dy / d; }
          }
        } else if (o.kind === 'move' || o.kind === 'amove') {
          if (u.gx === undefined) { u.gx = o.x; u.gy = o.y; }
          const dx = u.gx - u.x, dy = u.gy - u.y, d = Math.hypot(dx, dy) || 1;
          // Close to its spot but jostled by neighbours: settle instead of circling around it.
          if (d < u.r * 3 + 14) u.near = (u.near || 0) + dt; else u.near = 0;
          if (d < Math.max(8, u.r * 1.5) || u.near > 0.4) {
            u.order = { kind: 'idle' }; u.near = 0;
          } else {
            moving = true;
            if (def.air || d <= 60) { mx = dx / d; my = dy / d; }
            else if (steer(u, u.gx, u.gy, o.field, dt)) { mx = DIR.x; my = DIR.y; }
            else { mx = dx / d; my = dy / d; }
            // Crowded at the destination: count as arrived.
            if (Math.hypot(o.x - u.x, o.y - u.y) < o.arrive * 2.5) {
              const sp = Math.hypot(u.x - u.lx || 0, u.y - u.ly || 0);
              u.stuck = sp < def.speed * dt * 0.25 ? u.stuck + dt : Math.max(0, u.stuck - dt);
              if (u.stuck > 0.8) { u.order = { kind: 'idle' }; u.stuck = 0; }
            }
          }
        }
        u.lx = u.x; u.ly = u.y;

        if (def.burrow) {
          if (moving && !u.burrowed) u.burrowed = true;
          else if (!moving && u.burrowed && !t) u.burrowed = false;
        }

        if (moving) {
          let sp = def.speed;
          if (!def.air && !u.burrowed && u.team === 0 && W.webs.length && inWeb(u)) sp *= cfg.webSlow;
          u.vx = mx * sp; u.vy = my * sp;
          u.x += u.vx * dt; u.y += u.vy * dt;
          const fa = Math.atan2(my, mx);
          let da = fa - u.face;
          while (da > Math.PI) da -= 2 * Math.PI;
          while (da < -Math.PI) da += 2 * Math.PI;
          u.face += da * Math.min(1, dt * 10);
        } else { u.vx = u.vy = 0; }
      }

      collide();
      updateProjectiles(dt);
      updateNests(dt);
      if (W.tickN % 8 === 0) updateMounds(dt * 8);
      if (W.tickN % 15 === 0) regenHome(dt * 15);
      updateWebs();

      // Remove the dead
      let j = 0;
      for (let i = 0; i < units.length; i++) { const u = units[i]; if (u.alive) units[j++] = u; else W.pop[u.team]--; }
      units.length = j;
      if (W.pop[0] > W.stats.peakUnits) W.stats.peakUnits = W.pop[0];
      updateFx(dt);
    };

    function surface(u) {
      u.burrowed = false;
      if (u.popCd > 0) return;
      u.popCd = C.combat.tunnelPopCooldown;
      const n = W.hash.near(u.x, u.y, C.combat.tunnelPopRadius, BUF);
      for (let k = 0; k < n; k++) { const v = BUF[k]; if (v.team !== u.team && !v.def.air && v.alive) v.stunT = C.combat.stunSec; }
      W.emit({ type: 'pop', x: u.x, y: u.y });
      for (let k = 0; k < 8; k++) particle(u.x, u.y, '#7a5230');
    }

    function revealAround(x, y) {
      let n = 0;
      for (const v of W.units) if (v.hidden && Math.hypot(v.x - x, v.y - y) < 320) { v.hidden = false; v.retT = 0; n++; }
      if (n) W.emit({ type: 'ambush', x, y });
    }

    function collide() {
      const units = W.units, rocks = lvl.rocks, sepK = C.combat.separation;
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        if (!u.alive || u.burrowed || u.hidden) continue;
        const air = !!u.def.air;
        const n = W.hash.near(u.x, u.y, u.r + 18, BUF);
        for (let k = 0; k < n; k++) {
          const v = BUF[k];
          if (v.id <= u.id || !v.alive || v.burrowed || v.hidden || !!v.def.air !== air) continue;
          let dx = v.x - u.x, dy = v.y - u.y;
          const rr = u.r + v.r;
          let d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr) continue;
          let d = Math.sqrt(d2);
          if (d < 0.01) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d = Math.hypot(dx, dy); }
          const ov = (rr - d) * sepK;
          const mu = u.r * u.r, mv = v.r * v.r, tot = mu + mv;
          const nx = dx / d, ny = dy / d;
          u.x -= nx * ov * (mv / tot); u.y -= ny * ov * (mv / tot);
          v.x += nx * ov * (mu / tot); v.y += ny * ov * (mu / tot);
        }
        if (!air) {
          for (let k = 0; k < rocks.length; k++) {
            const o = rocks[k];
            const dx = u.x - o.x, dy = u.y - o.y, rr = o.r + u.r;
            if (Math.abs(dx) > rr || Math.abs(dy) > rr) continue;
            const d = Math.hypot(dx, dy);
            if (d < rr && d > 0.01) { u.x = o.x + (dx / d) * rr; u.y = o.y + (dy / d) * rr; }
          }
          for (const ns of nests) {
            const dx = u.x - ns.x, dy = u.y - ns.y, rr = ns.r * 0.8 + u.r, d = Math.hypot(dx, dy);
            if (d < rr && d > 0.01) { u.x = ns.x + (dx / d) * rr; u.y = ns.y + (dy / d) * rr; }
          }
        }
        if (u.x < u.r) u.x = u.r; else if (u.x > W.w - u.r) u.x = W.w - u.r;
        if (u.y < u.r) u.y = u.r; else if (u.y > W.h - u.r) u.y = W.h - u.r;
      }
    }

    function updateProjectiles(dt) {
      const ps = W.projectiles, sp = C.combat.projectileSpeed * dt;
      let j = 0;
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        if (p.t.alive) { p.tx = p.t.x; p.ty = p.t.y; }
        const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy);
        if (d <= sp + 2) {
          if (p.t.alive) damage(p.t, p.dmg, p.team);
          if (p.splash) {
            const n = W.hash.near(p.tx, p.ty, p.splash, BUF);
            for (let k = 0; k < n; k++) {
              const v = BUF[k];
              if (v !== p.t && v.team !== p.team && v.alive && !v.def.air && !v.burrowed && Math.hypot(v.x - p.tx, v.y - p.ty) < p.splash) damage(v, p.dmg * 0.5, p.team);
            }
            for (let k = 0; k < 5; k++) particle(p.tx, p.ty, '#ff9a3c');
          }
          continue;
        }
        p.x += (dx / d) * sp; p.y += (dy / d) * sp;
        ps[j++] = p;
      }
      ps.length = j;
    }

    function updateNests(dt) {
      for (const ns of nests) {
        if (!ns.alive) continue;
        ns.cd -= dt;
        if (ns.hitT > 0) ns.hitT -= dt;
        if (ns.cd <= 0) {
          const R = C.nest.attackRange + ns.r;
          const n = W.hash.near(ns.x, ns.y, R, BUF);
          let best = null, bd = R * R;
          for (let k = 0; k < n; k++) {
            const v = BUF[k];
            if (v.team === ns.team || !v.alive || v.burrowed || v.hidden) continue;
            const d2 = (v.x - ns.x) ** 2 + (v.y - ns.y) ** 2;
            if (d2 < bd) { bd = d2; best = v; }
          }
          if (best) {
            ns.cd = C.nest.attackCooldown;
            W.projectiles.push({ x: ns.x, y: ns.y - 20, tx: best.x, ty: best.y, t: best, dmg: C.nest.attackDmg * ns.dmgMult, team: ns.team, splash: 0, kind: 'nest' });
          }
        }
        // Boss specials
        const b = ns.boss;
        if (b && b.every && W.time > C.ai.graceSec) {
          ns.bossT -= dt;
          if (ns.bossT <= 0) {
            ns.bossT = b.every;
            if (b.spawn) {
              const def = ensureDef(b.spawn[0]);
              const us = spawnAround(ns.team, def, b.spawn[1], ns.x - ns.r - 20, ns.y + ns.r + 20, 30);
              for (const u of us) u.task = 'boss';
              W.command(us, 'amove', nests[0].x, nests[0].y, null, true);
              W.emit({ type: 'bossSpawn' });
            }
            if (b.web) {
              // Web on the player's largest cluster (sampled).
              let best = null, bc = 0;
              for (let k = 0; k < W.units.length; k += 7) {
                const u = W.units[k];
                if (u.team !== 0 || !u.alive) continue;
                const c = W.hash.near(u.x, u.y, 90, BUF);
                if (c > bc) { bc = c; best = u; }
              }
              if (best) { W.webs.push({ x: best.x, y: best.y, r: 110, life: 10, born: W.time }); W.emit({ type: 'bossWeb', x: best.x, y: best.y }); }
            }
          }
        }
      }
    }

    function updateMounds(dt) {
      for (const m of W.mounds) {
        const n = W.hash.near(m.x, m.y, m.r, BUF);
        let a = 0, b = 0;
        for (let k = 0; k < n; k++) {
          const v = BUF[k];
          if (!v.alive || v.hidden || Math.hypot(v.x - m.x, v.y - m.y) > m.r) continue;
          if (v.team === 0) a++; else b++;
        }
        const only = a && !b ? 0 : b && !a ? 1 : -1;
        if (only >= 0 && m.owner !== only) {
          if (m.capTeam !== only) { m.capTeam = only; m.capT = 0; }
          m.capT += dt;
          if (m.capT >= C.economy.moundCaptureSec) {
            m.owner = only; m.capT = 0; m.capTeam = -1;
            W.emit({ type: 'mound', team: only, id: m.id });
          }
        } else if (only < 0 && !a && !b) {
          m.capT = Math.max(0, m.capT - dt);
        }
      }
    }

    function regenHome(dt) {
      for (const ns of nests) {
        const n = W.hash.near(ns.x, ns.y, C.nest.homeRadius, BUF);
        for (let k = 0; k < n; k++) {
          const v = BUF[k];
          if (v.team === ns.team && v.alive && v.hp < v.maxHp) v.hp = Math.min(v.maxHp, v.hp + C.nest.homeRegen * dt);
        }
      }
    }

    function updateWebs() {
      if (!W.webs.length) return;
      W.webs = W.webs.filter((wb) => wb.life === Infinity || W.time - wb.born < wb.life);
    }

    function particle(x, y, color) {
      const p = W.fx.particles;
      if (p.length >= C.fx.maxParticles) return;
      const a = Math.random() * 6.28, s = 40 + Math.random() * 90;
      p.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: 0.5 + Math.random() * 0.3, color });
    }
    W.particle = particle;

    function updateFx(dt) {
      const f = W.fx;
      for (const s of f.splats) s.t += dt;
      let j = 0;
      for (const p of f.floats) { p.t += dt; p.y -= 22 * dt; if (p.t < 1) f.floats[j++] = p; }
      f.floats.length = j;
      j = 0;
      for (const p of f.particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.9; p.vy *= 0.9; if (p.t < p.life) f.particles[j++] = p; }
      f.particles.length = j;
    }

    // ---------- initial setup ----------
    // Spider ambushes
    for (const a of lvl.ambush) {
      for (const [k, n] of a.units) {
        const def = ensureDef(k);
        const us = spawnAround(1, def, n, a.x, a.y, 70);
        for (const u of us) { u.hidden = true; u.task = 'ambush'; }
      }
    }
    // A small opening guard for each side so the first seconds aren't empty.
    if (!opts.empty) {
      const firstKey = Object.keys(defs[1])[0];
      const g = spawnAround(1, defs[1][firstKey], 4, W.staging[1].x, W.staging[1].y, 30);
      for (const u of g) u.task = 'home';
      const p = spawnAround(0, defs[0].wriggler, 8, W.rally.x, W.rally.y, 30);
      W.stats.summoned.wriggler = 8;
    }

    W.revealAround = revealAround;
    W.acquire = acquire;
    return W;
  };
})(typeof window !== 'undefined' ? window : globalThis);
