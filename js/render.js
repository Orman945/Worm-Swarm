// Worm Swarm: drawing. v0.1 uses procedural shapes only (no image files).
(function (G) {
  const WS = (G.WS = G.WS || {});

  const PAL = {
    wriggler: ['#f08fa8', '#c9607c'],
    spitter: ['#a8d46a', '#e87f9a'],
    tunneler: ['#c98a5e', '#8b5a3a'],
    bulwark: ['#d98aa0', '#7d8090'],
    queen: ['#f6c7d4', '#e0a03a'],
    worker: ['#3a2418', '#1e120c'],
    acid: ['#3a2418', '#8fd14f'],
    soldier: ['#5b1f16', '#2a0d09'],
    jumper: ['#7a5a3a', '#3d2c1c'],
    weaver: ['#7b4fa0', '#d9c9ee'],
    widow: ['#141016', '#d62a2a'],
    mite: ['#3f6b3a', '#203a1d'],
    bombardier: ['#d4572a', '#2b1d14'],
    rhino: ['#2f5a3a', '#16301d'],
    drone: ['#f2c230', '#1b1b1b'],
    stinger: ['#f29a30', '#1b1b1b'],
    guard: ['#e0b020', '#2a2a2a'],
  };
  WS.PAL = PAL;
  const VS = 1.35; // units are drawn bigger than their collision radius so they read well

  // ---------- ground ----------
  WS.buildGround = function (W) {
    const C = WS.CONFIG, s = C.world.groundScale, lvl = W.lvl;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(W.w * s); cv.height = Math.ceil(W.h * s);
    // CPU-backed canvas: browsers don't drop its pixels when GPU memory runs low.
    const g = cv.getContext('2d', { willReadFrequently: true });
    const rnd = WS.rng(lvl.seed + 3);
    const theme = { ants: ['#8a6a43', '#a5824f'], spiders: ['#5f5747', '#77705c'], beetles: ['#6f7a45', '#87914f'], wasps: ['#9a7a3c', '#b8964a'], mixed: ['#7c6646', '#94805a'] }[lvl.faction];
    g.fillStyle = theme[0];
    g.fillRect(0, 0, cv.width, cv.height);
    g.scale(s, s);
    // soft noise blobs
    for (let i = 0; i < (W.w * W.h) / 9000; i++) {
      const x = rnd() * W.w, y = rnd() * W.h, r = 20 + rnd() * 110;
      g.globalAlpha = 0.05 + rnd() * 0.07;
      g.fillStyle = rnd() < 0.5 ? theme[1] : rnd() < 0.5 ? '#4b3a26' : '#6b7d3a';
      g.beginPath(); g.ellipse(x, y, r, r * (0.6 + rnd() * 0.5), rnd() * 3, 0, 6.29); g.fill();
    }
    g.globalAlpha = 1;
    // pebbles
    for (let i = 0; i < (W.w * W.h) / 6000; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(60,45,30,0.5)' : 'rgba(200,180,150,0.35)';
      g.beginPath(); g.arc(rnd() * W.w, rnd() * W.h, 1.5 + rnd() * 3, 0, 6.29); g.fill();
    }
    for (const d of lvl.decor) {
      if (d.kind === 'puddle') {
        g.fillStyle = 'rgba(70,95,110,0.55)';
        g.beginPath(); g.ellipse(d.x, d.y, d.r, d.r * 0.6, d.seed * 3, 0, 6.29); g.fill();
        g.strokeStyle = 'rgba(200,230,240,0.25)'; g.lineWidth = 3; g.stroke();
      } else {
        g.strokeStyle = 'rgba(80,120,40,0.65)'; g.lineWidth = 2;
        for (let k = 0; k < 14; k++) {
          const x = d.x + (rnd() - 0.5) * d.r * 1.6, y = d.y + (rnd() - 0.5) * d.r;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 8, y - 8 - rnd() * 10); g.stroke();
        }
      }
    }
    // rocks & stumps
    for (const o of lvl.rocks) {
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath(); g.ellipse(o.x + 8, o.y + 10, o.r, o.r * 0.9, 0, 0, 6.29); g.fill();
      if (o.kind === 'rock') {
        const grd = g.createRadialGradient(o.x - o.r * 0.3, o.y - o.r * 0.4, o.r * 0.1, o.x, o.y, o.r);
        grd.addColorStop(0, '#b8b0a2'); grd.addColorStop(1, '#6d665c');
        g.fillStyle = grd;
        g.beginPath();
        for (let k = 0; k < 9; k++) {
          const a = (k / 9) * 6.283, rr = o.r * (0.88 + 0.12 * Math.sin(k * 2.7 + o.seed * 10));
          k ? g.lineTo(o.x + Math.cos(a) * rr, o.y + Math.sin(a) * rr) : g.moveTo(o.x + Math.cos(a) * rr, o.y + Math.sin(a) * rr);
        }
        g.closePath(); g.fill();
        g.strokeStyle = 'rgba(40,35,30,0.5)'; g.lineWidth = 2; g.stroke();
      } else {
        g.fillStyle = '#6b4a2b'; g.beginPath(); g.arc(o.x, o.y, o.r, 0, 6.29); g.fill();
        g.fillStyle = '#b08a5a'; g.beginPath(); g.arc(o.x, o.y, o.r * 0.82, 0, 6.29); g.fill();
        g.strokeStyle = 'rgba(100,70,40,0.6)'; g.lineWidth = 2;
        for (let k = 1; k < 4; k++) { g.beginPath(); g.arc(o.x, o.y, o.r * 0.2 * k, 0, 6.29); g.stroke(); }
      }
    }
    return cv;
  };

  // ---------- unit shapes ----------
  function worm(g, u, x, y, t, scale) {
    const [c1, c2] = PAL[u.type];
    const r = u.r * (scale || 1), a = u.face, ca = Math.cos(a), sa = Math.sin(a);
    const moving = u.vx || u.vy;
    const ph = u.phase + t * (moving ? 12 : 3);
    const segs = u.type === 'bulwark' || u.type === 'queen' ? 4 : 3;
    for (let k = segs - 1; k >= 0; k--) {
      const back = k * r * 0.95;
      const lat = Math.sin(ph - k * 1.2) * r * 0.35 * (k ? 1 : 0.4);
      const sx = x - ca * back - sa * lat, sy = y - sa * back + ca * lat;
      const rr = r * (k === 0 ? 1 : 1 - k * 0.12);
      g.fillStyle = k === 0 ? c1 : k % 2 ? c2 : c1;
      if (u.type === 'bulwark' && k > 0) g.fillStyle = k % 2 ? '#7d8090' : '#9a9db0';
      g.beginPath(); g.arc(sx, sy, rr, 0, 6.283); g.fill();
    }
    // head details
    if (u.type === 'queen') {
      g.fillStyle = '#e0a03a';
      for (let k = -1; k <= 1; k++) { g.beginPath(); g.arc(x + ca * r * 0.2 - sa * k * r * 0.5, y + sa * r * 0.2 + ca * k * r * 0.5, r * 0.22, 0, 6.283); g.fill(); }
    } else if (u.type === 'spitter') {
      g.fillStyle = '#5f8f2a'; g.beginPath(); g.arc(x + ca * r * 0.55, y + sa * r * 0.55, r * 0.35, 0, 6.283); g.fill();
    } else if (u.type === 'tunneler') {
      g.fillStyle = '#e8d8b0'; g.beginPath(); g.arc(x + ca * r * 0.7, y + sa * r * 0.7, r * 0.3, 0, 6.283); g.fill();
    }
    g.fillStyle = '#2a1520';
    g.beginPath(); g.arc(x + ca * r * 0.45 - sa * r * 0.35, y + sa * r * 0.45 + ca * r * 0.35, r * 0.15 + 0.5, 0, 6.283); g.arc(x + ca * r * 0.45 + sa * r * 0.35, y + sa * r * 0.45 - ca * r * 0.35, r * 0.15 + 0.5, 0, 6.283); g.fill();
  }

  function ant(g, u, x, y, t, s) {
    const [c1, c2] = PAL[u.type];
    const r = u.r * (s || 1), a = u.face, ca = Math.cos(a), sa = Math.sin(a);
    const step = Math.sin(u.phase + t * 18) * (u.vx || u.vy ? 1 : 0);
    g.strokeStyle = c2; g.lineWidth = Math.max(1, r * 0.22);
    g.beginPath();
    for (let k = -1; k <= 1; k++) {
      const bx = x - ca * k * r * 0.5, by = y - sa * k * r * 0.5, sw = (k % 2 ? step : -step) * r * 0.3;
      g.moveTo(bx, by); g.lineTo(bx - sa * r * 1.3 + ca * sw, by + ca * r * 1.3 + sa * sw);
      g.moveTo(bx, by); g.lineTo(bx + sa * r * 1.3 - ca * sw, by - ca * r * 1.3 - sa * sw);
    }
    g.stroke();
    g.fillStyle = u.type === 'acid' ? c2 : c1;
    g.beginPath(); g.ellipse(x - ca * r, y - sa * r, r * 0.85, r * 0.65, a, 0, 6.283); g.fill();
    g.fillStyle = c1;
    g.beginPath(); g.arc(x, y, r * 0.45, 0, 6.283); g.fill();
    g.beginPath(); g.arc(x + ca * r * 0.8, y + sa * r * 0.8, r * 0.55, 0, 6.283); g.fill();
    if (u.type === 'soldier') {
      g.strokeStyle = '#c9a070'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x + ca * r * 1.2 - sa * r * 0.3, y + sa * r * 1.2 + ca * r * 0.3); g.lineTo(x + ca * r * 1.8, y + sa * r * 1.8); g.lineTo(x + ca * r * 1.2 + sa * r * 0.3, y + sa * r * 1.2 - ca * r * 0.3); g.stroke();
    }
  }

  function spider(g, u, x, y, t, s) {
    const [c1, c2] = PAL[u.type];
    const r = u.r * (s || 1), a = u.face;
    const step = Math.sin(u.phase + t * 16) * (u.vx || u.vy ? 0.25 : 0);
    g.strokeStyle = c1; g.lineWidth = Math.max(1.2, r * 0.18);
    g.beginPath();
    for (let k = 0; k < 8; k++) {
      const side = k < 4 ? 1 : -1, i = k % 4;
      const la = a + side * (0.6 + i * 0.55) + (i % 2 ? step : -step);
      const kx = x + Math.cos(la) * r * 1.2, ky = y + Math.sin(la) * r * 1.2;
      g.moveTo(x, y); g.lineTo(kx, ky); g.lineTo(x + Math.cos(la + side * 0.25) * r * 2, y + Math.sin(la + side * 0.25) * r * 2);
    }
    g.stroke();
    g.fillStyle = c1;
    g.beginPath(); g.arc(x - Math.cos(a) * r * 0.5, y - Math.sin(a) * r * 0.5, r * 0.85, 0, 6.283); g.fill();
    g.beginPath(); g.arc(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45, r * 0.5, 0, 6.283); g.fill();
    g.fillStyle = c2;
    if (u.type === 'widow') { g.beginPath(); g.arc(x - Math.cos(a) * r * 0.5, y - Math.sin(a) * r * 0.5, r * 0.3, 0, 6.283); g.fill(); }
    else if (u.type === 'weaver') { g.beginPath(); g.arc(x - Math.cos(a) * r * 0.6, y - Math.sin(a) * r * 0.6, r * 0.35, 0, 6.283); g.fill(); }
  }

  function beetle(g, u, x, y, t, s) {
    const [c1, c2] = PAL[u.type];
    const r = u.r * (s || 1), a = u.face, ca = Math.cos(a), sa = Math.sin(a);
    g.strokeStyle = '#1a1a14'; g.lineWidth = Math.max(1, r * 0.15);
    const step = Math.sin(u.phase + t * 14) * (u.vx || u.vy ? r * 0.25 : 0);
    g.beginPath();
    for (let k = -1; k <= 1; k++) {
      const bx = x - ca * k * r * 0.4, by = y - sa * k * r * 0.4, sw = k % 2 ? step : -step;
      g.moveTo(bx, by); g.lineTo(bx - sa * r * 1.15 + ca * sw, by + ca * r * 1.15 + sa * sw);
      g.moveTo(bx, by); g.lineTo(bx + sa * r * 1.15 - ca * sw, by - ca * r * 1.15 - sa * sw);
    }
    g.stroke();
    g.fillStyle = c2;
    g.beginPath(); g.arc(x + ca * r * 0.75, y + sa * r * 0.75, r * 0.45, 0, 6.283); g.fill();
    g.fillStyle = c1;
    g.beginPath(); g.ellipse(x - ca * r * 0.1, y - sa * r * 0.1, r * 0.95, r * 0.75, a, 0, 6.283); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x + ca * r * 0.5, y + sa * r * 0.5); g.lineTo(x - ca * r * 0.95, y - sa * r * 0.95); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.beginPath(); g.ellipse(x - sa * r * 0.3, y + ca * r * 0.3, r * 0.3, r * 0.15, a, 0, 6.283); g.fill();
    if (u.type === 'rhino') {
      g.fillStyle = '#c8c0a0';
      g.beginPath(); g.moveTo(x + ca * r * 0.9 - sa * r * 0.2, y + sa * r * 0.9 + ca * r * 0.2); g.lineTo(x + ca * r * 1.7, y + sa * r * 1.7); g.lineTo(x + ca * r * 0.9 + sa * r * 0.2, y + sa * r * 0.9 - ca * r * 0.2); g.fill();
    }
  }

  function wasp(g, u, x, y, t, s) {
    const [c1, c2] = PAL[u.type];
    const r = u.r * (s || 1), a = u.face, ca = Math.cos(a), sa = Math.sin(a);
    const air = !!u.def.air;
    const yy = air ? y - 10 : y;
    if (air) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.ellipse(x, y + 4, r * 1.1, r * 0.6, 0, 0, 6.283); g.fill(); }
    // body stripes
    g.fillStyle = c1;
    g.beginPath(); g.ellipse(x - ca * r * 0.5, yy - sa * r * 0.5, r * 1.0, r * 0.62, a, 0, 6.283); g.fill();
    g.strokeStyle = c2; g.lineWidth = Math.max(1.5, r * 0.25);
    g.beginPath();
    for (let k = 0; k < 2; k++) { const d = -r * (0.2 + k * 0.55); g.moveTo(x + ca * d - sa * r * 0.55, yy + sa * d + ca * r * 0.55); g.lineTo(x + ca * d + sa * r * 0.55, yy + sa * d - ca * r * 0.55); }
    g.stroke();
    g.fillStyle = c2;
    g.beginPath(); g.arc(x + ca * r * 0.6, yy + sa * r * 0.6, r * 0.45, 0, 6.283); g.fill();
    if (air) {
      const fl = Math.abs(Math.sin(t * 40 + u.phase));
      g.fillStyle = 'rgba(230,240,255,' + (0.35 + fl * 0.3) + ')';
      g.beginPath(); g.ellipse(x - sa * r * 0.8, yy + ca * r * 0.8, r * 0.9, r * 0.4 * (0.5 + fl), a + 0.6, 0, 6.283); g.fill();
      g.beginPath(); g.ellipse(x + sa * r * 0.8, yy - ca * r * 0.8, r * 0.9, r * 0.4 * (0.5 + fl), a - 0.6, 0, 6.283); g.fill();
    }
  }

  const SHAPE = { wriggler: worm, spitter: worm, tunneler: worm, bulwark: worm, queen: worm, worker: ant, acid: ant, soldier: ant, jumper: spider, weaver: spider, widow: spider, mite: beetle, bombardier: beetle, rhino: beetle, drone: wasp, stinger: wasp, guard: wasp };
  WS.drawUnitShape = function (g, u, x, y, t, s) { (SHAPE[u.type] || worm)(g, u, x, y, t, s); };

  // Small preview icon for menus.
  WS.drawIcon = function (cv, type, team) {
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    const def = team === 0 ? WS.CONFIG.units[type] : (() => { for (const f in WS.CONFIG.factions) if (WS.CONFIG.factions[f].units[type]) return WS.CONFIG.factions[f].units[type]; })();
    const s = Math.min(cv.width, cv.height) / (def.r * 4.2);
    const fake = { type, r: def.r, face: -0.5, phase: 1, vx: 1, vy: 0, def };
    WS.drawUnitShape(g, fake, cv.width / 2, cv.height / 2 + (def.air ? 6 : 0), 0.3, s);
  };

  // ---------- nests ----------
  function drawNest(g, n, faction, t) {
    const x = n.x, y = n.y, r = n.r;
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath(); g.ellipse(x + 10, y + 14, r * 1.05, r * 0.85, 0, 0, 6.283); g.fill();
    if (n.team === 0) {
      const grd = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 5, x, y, r);
      grd.addColorStop(0, '#9b7148'); grd.addColorStop(1, '#5c3d22');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
      g.fillStyle = '#2b1a10';
      for (let k = 0; k < 5; k++) { const a = k * 1.256 + 0.3; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.14, 0, 6.283); g.fill(); }
      g.fillStyle = '#f08fa8';
      for (let k = 0; k < 5; k++) { const a = k * 1.256 + 0.3, w = Math.sin(t * 3 + k) * 3; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5 - 3 + w * 0.3, r * 0.07, 0, 6.283); g.fill(); }
      return;
    }
    const f = faction;
    if (f === 'ants') {
      g.fillStyle = '#7a5530'; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
      g.fillStyle = '#93673a'; g.beginPath(); g.arc(x - r * 0.15, y - r * 0.15, r * 0.65, 0, 6.283); g.fill();
      g.fillStyle = '#1a0f08'; g.beginPath(); g.arc(x, y, r * 0.22, 0, 6.283); g.fill();
    } else if (f === 'spiders') {
      g.fillStyle = '#3b3541'; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
      g.strokeStyle = 'rgba(235,235,245,0.7)'; g.lineWidth = 1.5;
      g.beginPath();
      for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.283; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * 1.25, y + Math.sin(a) * r * 1.25); }
      for (let rr = 0.3; rr < 1.3; rr += 0.3) g.moveTo(x + r * rr, y), g.arc(x, y, r * rr, 0, 6.283);
      g.stroke();
      g.fillStyle = '#0c0a0e'; g.beginPath(); g.arc(x, y, r * 0.2, 0, 6.283); g.fill();
    } else if (f === 'beetles') {
      const grd = g.createRadialGradient(x - r * 0.3, y - r * 0.4, 5, x, y, r);
      grd.addColorStop(0, '#5f9a62'); grd.addColorStop(1, '#1f3d27');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x, y - r); g.lineTo(x, y + r); g.moveTo(x - r, y); g.lineTo(x + r, y); g.stroke();
    } else {
      g.fillStyle = '#c9952a'; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
      g.strokeStyle = '#7a5412'; g.lineWidth = 2;
      const hs = r * 0.28;
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
        const hx = x + i * hs * 1.5, hy = y + j * hs * 1.73 + (i % 2 ? hs * 0.86 : 0);
        if (Math.hypot(hx - x, hy - y) > r - hs) continue;
        g.beginPath();
        for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.283; k ? g.lineTo(hx + Math.cos(a) * hs, hy + Math.sin(a) * hs) : g.moveTo(hx + Math.cos(a) * hs, hy + Math.sin(a) * hs); }
        g.closePath(); g.stroke();
      }
      if (f === 'mixed') { g.strokeStyle = '#7b4fa0'; g.lineWidth = 4; g.beginPath(); g.arc(x, y, r * 1.05, 0, 6.283); g.stroke(); }
    }
    if (n.boss) {
      g.fillStyle = '#ffd34d'; g.strokeStyle = '#7a5a00'; g.lineWidth = 2;
      const cy = y - r - 18;
      g.beginPath(); g.moveTo(x - 18, cy + 10); g.lineTo(x - 18, cy - 6); g.lineTo(x - 9, cy + 2); g.lineTo(x, cy - 10); g.lineTo(x + 9, cy + 2); g.lineTo(x + 18, cy - 6); g.lineTo(x + 18, cy + 10); g.closePath(); g.fill(); g.stroke();
    }
  }

  function bar(g, x, y, w, h, pct, col) {
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
    g.fillStyle = col; g.fillRect(x - w / 2, y, w * Math.max(0, pct), h);
  }

  // ---------- main draw ----------
  WS.drawWorld = function (g, W, cam, view, alpha, now, ui) {
    const z = cam.zoom;
    const vw = view.w / z, vh = view.h / z;
    const x0 = cam.x, y0 = cam.y, x1 = x0 + vw, y1 = y0 + vh;
    g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    g.fillStyle = '#2a2018'; g.fillRect(0, 0, view.w, view.h);
    g.setTransform(view.dpr * z, 0, 0, view.dpr * z, -x0 * z * view.dpr, -y0 * z * view.dpr);

    // Ground (only the visible part)
    const s = WS.CONFIG.world.groundScale, gr = ui.ground;
    const sx = Math.max(0, x0 * s), sy = Math.max(0, y0 * s), sw = Math.min(gr.width - sx, vw * s + 2), sh = Math.min(gr.height - sy, vh * s + 2);
    g.fillStyle = '#7c6646'; g.fillRect(0, 0, W.w, W.h);
    if (sw > 0 && sh > 0) g.drawImage(gr, sx, sy, sw, sh, sx / s, sy / s, sw / s, sh / s);

    // Webs
    for (const wb of W.webs) {
      if (wb.x + wb.r < x0 || wb.x - wb.r > x1 || wb.y + wb.r < y0 || wb.y - wb.r > y1) continue;
      const fade = wb.life === Infinity ? 1 : Math.min(1, (wb.life - (W.time - wb.born)) / 2);
      g.strokeStyle = 'rgba(240,240,250,' + 0.55 * fade + ')'; g.lineWidth = 1.2;
      g.beginPath();
      for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283; g.moveTo(wb.x, wb.y); g.lineTo(wb.x + Math.cos(a) * wb.r, wb.y + Math.sin(a) * wb.r); }
      for (let rr = 0.25; rr <= 1; rr += 0.25) { g.moveTo(wb.x + wb.r * rr, wb.y); g.arc(wb.x, wb.y, wb.r * rr, 0, 6.283); }
      g.stroke();
      g.fillStyle = 'rgba(240,240,250,' + 0.08 * fade + ')'; g.beginPath(); g.arc(wb.x, wb.y, wb.r, 0, 6.283); g.fill();
    }

    // Mounds
    for (const m of W.mounds) {
      g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(m.x + 6, m.y + 8, 46, 34, 0, 0, 6.283); g.fill();
      g.fillStyle = '#5e4128'; g.beginPath(); g.ellipse(m.x, m.y, 46, 34, 0, 0, 6.283); g.fill();
      g.fillStyle = '#7c5835'; g.beginPath(); g.ellipse(m.x - 6, m.y - 6, 30, 20, 0, 0, 6.283); g.fill();
      g.fillStyle = '#9a7246'; g.beginPath(); g.ellipse(m.x - 10, m.y - 10, 14, 9, 0, 0, 6.283); g.fill();
      const col = m.owner === 0 ? '#58d36a' : m.owner === 1 ? '#e8534a' : 'rgba(255,230,140,0.7)';
      g.strokeStyle = col; g.lineWidth = 3; g.setLineDash([10, 8]);
      g.beginPath(); g.arc(m.x, m.y, m.r, 0, 6.283); g.stroke(); g.setLineDash([]);
      if (m.capT > 0 && m.capTeam >= 0) {
        g.strokeStyle = m.capTeam === 0 ? '#58d36a' : '#e8534a'; g.lineWidth = 6;
        g.beginPath(); g.arc(m.x, m.y, m.r + 6, -Math.PI / 2, -Math.PI / 2 + (m.capT / WS.CONFIG.economy.moundCaptureSec) * 6.283); g.stroke();
      }
    }

    // Splats (decals)
    for (const sp of W.fx.splats) {
      if (sp.x < x0 - 30 || sp.x > x1 + 30 || sp.y < y0 - 30 || sp.y > y1 + 30) continue;
      const a = Math.max(0, 0.6 - sp.t / 40);
      if (a <= 0) continue;
      g.fillStyle = sp.team === 0 ? 'rgba(200,90,120,' + a + ')' : sp.type === 'acid' || sp.type === 'mite' || sp.type === 'rhino' ? 'rgba(110,150,60,' + a + ')' : 'rgba(60,40,30,' + a + ')';
      g.beginPath(); g.ellipse(sp.x, sp.y, sp.r * 1.3, sp.r, sp.rot, 0, 6.283); g.fill();
    }

    // Nests
    for (const n of W.nests) drawNest(g, n, W.lvl.faction, now);

    // Tutorial goal flag
    if (ui.flag) {
      const f = ui.flag, k = (now * 1.5) % 1;
      g.strokeStyle = 'rgba(255,211,77,' + (1 - k) + ')'; g.lineWidth = 4;
      g.beginPath(); g.arc(f.x, f.y, 40 + k * 90, 0, 6.283); g.stroke();
      g.strokeStyle = '#3a2614'; g.lineWidth = 3; g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(f.x, f.y - 60); g.stroke();
      g.fillStyle = '#ffd34d'; g.beginPath(); g.moveTo(f.x, f.y - 60); g.lineTo(f.x + 36, f.y - 50); g.lineTo(f.x, f.y - 40); g.fill();
    }

    // Rally flag
    if (ui.showRally) {
      g.strokeStyle = '#eee'; g.lineWidth = 2; g.beginPath(); g.moveTo(W.rally.x, W.rally.y); g.lineTo(W.rally.x, W.rally.y - 34); g.stroke();
      g.fillStyle = '#58d36a'; g.beginPath(); g.moveTo(W.rally.x, W.rally.y - 34); g.lineTo(W.rally.x + 20, W.rally.y - 28); g.lineTo(W.rally.x, W.rally.y - 22); g.fill();
    }

    // Units: ground pass, then air
    const units = W.units, dbg = ui.debug;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        if (!!u.def.air !== (pass === 1)) continue;
        const x = u.px + (u.x - u.px) * alpha, y = u.py + (u.y - u.py) * alpha, R = u.r * VS;
        if (x < x0 - 40 || x > x1 + 40 || y < y0 - 40 || y > y1 + 40) continue;
        if (u.hidden) { if (dbg) { g.strokeStyle = 'rgba(255,0,0,0.5)'; g.beginPath(); g.arc(x, y, u.r, 0, 6.283); g.stroke(); } continue; }
        if (u.selected) {
          g.strokeStyle = '#7dff8a'; g.lineWidth = 1.6;
          g.beginPath(); g.ellipse(x, y + 2, R + 5, (R + 5) * 0.75, 0, 0, 6.283); g.stroke();
        } else if (ui.hover === u) {
          g.strokeStyle = u.team === 0 ? 'rgba(125,255,138,0.6)' : '#ff5a4a'; g.lineWidth = 1.6;
          g.beginPath(); g.ellipse(x, y + 2, R + 5, (R + 5) * 0.75, 0, 0, 6.283); g.stroke();
        }
        if (u.burrowed) {
          g.fillStyle = 'rgba(70,45,25,0.85)';
          g.beginPath(); g.ellipse(x, y, u.r * 1.1, u.r * 0.8, 0, 0, 6.283); g.fill();
          g.fillStyle = 'rgba(140,100,60,0.9)';
          g.beginPath(); g.arc(x + Math.sin(now * 20 + u.id) * 2, y - 2, u.r * 0.4, 0, 6.283); g.fill();
        } else {
          WS.drawUnitShape(g, u, x, y, now, VS);
          if (u.hitT > 0) { g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.arc(x, y - (u.def.air ? 10 : 0), R, 0, 6.283); g.fill(); }
          if (u.stunT > 0) { g.fillStyle = '#ffe070'; for (let k = 0; k < 3; k++) { const a = now * 6 + k * 2.1; g.beginPath(); g.arc(x + Math.cos(a) * u.r, y - u.r - 4 + Math.sin(a) * 3, 1.8, 0, 6.283); g.fill(); } }
        }
        if (u.hp < u.maxHp || u.selected) {
          const w = Math.max(16, R * 2.4);
          bar(g, x, y - R - (u.def.air ? 20 : 10), w, 3, u.hp / u.maxHp, u.team === 0 ? '#58d36a' : '#e8534a');
        }
      }
    }

    // Projectiles
    for (const p of W.projectiles) {
      if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
      g.fillStyle = p.kind === 'spitter' || p.kind === 'acid' ? '#a6ff4d' : p.kind === 'nest' ? '#ffe080' : p.kind === 'bombardier' ? '#ff9a3c' : p.kind === 'weaver' ? '#f0f0ff' : '#ffd040';
      g.beginPath(); g.arc(p.x, p.y - (p.air ? 10 : 0), p.kind === 'bombardier' ? 4 : 2.5, 0, 6.283); g.fill();
    }

    // Particles
    for (const p of W.fx.particles) {
      g.globalAlpha = 1 - p.t / p.life; g.fillStyle = p.color;
      g.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    g.globalAlpha = 1;

    // Nest HP bars + labels
    for (const n of W.nests) {
      bar(g, n.x, n.y + n.r + 12, n.r * 2, 7, n.hp / n.maxHp, n.team === 0 ? '#58d36a' : '#e8534a');
      if (n.boss) { g.fillStyle = '#ffd34d'; g.font = 'bold 15px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(n.boss.name, n.x, n.y + n.r + 36); }
    }

    // Floating texts
    g.font = 'bold 13px system-ui, sans-serif'; g.textAlign = 'center';
    for (const f of W.fx.floats) { g.fillStyle = 'rgba(255,220,120,' + (1 - f.t) + ')'; g.fillText(f.text, f.x, f.y); }

    // Order markers
    for (const m of ui.markers) {
      const k = m.t / 0.6;
      g.strokeStyle = m.color; g.globalAlpha = 1 - k; g.lineWidth = 2.5;
      g.beginPath(); g.arc(m.x, m.y, 8 + k * 14, 0, 6.283); g.stroke();
      if (m.color !== '#7dff8a') { g.beginPath(); g.moveTo(m.x - 6, m.y - 6); g.lineTo(m.x + 6, m.y + 6); g.moveTo(m.x + 6, m.y - 6); g.lineTo(m.x - 6, m.y + 6); g.stroke(); }
    }
    g.globalAlpha = 1;

    if (dbg) {
      g.strokeStyle = 'rgba(255,0,0,0.25)'; g.lineWidth = 1;
      for (const o of W.lvl.rocks) { g.beginPath(); g.arc(o.x, o.y, o.r, 0, 6.283); g.stroke(); }
    }

    // Selection box (screen space)
    g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    if (ui.box) {
      const b = ui.box;
      g.fillStyle = 'rgba(125,255,138,0.12)'; g.strokeStyle = '#7dff8a'; g.lineWidth = 1.2;
      g.fillRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
      g.strokeRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
    }
  };

  // ---------- minimap ----------
  WS.buildMiniBg = function (W, ground, mw, mh) {
    const cv = document.createElement('canvas');
    cv.width = mw; cv.height = mh;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(ground, 0, 0, mw, mh);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 0, mw, mh);
    return cv;
  };

  WS.drawMinimap = function (g, W, bg, cam, view) {
    const mw = g.canvas.width, mh = g.canvas.height, sx = mw / W.w, sy = mh / W.h;
    g.globalAlpha = 1;
    g.fillStyle = '#4a3a26'; g.fillRect(0, 0, mw, mh); // clear, so nothing smears if the background image is ever lost
    g.drawImage(bg, 0, 0);
    for (const wb of W.webs) { g.fillStyle = 'rgba(240,240,250,0.25)'; g.beginPath(); g.arc(wb.x * sx, wb.y * sy, Math.max(2, wb.r * sx), 0, 6.283); g.fill(); }
    for (const m of W.mounds) { g.fillStyle = m.owner === 0 ? '#58d36a' : m.owner === 1 ? '#e8534a' : '#ffe08a'; g.fillRect(m.x * sx - 3, m.y * sy - 3, 6, 6); }
    for (const n of W.nests) { g.fillStyle = n.team === 0 ? '#3fb34f' : '#c9382f'; g.beginPath(); g.arc(n.x * sx, n.y * sy, 7, 0, 6.283); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1; g.stroke(); }
    for (const u of W.units) {
      if (u.hidden || u.burrowed && u.team === 1) continue;
      g.fillStyle = u.team === 0 ? (u.selected ? '#c8ffd0' : '#6dff7d') : '#ff5a4a';
      g.fillRect(u.x * sx - 1, u.y * sy - 1, 2, 2);
    }
    g.strokeStyle = '#fff'; g.lineWidth = 1;
    g.strokeRect(cam.x * sx, cam.y * sy, (view.w / cam.zoom) * sx, (view.h / cam.zoom) * sy);
  };
})(typeof window !== 'undefined' ? window : globalThis);
