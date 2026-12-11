// Worm Swarm: screens, input, camera, HUD and the game loop.
(function () {
  const WS = window.WS, C = WS.CONFIG;
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const DEBUG = params.has('debug');
  const STRESS = params.has('stress');

  // ---------- Save ----------
  const SAVE_KEY = 'wormswarm.save.v1';
  const fresh = () => ({ version: 1, stars: {}, best: {}, upgrades: {}, settings: { volume: 0.7, edgeScroll: true, muted: false }, stats: { played: 0, won: 0 }, tutDone: false });
  let save;
  try { save = Object.assign(fresh(), JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { save = fresh(); }
  const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} };
  const totalStars = () => Object.values(save.stars).reduce((a, b) => a + b, 0);
  const spentPts = () => Object.values(save.upgrades).reduce((a, b) => a + b, 0);
  const freePts = () => totalStars() - spentPts();
  const unlockedUnits = () => C.unitOrder.filter((k) => !C.unlocks[k] || totalStars() >= C.unlocks[k] || params.has('unlockall'));
  const levelOpen = (i) => i === 0 || (save.stars[i - 1] || 0) > 0 || params.has('unlockall');
  WS.sfx.setMuted(save.settings.muted);

  // ---------- Canvas / view ----------
  const cv = $('game'), g = cv.getContext('2d');
  const view = { w: 0, h: 0, dpr: 1 };
  function resize() {
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.w = window.innerWidth; view.h = window.innerHeight;
    cv.width = Math.round(view.w * view.dpr); cv.height = Math.round(view.h * view.dpr);
    if (game) clampCam();
  }
  window.addEventListener('resize', resize);

  // ---------- Game state ----------
  let game = null; // { W, ai, cam, sel, ... }
  const mouse = { x: 0, y: 0, inside: false, down: false, mid: false, sx: 0, sy: 0, lastClick: 0, lastType: null };
  const keys = {};
  let mode = null; // 'amove' | 'rally'

  function startLevel(i, tutorial) {
    hideAll();
    const W = WS.createWorld(i, { unlocked: tutorial ? ['wriggler', 'spitter'] : unlockedUnits(), upgrades: tutorial ? {} : save.upgrades, empty: STRESS || tutorial });
    const ai = WS.createAI(W, 1, W.L.ai, { disabled: STRESS || tutorial });
    const ground = WS.buildGround(W);
    const mini = $('minimap');
    game = {
      i, W, ai, ground, miniBg: WS.buildMiniBg(W, ground, mini.width, mini.height), gfxCheckT: 0,
      cam: { x: 0, y: 0, zoom: 1.05 }, sel: [], acc: 0, markers: [], hover: null, box: null,
      paused: false, ended: false, simMs: 0, fps: 60, lastAlert: {}, lastAiState: 'build', showRally: false,
      tutorial: !!tutorial, tf: {}, tut: -1, flag: null,
    };
    const pn = W.nests[0];
    centerOn(pn.x + 300, pn.y - 200);
    $('hud').classList.remove('hidden');
    $('lvlname').textContent = tutorial ? 'Training' : 'Level ' + (i + 1) + ' · ' + WS.factionInfo(W.lvl.faction).world;
    $('foeName').textContent = W.boss ? W.boss.name : WS.factionInfo(W.lvl.faction).name + ' nest';
    buildSummonBar();
    updateSel();
    setMode(null);
    $('tutbox').classList.add('hidden');
    if (tutorial) { setupTutorial(W); return; }
    save.stats.played++; persist();
    WS.log('level_start', { level: i + 1, upgrades: save.upgrades, unlocked: W.unlocked, stars: totalStars() });
    if (STRESS) setupStress(W);
    WS.sfx.unlock();
  }

  function setupStress(W) {
    const cx = W.w / 2, cy = W.h / 2;
    const p = [];
    const mk = (team, key, n, x, y) => { const d = W.defs[team][key]; for (let k = 0; k < n; k++) p.push(W.makeUnit(team, d, x + (Math.random() - 0.5) * 500, y + (Math.random() - 0.5) * 500)); };
    mk(0, 'wriggler', 280, cx - 700, cy); mk(0, 'spitter', 100, cx - 900, cy); mk(0, 'bulwark', 20, cx - 600, cy);
    const ek = Object.keys(W.defs[1]);
    mk(1, ek[0], 130, cx + 700, cy); mk(1, ek[1], 50, cx + 900, cy); mk(1, ek[2], 20, cx + 600, cy);
    W.command(W.units.filter((u) => u.team === 0), 'amove', cx + 900, cy, null, true);
    W.command(W.units.filter((u) => u.team === 1), 'amove', cx - 900, cy, null, true);
    W.dirt[0] = 99999;
    centerOn(cx, cy);
    game.cam.zoom = 0.6; clampCam();
  }

  // ---------- Camera ----------
  function centerOn(x, y) { const c = game.cam; c.x = x - view.w / c.zoom / 2; c.y = y - view.h / c.zoom / 2; clampCam(); }
  function clampCam() {
    const c = game.cam, W = game.W, m = C.camera.margin;
    const vw = view.w / c.zoom, vh = view.h / c.zoom;
    c.x = vw > W.w + 2 * m ? (W.w - vw) / 2 : Math.max(-m, Math.min(W.w - vw + m, c.x));
    c.y = vh > W.h + 2 * m ? (W.h - vh) / 2 : Math.max(-m, Math.min(W.h - vh + m + 140, c.y));
  }
  const toWorld = (sx, sy) => ({ x: game.cam.x + sx / game.cam.zoom, y: game.cam.y + sy / game.cam.zoom });
  function zoomAt(sx, sy, dz) {
    const c = game.cam, before = toWorld(sx, sy);
    c.zoom = Math.max(C.camera.zoomMin, Math.min(C.camera.zoomMax, c.zoom * (1 + dz)));
    game.tf.zoom = true;
    c.x = before.x - sx / c.zoom; c.y = before.y - sy / c.zoom;
    clampCam();
  }
  function updateCamera(dt) {
    const c = game.cam, sp = (C.camera.panSpeed / c.zoom) * dt;
    let dx = 0, dy = 0;
    if (keys.KeyA || keys.ArrowLeft) dx -= 1;
    if (keys.KeyD || keys.ArrowRight) dx += 1;
    if (keys.KeyW || keys.ArrowUp) dy -= 1;
    if (keys.KeyS || keys.ArrowDown) dy += 1;
    if (save.settings.edgeScroll && mouse.inside && !mouse.mid && !game.paused) {
      const e = C.camera.edgePx;
      if (mouse.x < e) dx -= 1; else if (mouse.x > view.w - e) dx += 1;
      if (mouse.y < e) dy -= 1; else if (mouse.y > view.h - e) dy += 1;
    }
    if (dx || dy) { c.x += dx * sp; c.y += dy * sp; clampCam(); }
  }

  // ---------- Selection & commands ----------
  function setSelection(list, add) {
    if (!add) for (const u of game.sel) u.selected = false;
    const set = add ? new Set(game.sel) : new Set();
    for (const u of list) if (u.alive && u.team === 0) { set.add(u); u.selected = true; }
    game.sel = [...set];
    if (game.sel.length) WS.sfx.select();
    updateSel();
  }
  function pickUnit(wx, wy, team) {
    const W = game.W, buf = [];
    const n = W.hash.near(wx, wy, 40, buf);
    let best = null, bd = Infinity;
    const pad = 6 / game.cam.zoom;
    for (let k = 0; k < n; k++) {
      const u = buf[k];
      if (!u.alive || u.hidden || (team !== undefined && u.team !== team) || (u.team === 1 && u.burrowed)) continue;
      const yy = u.def.air ? u.y - 10 : u.y;
      const d = Math.hypot(u.x - wx, yy - wy);
      if (d < u.r + pad && d < bd) { bd = d; best = u; }
    }
    return best;
  }
  function pickEnemy(wx, wy) {
    const u = pickUnit(wx, wy, 1);
    if (u) return u;
    const n = game.W.nests[1];
    if (n.alive && Math.hypot(n.x - wx, n.y - wy) < n.r + 10) return n;
    return null;
  }
  function order(kind, wx, wy, target) {
    const sel = game.sel.filter((u) => u.alive);
    if (!sel.length) return;
    game.W.command(sel, kind, wx, wy, target);
    const color = kind === 'attack' ? '#ff5a4a' : kind === 'amove' ? '#ffb347' : '#7dff8a';
    game.markers.push({ x: target ? target.x : wx, y: target ? target.y : wy, t: 0, color });
    kind === 'move' ? WS.sfx.move() : WS.sfx.attack();
    game.tf['cmd_' + kind] = true;
  }
  function setMode(m) {
    mode = m;
    $('btnAmove').classList.toggle('on', m === 'amove');
    $('btnRally').classList.toggle('on', m === 'rally');
    game && (game.showRally = m === 'rally');
    cv.style.cursor = m ? 'crosshair' : 'default';
  }

  // ---------- Input ----------
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  $('minimap').addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('mouseleave', () => (mouse.inside = false));
  window.addEventListener('blur', () => { mouse.inside = false; for (const k in keys) keys[k] = false; });

  cv.addEventListener('mousedown', (e) => {
    if (!game || game.ended) return;
    WS.sfx.unlock();
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true;
    if (e.button === 1) { e.preventDefault(); mouse.mid = true; mouse.sx = e.clientX; mouse.sy = e.clientY; return; }
    if (game.paused) return;
    const w = toWorld(e.clientX, e.clientY);
    if (e.button === 2) {
      if (mode) { setMode(null); return; }
      const t = pickEnemy(w.x, w.y);
      if (t) order('attack', w.x, w.y, t);
      else order(e.ctrlKey || e.metaKey ? 'amove' : 'move', w.x, w.y);
      return;
    }
    if (e.button === 0) {
      if (mode === 'amove') { const t = pickEnemy(w.x, w.y); t ? order('attack', w.x, w.y, t) : order('amove', w.x, w.y); if (!e.shiftKey) setMode(null); return; }
      if (mode === 'rally') { game.W.rally = { x: w.x, y: w.y }; game.tf.rally = true; game.markers.push({ x: w.x, y: w.y, t: 0, color: '#7dff8a' }); setMode(null); return; }
      mouse.down = true; mouse.sx = e.clientX; mouse.sy = e.clientY;
      game.box = null;
    }
  });
  window.addEventListener('mousemove', (e) => {
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true;
    if (!game) return;
    if (mouse.mid) {
      game.cam.x -= (e.clientX - mouse.sx) / game.cam.zoom; game.cam.y -= (e.clientY - mouse.sy) / game.cam.zoom;
      mouse.sx = e.clientX; mouse.sy = e.clientY; clampCam(); return;
    }
    if (mouse.down && (Math.abs(e.clientX - mouse.sx) > 5 || Math.abs(e.clientY - mouse.sy) > 5)) game.box = { x0: mouse.sx, y0: mouse.sy, x1: e.clientX, y1: e.clientY };
    if (game.box) { game.box.x1 = e.clientX; game.box.y1 = e.clientY; }
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 1) { mouse.mid = false; return; }
    if (!game || e.button !== 0 || !mouse.down) return;
    mouse.down = false;
    if (game.box) {
      const b = game.box, a = toWorld(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1)), z = toWorld(Math.max(b.x0, b.x1), Math.max(b.y0, b.y1));
      const list = game.W.units.filter((u) => u.team === 0 && u.alive && u.x + u.r >= a.x && u.x - u.r <= z.x && u.y + u.r >= a.y && u.y - u.r <= z.y);
      game.box = null;
      if (list.length) game.tf.box = true;
      if (list.length || !e.shiftKey) setSelection(list, e.shiftKey);
      return;
    }
    const w = toWorld(e.clientX, e.clientY);
    const u = pickUnit(w.x, w.y, 0);
    const now = performance.now();
    if (u && now - mouse.lastClick < 320 && mouse.lastType === u.type) {
      // Double-click: everything of this type on screen.
      const c = game.cam, x1 = c.x + view.w / c.zoom, y1 = c.y + view.h / c.zoom;
      setSelection(game.W.units.filter((v) => v.team === 0 && v.alive && v.type === u.type && v.x >= c.x && v.x <= x1 && v.y >= c.y && v.y <= y1), e.shiftKey);
      if (game.sel.length > 1) game.tf.dbl = true;
    } else if (u) {
      if (e.shiftKey && u.selected) { u.selected = false; game.sel = game.sel.filter((v) => v !== u); updateSel(); }
      else { setSelection([u], e.shiftKey); if (game.sel.length === 1) game.tf.single = true; }
    } else if (!e.shiftKey) setSelection([]);
    mouse.lastClick = now; mouse.lastType = u ? u.type : null;
  });
  cv.addEventListener('wheel', (e) => { if (!game) return; e.preventDefault(); zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? C.camera.zoomStep : -C.camera.zoomStep); }, { passive: false });

  // Minimap: left = camera, right = move order
  const mm = $('minimap');
  let mmDrag = false;
  const mmWorld = (e) => { const r = mm.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * game.W.w, y: ((e.clientY - r.top) / r.height) * game.W.h }; };
  mm.addEventListener('mousedown', (e) => {
    if (!game) return;
    e.preventDefault();
    const w = mmWorld(e);
    if (e.button === 0) { mmDrag = true; centerOn(w.x, w.y); game.tf.mini = w; }
    else if (e.button === 2) order(e.ctrlKey || e.metaKey ? 'amove' : 'move', w.x, w.y);
  });
  window.addEventListener('mousemove', (e) => { if (mmDrag && game) { const w = mmWorld(e); centerOn(w.x, w.y); } });
  window.addEventListener('mouseup', () => (mmDrag = false));

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (!game) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (mode && e.code === 'Escape') { setMode(null); return; }
      if (!game.ended) togglePause();
      return;
    }
    if (e.code === 'KeyM') { toggleMute(); return; }
    if (game.paused || game.ended) return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyA') { e.preventDefault(); selectArmy(); return; }
    if (e.ctrlKey || e.metaKey) return;
    const d = e.code.match(/^Digit([1-5])$/) || e.code.match(/^Numpad([1-5])$/);
    if (d) { summon(C.unitOrder[+d[1] - 1]); return; }
    if (e.code === 'Space') { e.preventDefault(); const n = game.W.nests[0]; centerOn(n.x, n.y); game.tf.space = true; return; }
    if (e.code.startsWith('Arrow')) e.preventDefault();
    if (DEBUG && e.code === 'KeyK') game.W.dirt[0] += 1000;
    if (DEBUG && e.code === 'F2') { e.preventDefault(); game.W.nests[1].hp = 1; }
  });
  window.addEventListener('keyup', (e) => (keys[e.code] = false));

  function selectArmy() { setSelection(game.W.units.filter((u) => u.team === 0 && u.alive)); game.tf.all = true; }
  $('btnAll').onclick = () => game && selectArmy();
  $('btnAmove').onclick = () => game && setMode(mode === 'amove' ? null : 'amove');
  $('btnStop').onclick = () => { if (game && game.sel.length) { game.W.command(game.sel, 'stop'); WS.sfx.select(); } };
  $('btnRally').onclick = () => game && setMode(mode === 'rally' ? null : 'rally');
  $('btnPause').onclick = () => game && !game.ended && togglePause();
  $('btnMute').onclick = toggleMute;
  function toggleMute() { save.settings.muted = !save.settings.muted; WS.sfx.setMuted(save.settings.muted); $('btnMute').style.opacity = save.settings.muted ? 0.4 : 1; persist(); }

  // ---------- Summon bar ----------
  const cards = {};
  function buildSummonBar() {
    const bar = $('summonbar');
    bar.innerHTML = '';
    const W = game.W;
    C.unitOrder.forEach((k, i) => {
      const d = W.defs[0][k];
      const el = document.createElement('div');
      el.className = 'card';
      el.title = d.name + ': ' + d.desc + ' (key ' + (i + 1) + ')';
      el.innerHTML = '<span class="hk">' + (i + 1) + '</span><span class="sq">×' + d.squad + '</span><canvas width="112" height="88"></canvas><div class="nm">' + d.name + '</div><div class="cost"></div><div class="cdv"></div>';
      WS.drawIcon(el.querySelector('canvas'), k, 0);
      el.addEventListener('mousedown', (e) => { e.stopPropagation(); if (e.button === 0) summon(k); });
      bar.appendChild(el);
      cards[k] = { el, cost: el.querySelector('.cost'), cdv: el.querySelector('.cdv'), state: '' };
    });
  }
  function summon(k) {
    if (!game || game.paused || game.ended) return;
    const why = game.W.canSummon(0, k);
    if (why) {
      WS.sfx.deny();
      const c = cards[k]; c.el.classList.remove('flash'); void c.el.offsetWidth; c.el.classList.add('flash');
      if (why === 'locked') alertMsg(C.units[k].name + ' unlocks at ' + C.unlocks[k] + ' stars', 'lock');
      else if (why === 'pop') alertMsg('Army is full (' + C.popCap + ' worms)', 'pop');
      return;
    }
    game.W.summon(0, k);
    WS.sfx.summon();
    WS.log('summon', { type: k, t: Math.round(game.W.time), dirt: Math.round(game.W.dirt[0]) });
    game.tf['sum_' + k] = true;
  }
  function updateSummonBar() {
    const W = game.W;
    for (const k of C.unitOrder) {
      const c = cards[k], d = W.defs[0][k];
      const locked = W.unlocked.indexOf(k) < 0;
      const poor = W.dirt[0] < d.cost;
      const state = locked ? 'locked' : poor ? 'poor' : 'ok';
      if (state !== c.state) {
        c.state = state;
        c.el.classList.toggle('locked', locked);
        c.el.classList.toggle('poor', !locked && poor);
        c.cost.textContent = locked ? '🔒 ' + C.unlocks[k] + '★' : d.cost + ' dirt';
      }
      const cd = W.cooldowns[0][k] || 0;
      c.cdv.style.height = cd > 0 ? Math.min(100, (cd / d.cooldown) * 100) + '%' : '0';
    }
  }

  // ---------- Selection panel ----------
  function updateSel() {
    const box = $('selinfo');
    if (!game) return;
    game.sel = game.sel.filter((u) => u.alive);
    if (!game.sel.length) { box.innerHTML = '<span class="muted">No worms selected. Drag a box around them.</span>'; box._sig = ''; return; }
    const counts = {};
    for (const u of game.sel) counts[u.type] = (counts[u.type] || 0) + 1;
    const sig = JSON.stringify(counts);
    if (box._sig === sig) return;
    box._sig = sig;
    box.innerHTML = '';
    for (const k of C.unitOrder) {
      if (!counts[k]) continue;
      const el = document.createElement('div');
      el.className = 'selgrp'; el.title = 'Select only ' + C.units[k].name + 's';
      el.innerHTML = '<canvas width="72" height="56"></canvas>×' + counts[k];
      WS.drawIcon(el.querySelector('canvas'), k, 0);
      el.onclick = () => setSelection(game.sel.filter((u) => u.type === k));
      box.appendChild(el);
    }
  }

  // ---------- Alerts & tutorial ----------
  function alertMsg(text, key, good) {
    const now = performance.now();
    if (key && game.lastAlert[key] && now - game.lastAlert[key] < 5000) return;
    if (key) game.lastAlert[key] = now;
    const el = document.createElement('div');
    el.className = 'alert' + (good ? ' good' : '');
    el.textContent = text;
    const box = $('alerts');
    while (box.children.length >= 3) box.firstChild.remove();
    box.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }
  // ---------- First-time training battle ----------
  const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const near = (W, p, r) => { const us = W.units.filter((u) => u.team === 0 && u.alive); return us.length ? us.filter((u) => Math.hypot(u.x - p.x, u.y - p.y) < r).length / us.length : 0; };
  const TUT = [
    { title: 'Look around', text: 'Welcome to training! Move the mouse to the edge of the screen, or press W A S D, to move the camera.', done: (G) => Math.hypot(G.cam.x - G.tf.cam0.x, G.cam.y - G.tf.cam0.y) > 250 },
    { title: 'Zoom', text: 'Scroll the mouse wheel to zoom in and out.', done: (G) => G.tf.zoom },
    { title: 'Back home', text: 'Press Space to jump the camera back to your nest.', done: (G) => G.tf.space },
    { title: 'Select', text: 'Hold the left mouse button and drag a box around your worms to select them.', done: (G) => G.tf.box && G.sel.length >= 2 },
    { title: 'Select one', text: 'Left-click a single worm to select only that worm.', done: (G) => G.tf.single },
    { title: 'Select a type', text: 'Double-click a worm to select every worm of that type on the screen.', done: (G) => G.tf.dbl },
    { title: 'Select the army', text: 'Click "Select army" (or press Ctrl + A) to grab your whole army.', ui: 'btnAll', done: (G) => G.tf.all },
    { title: 'Move', text: 'Right-click the ground to move. Lead your worms to the yellow flag.', flag: 'flag', done: (G) => near(G.W, G.pts.flag, 170) >= 0.6 },
    { title: 'Summon', text: 'Need more worms? Press 1 or click the Wriggler card. Summoning costs dirt, and dirt refills by itself.', ui: 'card-wriggler', done: (G) => G.tf.sum_wriggler },
    { title: 'Ranged worms', text: 'Press 2 for Spitters. They shoot from a distance and are the only worms that can hit flying bugs.', ui: 'card-spitter', done: (G) => G.tf.sum_spitter },
    { title: 'Rally point', text: 'New worms walk to the rally point. Click "Rally point", then left-click the map near the flag.', ui: 'btnRally', flag: 'flag', done: (G) => G.tf.rally },
    { title: 'Attack', text: 'Ants ahead! Select your army and right-click an ant to attack it. Squash them all.', enter: (G) => { const d = G.W.defs[1].worker; G.dummies = []; for (let k = 0; k < 8; k++) G.dummies.push(G.W.makeUnit(1, d, G.pts.ants.x + (Math.random() - 0.5) * 90, G.pts.ants.y + (Math.random() - 0.5) * 90)); G.markers.push({ x: G.pts.ants.x, y: G.pts.ants.y, t: 0, color: '#ff5a4a' }); }, done: (G) => G.dummies.every((u) => !u.alive) },
    { title: 'Attack-move', text: 'Hold Ctrl and right-click (or click "Attack-move", then the map). Worms fight everything on the way. Attack-move to the Dirt Mound.', ui: 'btnAmove', flag: 'mound', done: (G) => G.tf.cmd_amove },
    { title: 'Dirt Mound', text: 'Capture the Dirt Mound: keep worms inside its circle for 3 seconds. Every mound you hold gives more dirt per second.', flag: 'mound', done: (G) => G.W.mounds[0].owner === 0 },
    { title: 'Minimap', text: 'Click the minimap (bottom left) to jump anywhere. Click near the red dot, the enemy nest.', ui: 'miniwrap', done: (G) => G.tf.mini && Math.hypot(G.tf.mini.x - G.W.nests[1].x, G.tf.mini.y - G.W.nests[1].y) < 900 },
    { title: 'Win!', text: 'Last step: destroy the enemy nest! Select your army and right-click the nest. Its stingers hurt, so bring everyone.', done: () => false },
  ];
  function setupTutorial(W) {
    const pn = W.nests[0], m = W.mounds[0];
    for (const u of W.units.slice()) if (u.team === 1) W.kill(u);
    const d = W.defs[0].wriggler;
    for (let k = 0; k < 10; k++) W.makeUnit(0, d, W.rally.x + (Math.random() - 0.5) * 80, W.rally.y + (Math.random() - 0.5) * 80);
    W.dirt[0] = 260;
    W.nests[1].hp = W.nests[1].maxHp = 500;
    W.events.length = 0;
    game.pts = { flag: lerp(pn, m, 0.45), mound: { x: m.x, y: m.y } };
    game.pts.ants = lerp(game.pts.flag, m, 0.5);
    game.tf.cam0 = { x: game.cam.x, y: game.cam.y };
    WS.log('tutorial_start', {});
    setTut(0);
  }
  function setTut(n) {
    game.tut = n;
    game.tf = { cam0: game.tf.cam0 }; // earlier clicks don't complete later steps
    document.querySelectorAll('.pulse').forEach((e) => e.classList.remove('pulse'));
    const st = TUT[n];
    $('tutStep').textContent = 'Training ' + (n + 1) + '/' + TUT.length + ' · ' + st.title;
    $('tutText').textContent = st.text;
    $('tutbox').classList.remove('hidden');
    $('tutbox').classList.remove('done'); void $('tutbox').offsetWidth; $('tutbox').classList.add('done');
    if (st.ui) { const el = st.ui.startsWith('card-') ? cards[st.ui.slice(5)].el : $(st.ui); el.classList.add('pulse'); }
    game.flag = st.flag ? game.pts[st.flag] : null;
    if (st.enter) st.enter(game);
    if (n === 0) game.tf.cam0 = { x: game.cam.x, y: game.cam.y };
  }
  function updateTutorial() {
    if (!game.tutorial || game.ended || game.tut < 0) return;
    if (TUT[game.tut].done(game)) {
      WS.sfx.mound(true);
      WS.log('tutorial_step', { step: game.tut + 1, t: Math.round(game.W.time) });
      if (game.tut + 1 < TUT.length) setTut(game.tut + 1);
    }
  }
  function startTutorial() { startLevel(0, true); }
  $('tutSkip').onclick = () => { if (!game) return; WS.log('tutorial_skip', { step: game.tut + 1 }); save.tutDone = true; persist(); quitGame(); showBrief(0); };

  function handleEvents() {
    const W = game.W;
    for (const e of W.events) {
      switch (e.type) {
        case 'death': if (e.team === 0 || Math.random() < 0.4) WS.sfx.death(e.big); break;
        case 'nestHit': if (e.team === 0) { WS.sfx.nestHit(); alertMsg('Your nest is under attack!', 'nest'); } break;
        case 'mound':
          WS.sfx.mound(e.team === 0);
          alertMsg(e.team === 0 ? 'Dirt Mound captured! +' + C.economy.moundIncome + ' dirt/s' : 'The enemy took a Dirt Mound', 'mound' + e.team, e.team === 0);
          WS.log('mound', { team: e.team, id: e.id, t: Math.round(W.time) });
          break;
        case 'ambush': WS.sfx.alert(); alertMsg('Ambush!', 'ambush'); break;
        case 'bossSpawn': alertMsg(W.boss.name + ' hatched reinforcements', 'boss'); break;
        case 'bossWeb': alertMsg('Webbed! Spread your worms out', 'web'); break;
        case 'pop': break;
        case 'end': endLevel(e.result); break;
      }
    }
    W.events.length = 0;
    if (game.ai.state !== game.lastAiState) {
      if (game.ai.state === 'wave') { WS.sfx.alert(); alertMsg('Enemy wave incoming!', 'wave'); WS.log('wave_sent', { t: Math.round(W.time), n: game.ai.wavesSent }); }
      game.lastAiState = game.ai.state;
    }
  }

  // ---------- HUD ----------
  const fmtT = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  function updateHud() {
    const W = game.W;
    $('dirt').textContent = Math.floor(W.dirt[0]);
    $('income').textContent = '+' + W.income[0].toFixed(1) + '/s';
    $('pop').textContent = W.pop[0];
    $('popcap').textContent = '/' + W.popCap[0];
    $('timer').textContent = fmtT(W.time);
    $('nestYou').style.width = (100 * W.nests[0].hp) / W.nests[0].maxHp + '%';
    $('nestFoe').style.width = (100 * W.nests[1].hp) / W.nests[1].maxHp + '%';
    updateSummonBar();
    updateSel();
  }

  // ---------- Pause / end ----------
  function togglePause() {
    game.paused = !game.paused;
    $('screen-pause').classList.toggle('hidden', !game.paused);
  }
  $('btnResume').onclick = togglePause;
  $('btnRestart').onclick = () => { const t = game.tutorial, i = game.i; quitGame(); t ? startTutorial() : startLevel(i); };
  $('btnQuit').onclick = () => { WS.log('quit', { level: game.i + 1, t: Math.round(game.W.time) }); quitGame(); showLevels(); };
  function quitGame() { game = null; $('hud').classList.add('hidden'); $('tutbox').classList.add('hidden'); document.querySelectorAll('.pulse').forEach((e) => e.classList.remove('pulse')); hideAll(); }

  function endLevel(result) {
    if (game.ended) return;
    game.ended = true;
    const W = game.W, L = W.L, i = game.i;
    const win = result === 'win';
    document.querySelectorAll('.pulse').forEach((e) => e.classList.remove('pulse'));
    $('tutbox').classList.add('hidden');
    if (game.tutorial) { endTutorial(win); return; }
    for (const id of ['resStars', 'resStarRules', 'resStats', 'resRetry', 'resColony']) $(id).classList.remove('hidden');
    const nestPct = W.nests[0].hp / W.nests[0].maxHp;
    const rules = [
      ['Destroy the enemy nest', win],
      ['Keep your nest above ' + Math.round(C.stars.nestHpPctFor2 * 100) + '% HP', win && nestPct >= C.stars.nestHpPctFor2],
      ['Win in under ' + fmtT(L.par), win && W.time <= L.par],
    ];
    const stars = rules.filter((r) => r[1]).length;
    const before = totalStars(), unlockedBefore = unlockedUnits();
    if (win) {
      save.stars[i] = Math.max(save.stars[i] || 0, stars);
      save.best[i] = Math.min(save.best[i] || Infinity, Math.round(W.time));
      save.stats.won++;
    }
    persist();
    const gained = totalStars() - before;
    const newUnits = unlockedUnits().filter((k) => unlockedBefore.indexOf(k) < 0);
    WS.log('level_end', {
      level: i + 1, result, time: Math.round(W.time), stars, nestHpPct: Math.round(nestPct * 100),
      summoned: W.stats.summoned, lost: W.stats.lost, kills: W.stats.kills, dirtEarned: Math.round(W.stats.dirtEarned),
      commands: W.stats.commands, apm: Math.round((W.stats.commands / Math.max(1, W.time)) * 60), peakUnits: W.stats.peakUnits, avgFps: Math.round(game.fps), mounds: W.mounds.map((m) => m.owner),
    });
    WS.flushLog();
    win ? WS.sfx.win() : WS.sfx.lose();
    setTimeout(() => {
      if (!game) return;
      $('resTitle').textContent = win ? 'Victory! Level ' + (i + 1) + ' cleared' : 'Your nest fell…';
      $('resStars').innerHTML = [0, 1, 2].map((k) => '<span class="' + (k < stars ? '' : 'off') + '">★</span>').join('');
      $('resStarRules').innerHTML = rules.map((r) => '<li>' + (r[1] ? '✅ ' : '⬜ ') + r[0] + '</li>').join('');
      const lost = Object.values(W.stats.lost).reduce((a, b) => a + b, 0), sum = Object.values(W.stats.summoned).reduce((a, b) => a + b, 0);
      $('resStats').innerHTML = [['Time', fmtT(W.time)], ['Bugs squashed', W.stats.kills], ['Worms summoned', sum], ['Worms lost', lost], ['Dirt from kills', Math.round(W.stats.dirtEarned)], ['Biggest army', W.stats.peakUnits]].map((s) => '<div><small>' + s[0] + '</small><b>' + s[1] + '</b></div>').join('');
      const u = $('resUnlock');
      const msgs = [];
      if (gained > 0) msgs.push('+' + gained + ' upgrade point' + (gained > 1 ? 's' : '') + ' for the Colony');
      for (const k of newUnits) msgs.push('New worm unlocked: ' + C.units[k].name + '!');
      u.innerHTML = msgs.join('<br>');
      u.classList.toggle('hidden', !msgs.length);
      $('resNext').classList.toggle('hidden', !(win && i + 1 < C.levels.length));
      $('resNext').textContent = 'Next level';
      $('resNext').onclick = () => { quitGame(); showBrief(i + 1); };
      $('resRetry').onclick = () => { quitGame(); startLevel(i); };
      $('resColony').onclick = () => { quitGame(); showColony(); };
      $('resLevels').onclick = () => { quitGame(); showLevels(); };
      show('screen-results');
    }, 1200);
  }

  function endTutorial(win) {
    if (win) { save.tutDone = true; persist(); WS.sfx.win(); } else WS.sfx.lose();
    WS.log('tutorial_end', { result: win ? 'win' : 'lose', t: Math.round(game.W.time) });
    WS.flushLog();
    setTimeout(() => {
      if (!game) return;
      $('resTitle').textContent = win ? 'Training complete!' : 'Your nest fell. Try the last step again!';
      for (const id of ['resStars', 'resStarRules', 'resStats', 'resColony']) $(id).classList.add('hidden');
      $('resRetry').classList.toggle('hidden', win);
      const u = $('resUnlock');
      u.innerHTML = win ? 'You know every move. The Anthill is waiting.' : 'Tip: summon more worms before you attack the nest.';
      u.classList.remove('hidden');
      $('resNext').classList.toggle('hidden', !win);
      $('resNext').textContent = 'Start Level 1';
      $('resNext').onclick = () => { quitGame(); showBrief(0); };
      $('resRetry').onclick = () => { quitGame(); startTutorial(); };
      $('resLevels').onclick = () => { quitGame(); showLevels(); };
      show('screen-results');
    }, 1200);
  }

  // ---------- Screens ----------
  const screens = ['screen-title', 'screen-levels', 'screen-brief', 'screen-colony', 'screen-settings', 'screen-pause', 'screen-results'];
  let backTo = 'screen-title';
  function hideAll() { for (const s of screens) $(s).classList.add('hidden'); }
  function show(id) { if (id !== 'screen-pause') hideAll(); $(id).classList.remove('hidden'); }
  document.querySelectorAll('.back').forEach((b) => (b.onclick = () => {
    const s = b.closest('.screen').id;
    if (s === 'screen-brief') return showLevels();
    if (s === 'screen-colony' && backTo === 'screen-levels') return showLevels();
    showTitle();
  }));

  function showTitle() { updateBadge(); show('screen-title'); }
  function updateBadge() { const p = freePts(); $('ptsBadge').textContent = p > 0 ? '(' + p + ' points)' : ''; }

  function showLevels() {
    backTo = 'screen-levels';
    const box = $('worlds');
    box.innerHTML = '';
    $('starsTotal').textContent = '★ ' + totalStars() + ' / ' + C.levels.length * 3;
    let next = C.levels.findIndex((_, i) => !(save.stars[i] > 0));
    for (const wd of WS.WORLDS) {
      const sec = document.createElement('div');
      sec.className = 'world';
      sec.innerHTML = '<h3>' + wd.name + ' <small>' + WS.factionInfo(wd.faction).name + '</small></h3><div class="nodes"></div>';
      const nodes = sec.querySelector('.nodes');
      for (const i of wd.levels) {
        const L = C.levels[i], st = save.stars[i] || 0;
        const b = document.createElement('button');
        b.className = 'node' + (L.boss ? ' boss' : '') + (i === next ? ' next' : '');
        b.disabled = !levelOpen(i);
        b.innerHTML = '<span class="n">' + (i + 1) + '</span><span class="st">' + '★'.repeat(st) + '☆'.repeat(3 - st) + '</span>' + (L.boss ? '<small>BOSS</small>' : L.faction === 'mixed' ? '<small>FINAL</small>' : '');
        b.onclick = () => showBrief(i);
        nodes.appendChild(b);
      }
      box.appendChild(sec);
    }
    show('screen-levels');
  }

  function showBrief(i) {
    const L = C.levels[i], info = WS.factionInfo(L.faction), roster = WS.enemyRoster(L.faction);
    $('briefTitle').textContent = 'Level ' + (i + 1) + ' · ' + info.world + (L.boss ? ' · Boss' : '');
    $('briefTip').textContent = info.tip;
    const en = $('briefEnemies');
    en.innerHTML = '';
    for (const k in roster) {
      const d = roster[k];
      const el = document.createElement('div');
      el.className = 'enemy';
      el.innerHTML = '<canvas width="128" height="100"></canvas>' + d.name + '<small>' + (d.air ? 'flying · ' : '') + (d.armor ? 'armored · ' : '') + d.role + '</small>';
      WS.drawIcon(el.querySelector('canvas'), k, 1);
      en.appendChild(el);
    }
    const tier = C.ai.tiers[L.ai];
    const facts = [
      'Enemy commander: <b>' + tier.name + '</b>' + ['', ' (attacks in waves)', ' (waves, grabs mounds, defends)', ' (counters your army mix, hunts your Spitters)'][L.ai],
      'Dirt Mounds on the map: <b>' + L.mounds + '</b>',
      '3-star time: <b>' + fmtT(L.par) + '</b>' + (save.best[i] ? ' · your best: ' + fmtT(save.best[i]) : ''),
    ];
    if (L.boss) facts.unshift('Boss: <b>' + WS.bossInfo(L.faction).name + '</b> (3× nest HP and a special power)');
    if (L.ambush) facts.push('Watch out: spiders hide in ambush');
    $('briefFacts').innerHTML = facts.map((f) => '<li>' + f + '</li>').join('');
    $('briefStart').onclick = () => {
      startLevel(i);
    };
    show('screen-brief');
  }

  function showColony() {
    const pts = freePts();
    $('colonyPts').textContent = '★ ' + totalStars() + ' stars · ' + pts + ' point' + (pts === 1 ? '' : 's') + ' to spend';
    const box = $('upgrades');
    box.innerHTML = '';
    for (const u of C.upgrades.list) {
      const r = save.upgrades[u.id] || 0;
      const el = document.createElement('div');
      el.className = 'upg';
      el.innerHTML = '<div class="info"><b>' + u.name + '</b><small>' + u.desc + ' · now ' + (u.per > 0 ? '+' : '') + Math.round(u.per * r * 100) + '%</small></div><div class="pips">' + Array.from({ length: C.upgrades.ranks }, (_, k) => '<i class="' + (k < r ? 'on' : '') + '"></i>').join('') + '</div><button class="minus">−</button><button class="plus">+</button>';
      el.querySelector('.plus').disabled = pts <= 0 || r >= C.upgrades.ranks;
      el.querySelector('.minus').disabled = r <= 0;
      el.querySelector('.plus').onclick = () => { save.upgrades[u.id] = r + 1; persist(); showColony(); };
      el.querySelector('.minus').onclick = () => { save.upgrades[u.id] = r - 1; persist(); showColony(); };
      box.appendChild(el);
    }
    const ul = $('unlocks');
    ul.innerHTML = '';
    const have = unlockedUnits();
    for (const k of C.unitOrder) {
      const d = C.units[k], ok = have.indexOf(k) >= 0;
      const el = document.createElement('div');
      el.className = 'unl' + (ok ? '' : ' locked');
      el.innerHTML = '<canvas width="128" height="100"></canvas><b>' + d.name + '</b><small>' + d.desc + '</small><small>' + (ok ? d.cost + ' dirt · ×' + d.squad : '🔒 unlocks at ' + C.unlocks[k] + '★') + '</small>';
      WS.drawIcon(el.querySelector('canvas'), k, 0);
      ul.appendChild(el);
    }
    show('screen-colony');
  }
  $('btnRespec').onclick = () => { save.upgrades = {}; persist(); showColony(); };

  function showSettings() {
    $('setVol').value = save.settings.volume;
    $('setEdge').checked = save.settings.edgeScroll;
    show('screen-settings');
  }
  $('setVol').oninput = (e) => { save.settings.volume = +e.target.value; WS.sfx.setVolume(save.settings.volume); persist(); };
  $('setEdge').onchange = (e) => { save.settings.edgeScroll = e.target.checked; persist(); };
  let resetArm = 0;
  $('btnReset').onclick = () => {
    if (Date.now() - resetArm > 3000) { resetArm = Date.now(); $('btnReset').textContent = 'Click again to confirm'; return; }
    save = fresh(); persist(); $('btnReset').textContent = 'Reset all progress'; showTitle();
  };

  $('btnPlay').onclick = () => { WS.sfx.unlock(); WS.sfx.setVolume(save.settings.volume); backTo = 'screen-title'; save.tutDone ? showLevels() : startTutorial(); };
  $('btnTutorial').onclick = () => { WS.sfx.unlock(); startTutorial(); };
  $('btnColony').onclick = () => { backTo = 'screen-title'; showColony(); };
  $('btnSettings').onclick = showSettings;
  $('btnExport').onclick = () => WS.exportLog();
  $('ver').textContent = C.version;

  // ---------- Graphics watchdog ----------
  // Browsers can silently drop the contents of off-screen canvases (GPU memory pressure, driver reset,
  // tab switching). Then the ground and minimap vanish. Detect it and rebuild them.
  function canvasLost(c) {
    const x = c.getContext('2d');
    if (x.isContextLost && x.isContextLost()) return true;
    if (c._lost) return true;
    // Sample one pixel: the ground is never fully transparent.
    try { return x.getImageData((c.width / 3) | 0, (c.height / 3) | 0, 1, 1).data[3] === 0; } catch (e) { return false; }
  }
  function watchCanvas(c) {
    c.addEventListener('contextlost', () => (c._lost = true));
    c.addEventListener('contextrestored', () => (c._lost = true));
  }
  function rebuildGfx(reason) {
    const mini = $('minimap');
    game.ground = WS.buildGround(game.W);
    game.miniBg = WS.buildMiniBg(game.W, game.ground, mini.width, mini.height);
    watchCanvas(game.ground); watchCanvas(game.miniBg);
    WS.log('gfx_rebuild', { reason, level: game.i + 1, t: Math.round(game.W.time) });
  }
  function gfxWatchdog(dt) {
    if (!game.ground._watched) { watchCanvas(game.ground); watchCanvas(game.miniBg); game.ground._watched = true; }
    game.gfxCheckT -= dt;
    if (game.gfxCheckT > 0) return;
    game.gfxCheckT = 2;
    if (canvasLost(game.ground) || canvasLost(game.miniBg)) rebuildGfx('lost');
  }
  cv.addEventListener('contextrestored', () => { if (game) rebuildGfx('restored'); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && game) game.gfxCheckT = 0; });

  // ---------- Loop ----------
  const STEP = 1 / C.simHz;
  let last = performance.now(), fpsAcc = 0, fpsN = 0, dbgT = 0;
  function frame(ts) {
    const dt = Math.min(0.25, (ts - last) / 1000);
    last = ts;
    if (game) {
      const W = game.W;
      updateCamera(dt);
      if (!game.paused && !game.ended) {
        game.acc += dt;
        let n = 0;
        const t0 = performance.now();
        while (game.acc >= STEP && n < C.maxTicksPerFrame) { game.ai.update(STEP); W.tick(STEP); game.acc -= STEP; n++; }
        if (n === C.maxTicksPerFrame) game.acc = 0;
        if (n) game.simMs = game.simMs * 0.9 + ((performance.now() - t0) / n) * 0.1;
        handleEvents();
      }
      if (game) {
        // hover
        const w = toWorld(mouse.x, mouse.y);
        game.hover = mouse.inside ? pickUnit(w.x, w.y) : null;
        if (!mode) cv.style.cursor = game.hover && game.hover.team === 1 && game.sel.length ? 'crosshair' : 'default';
        for (const m of game.markers) m.t += dt;
        game.markers = game.markers.filter((m) => m.t < 0.6);
        WS.drawWorld(g, W, game.cam, view, game.paused ? 1 : game.acc / STEP, ts / 1000, { ground: game.ground, flag: game.flag, markers: game.markers, box: game.box, hover: game.hover, debug: DEBUG, showRally: game.showRally || mode === 'rally' });
        WS.drawMinimap(mm.getContext('2d'), W, game.miniBg, game.cam, view);
        updateHud();
        updateTutorial();
        gfxWatchdog(dt);
        fpsAcc += dt; fpsN++;
        if (fpsAcc >= 0.5) { game.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
        if (DEBUG && (dbgT += dt) > 0.25) {
          dbgT = 0;
          $('debug').textContent = 'fps ' + game.fps.toFixed(0) + '   sim ' + game.simMs.toFixed(2) + ' ms/tick\nunits ' + W.pop[0] + ' vs ' + W.pop[1] + '   projectiles ' + W.projectiles.length + '\ndirt ' + W.dirt.map((d) => Math.round(d)).join(' / ') + '   income ' + W.income.map((d) => d.toFixed(1)).join(' / ') + '\nbot ' + game.ai.tier.name + ' · ' + game.ai.state + ' · waves ' + game.ai.wavesSent + '\nflow fields built ' + W.grid.stats.built + '   zoom ' + game.cam.zoom.toFixed(2) + '\n[K] +1000 dirt   [F2] almost win';
        }
      }
    }
    requestAnimationFrame(frame);
  }

  // ---------- Boot ----------
  resize();
  if (DEBUG) $('debug').classList.remove('hidden');
  $('btnMute').style.opacity = save.settings.muted ? 0.4 : 1;
  WS.log('session_start', { version: C.version, stars: totalStars(), w: view.w, h: view.h });
  if (STRESS) startLevel(8);
  else if (params.has('tutorial')) startTutorial();
  else if (params.has('level')) startLevel(Math.max(0, Math.min(C.levels.length - 1, +params.get('level') - 1)));
  else showTitle();
  requestAnimationFrame(frame);
  WS._debug = { get game() { return game; }, save: () => save, startLevel, startTutorial, showLevels, showColony, view };
})();
