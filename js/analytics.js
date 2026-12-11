// Worm Swarm: playtest event log (localStorage), exported as JSON from the title screen.
(function (G) {
  const WS = (G.WS = G.WS || {});
  const KEY = 'wormswarm.log.v1';
  let log = [];
  try { log = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { log = []; }
  let dirty = false;
  const session = Date.now().toString(36);
  WS.log = function (type, data) {
    log.push(Object.assign({ type, at: new Date().toISOString(), session }, data || {}));
    const cap = WS.CONFIG.analyticsCap;
    if (log.length > cap) log.splice(0, log.length - cap);
    dirty = true;
  };
  WS.flushLog = function () { if (!dirty) return; dirty = false; try { localStorage.setItem(KEY, JSON.stringify(log)); } catch (e) {} };
  setInterval(WS.flushLog, 5000);
  window.addEventListener('beforeunload', WS.flushLog);
  WS.exportLog = function () {
    WS.flushLog();
    const blob = new Blob([JSON.stringify({ game: 'Worm Swarm', version: WS.CONFIG.version, exported: new Date().toISOString(), events: log }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'worm-swarm-playtest-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
  };
  WS.logCount = () => log.length;
})(window);
