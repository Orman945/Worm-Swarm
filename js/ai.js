// Worm Swarm: bot opponent. Same rules as the player (dirt, costs, pop cap). Tier comes from the level.
(function (G) {
  const WS = (G.WS = G.WS || {});

  WS.createAI = function (W, team, tierIdx, opts) {
    opts = opts || {};
    const C = WS.CONFIG;
    const tier = C.ai.tiers[tierIdx];
    const L = W.L;
    const me = W.nests[team], foe = W.nests[1 - team];
    const staging = W.staging[team];
    const roster = Object.keys(W.defs[team]).filter((k) => (team === 0 ? W.unlocked.indexOf(k) >= 0 : true));
    const baseWeight = (k) => {
      const d = W.defs[team][k];
      if (d.weight) return d.weight;
      return { light: 3, ranged: 2, heavy: 1, support: 0.4 }[d.role] || 1;
    };
    let weights = {};
    for (const k of roster) weights[k] = baseWeight(k);

    const AI = {
      tier, tierIdx, team,
      buyT: 0, waveT: 0, moundT: 3, defendT: 0, retreatT: 0, counterT: 5, idleT: 0,
      waveInterval: opts.waveInterval || L.wave || 40,
      minWave: opts.minWave || L.minWave || 10,
      next: null,
      state: 'build',
      wavesSent: 0,
      disabled: !!opts.disabled,
    };
    W.focus[team] = !!tier.focus;
    AI.bias = W.mounds.map(() => 0.75 + W.rnd() * 0.5);

    function pickNext() {
      let tot = 0;
      for (const k of roster) tot += weights[k];
      let r = W.rnd() * tot;
      for (const k of roster) { r -= weights[k]; if (r <= 0) return k; }
      return roster[0];
    }

    function myUnits() { return W.units.filter((u) => u.team === team && u.alive && !u.hidden); }

    function sendGroup(us, kind, x, y) {
      if (us.length) W.command(us, kind, x, y, null, true);
    }

    AI.update = function (dt) {
      if (AI.disabled || W.result) return;
      const t = W.time;

      // Buying
      AI.buyT -= dt;
      if (AI.buyT <= 0) {
        AI.buyT = C.ai.buyEverySec;
        if (!AI.next) AI.next = pickNext();
        const us = W.summon(team, AI.next);
        if (us) {
          AI.next = null;
          for (const u of us) u.task = 'home';
          if (!tier.waves && t > C.ai.graceSec) sendGroup(us, 'amove', foe.x, foe.y), us.forEach((u) => (u.task = 'wave'));
          else sendGroup(us, 'amove', staging.x + (W.rnd() - 0.5) * 120, staging.y + (W.rnd() - 0.5) * 120);
        } else if (W.canSummon(team, AI.next) === 'locked' || W.canSummon(team, AI.next) === 'missing') AI.next = null;
      }

      const all = myUnits();

      if (!tier.waves) {
        // Spammer: everything idle marches on the enemy nest.
        AI.idleT -= dt;
        if (AI.idleT <= 0 && t > C.ai.graceSec) {
          AI.idleT = 3;
          const idle = all.filter((u) => u.order.kind === 'idle' && u.task !== 'ambush');
          idle.forEach((u) => (u.task = 'wave'));
          sendGroup(idle, 'amove', foe.x, foe.y);
          AI.state = 'attack';
        }
        return;
      }

      // Retreat wounded units
      if (tier.retreatHpPct > 0) {
        AI.retreatT -= dt;
        if (AI.retreatT <= 0) {
          AI.retreatT = 1;
          const hurt = all.filter((u) => u.task === 'wave' && u.hp < u.maxHp * tier.retreatHpPct && !u.def.air);
          hurt.forEach((u) => (u.task = 'retreat'));
          sendGroup(hurt, 'move', me.x + (staging.x - me.x) * 0.5, me.y + (staging.y - me.y) * 0.5);
          for (const u of all) if (u.task === 'retreat' && u.hp > u.maxHp * 0.85) u.task = 'home';
        }
      }

      // Defend the nest
      if (tier.defend) {
        AI.defendT -= dt;
        if (AI.defendT <= 0) {
          AI.defendT = 1;
          let n = 0, sx = 0, sy = 0;
          const R = C.ai.defendRadius;
          for (const u of W.units) if (u.team !== team && u.alive && !u.burrowed && Math.hypot(u.x - me.x, u.y - me.y) < R) { n++; sx += u.x; sy += u.y; }
          if (n >= 5) {
            const def = all.filter((u) => (u.task === 'home' || u.task === 'retreat' || u.task === 'defend') && Math.hypot(u.x - me.x, u.y - me.y) < R * 1.6);
            def.forEach((u) => (u.task = 'defend'));
            sendGroup(def, 'amove', sx / n, sy / n);
            AI.state = 'defend';
          } else {
            for (const u of all) if (u.task === 'defend' && u.order.kind === 'idle') u.task = 'home';
          }
        }
      }

      // Mounds: grab every mound over time, not just the closest one.
      if (tier.mounds > 0) {
        AI.moundT -= dt;
        if (AI.moundT <= 0) {
          AI.moundT = 5;
          const guardsOf = (m) => all.filter((u) => u.task === 'mound' && u.moundId === m.id);
          let active = W.mounds.filter((m) => guardsOf(m).length > 0).length;
          // Not-mine first (enemy-held, then neutral), then closest (with a per-game random bias so routes vary).
          const order = W.mounds.slice().sort((a, b) => {
            const pa = a.owner === team ? 2 : a.owner === -1 ? 1 : 0, pb = b.owner === team ? 2 : b.owner === -1 ? 1 : 0;
            if (pa !== pb) return pa - pb;
            return Math.hypot(a.x - me.x, a.y - me.y) * AI.bias[a.id] - Math.hypot(b.x - me.x, b.y - me.y) * AI.bias[b.id];
          });
          for (const m of order) {
            const guards = guardsOf(m);
            if (m.owner === team && guards.length >= 2) continue;
            if (!guards.length && active >= tier.mounds) continue;
            const need = C.ai.moundSquad - guards.length;
            if (need <= 0) continue;
            const home = all.filter((u) => u.task === 'home' && !u.def.air).slice(0, need);
            if (home.length < Math.min(3, need)) continue;
            if (!guards.length) active++;
            home.forEach((u) => { u.task = 'mound'; u.moundId = m.id; });
            sendGroup(home, 'amove', m.x, m.y);
          }
          // Guards that wandered off go back
          for (const u of all) if (u.task === 'mound' && u.order.kind === 'idle') {
            const m = W.mounds[u.moundId];
            if (Math.hypot(u.x - m.x, u.y - m.y) > m.r * 2.5) sendGroup([u], 'amove', m.x, m.y);
          }
        }
      }

      // Counter-buying
      if (tier.counter) {
        AI.counterT -= dt;
        if (AI.counterT <= 0) {
          AI.counterT = tier.counterEverySec || 15;
          const mix = { light: 0, ranged: 0, heavy: 0, support: 0 };
          let tot = 0;
          for (const u of W.units) if (u.team !== team && u.alive) { mix[u.def.role] = (mix[u.def.role] || 0) + u.def.baseCost / u.def.squad; tot += u.def.baseCost / u.def.squad; }
          weights = {};
          for (const k of roster) {
            const d = W.defs[team][k];
            let w = baseWeight(k);
            if (tot > 0) {
              const ranged = mix.ranged / tot, light = mix.light / tot, heavy = (mix.heavy + mix.support) / tot;
              if (d.air) w *= 1 + (1 - ranged) * 2.5; // few ranged on their side: flyers are safe
              if (d.role === 'ranged') w *= 1 + light * 1.5 + heavy * 1.5;
              if (d.role === 'light' && !d.air) w *= 1 + ranged * 2;
              if (d.role === 'heavy') w *= 1 + light * 1.2;
            }
            weights[k] = w;
          }
          AI.next = null;
        }
      }

      // Waves
      if (t > C.ai.graceSec) {
        AI.waveT += dt;
        const home = all.filter((u) => u.task === 'home' || (u.task === 'wave' && u.order.kind === 'idle'));
        const ready = AI.waveT >= AI.waveInterval && home.length >= AI.minWave;
        const overflow = home.length >= AI.minWave * 3 || W.pop[team] >= W.popCap[team] * 0.9;
        if (ready || overflow) {
          AI.waveT = 0;
          AI.wavesSent++;
          // Vary the attack route: some waves hit a player-held mound or sweep through a mound first,
          // so every part of the map sees action.
          let tx = foe.x, ty = foe.y;
          const held = W.mounds.filter((m) => m.owner === 1 - team);
          const r = W.rnd();
          if (held.length && r < 0.4) { const m = held[(W.rnd() * held.length) | 0]; tx = m.x; ty = m.y; }
          else if (W.mounds.length > 1 && r < 0.7) { const m = W.mounds[AI.wavesSent % W.mounds.length]; tx = m.x; ty = m.y; }
          home.forEach((u) => (u.task = 'wave'));
          sendGroup(home, 'amove', tx, ty);
          AI.state = 'wave';
        } else if (AI.state === 'wave' && !all.some((u) => u.task === 'wave' && u.order.kind !== 'idle')) AI.state = 'build';
      }
    };

    return AI;
  };
})(typeof window !== 'undefined' ? window : globalThis);
