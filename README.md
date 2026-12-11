# Worm Swarm

A live, mouse-driven strategy game by **OYO Studios**. Summon hundreds of worms, command them across a big map and crush the bug kingdoms (ants, spiders, beetles, wasps) one level at a time.

**Play:** https://orman945.github.io/Worm-Swarm/ (desktop browser, mouse + keyboard)

## Controls
| Input | Action |
|---|---|
| Left-drag | Box-select worms (Shift adds) |
| Left-click / double-click | Select one worm / all of that type on screen |
| Right-click ground | Move |
| Right-click enemy or nest | Attack it |
| Ctrl + right-click, or *Attack-move* button | Move and fight everything on the way |
| 1–5 or the cards | Summon worms (costs dirt) |
| Mouse at screen edge, WASD / arrows, wheel, minimap | Camera (Space = jump to your nest) |
| Esc / P, M | Pause, mute |

Right-click on the minimap sends the selected worms there.

## Game
- 5 worms: Wriggler (swarm), Spitter (ranged, hits flyers), Tunneler (moves underground, stuns), Bulwark (tank), Grub Queen (heals, births Wrigglers). The last three unlock at 3 / 9 / 18 stars.
- 15 levels in 4 worlds; a boss nest ends each world. Bots come in 4 tiers (Spammer, Waver, Tactician, Counter).
- Capture Dirt Mounds for extra income. Stars: win, keep your nest above 50%, beat the par time.
- Colony: 1 upgrade point per star, 5 upgrades × 5 ranks, free reset.

## Run locally
No build step. Serve the folder and open `index.html`:
```
python3 -m http.server 8000
```
First-time players get an interactive 16-step training battle (replay it from Settings).

Dev flags: `?tutorial=1`, `?debug=1` (fps/sim overlay, K = +1000 dirt, F2 = nearly kill the enemy nest), `?stress=1` (400 vs 200 units), `?level=N`, `?unlockall=1`.

Balance check without a browser (bot plays every level): `node tools/sim.js [runs] [playerTier] [stars]` (set `UP=1` to give the bot Colony upgrades).

## Files
`js/config.js` every balance constant · `js/levels.js` level maps · `js/world.js` simulation (spatial hash, flow-field pathing, combat) · `js/ai.js` bots · `js/render.js` drawing · `js/main.js` screens, input, camera, HUD · `js/audio.js` synthesized SFX · `js/analytics.js` playtest log (export from the title screen).

## Assets
v0.1 uses only shapes drawn in code and synthesized sounds, so there are no third-party assets yet. Real sprites (M8) and sounds (M9) will be listed in `assets/CREDITS.md` with their licenses.
