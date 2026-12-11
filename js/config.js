// Worm Swarm: every balance constant lives here. Tune from playtest data, not in code.
(function (G) {
  const WS = (G.WS = G.WS || {});

  WS.CONFIG = {
    version: '0.1.0',
    simHz: 30,
    maxTicksPerFrame: 5,
    popCap: 400,
    enemyPopCap: 400,

    world: {
      sizes: { S: [3600, 2400], M: [4200, 2800], L: [4800, 3200] },
      gridCell: 40,     // obstacle grid for flow-field pathing
      hashCell: 64,     // spatial hash for neighbour queries
      nestInset: 480,   // nest distance from the map corner
      groundScale: 0.5, // ground texture resolution
    },

    camera: { edgePx: 18, panSpeed: 1100, zoomMin: 0.5, zoomMax: 1.5, zoomStep: 0.1, margin: 120 },

    economy: {
      startDirt: 150,
      baseIncome: 6,       // dirt per second
      moundIncome: 3,      // extra dirt per second per held Dirt Mound
      moundCaptureSec: 3,
      moundRadius: 95,
      killRewardPct: 0.3,  // of the killed unit's cost (cost / squad)
    },

    nest: {
      hp: 2000,
      radius: 70,
      attackDmg: 8,
      attackCooldown: 1.0,
      attackRange: 170,
      homeRadius: 240,     // own units near their nest regenerate
      homeRegen: 4,        // hp per second
    },

    combat: {
      aggroRadius: 180,
      retargetSec: 0.35,
      meleeReach: 4,
      chaseDirectDist: 260, // closer than this, chase straight; farther, use the flow field
      projectileSpeed: 430,
      stunSec: 1.2,
      tunnelPopRadius: 60,
      tunnelPopCooldown: 6,
      tauntWeight: 0.35,    // lower = enemies prefer taunting units more
      focusWeight: 0.5,     // tier-3 bots prefer ranged/support targets
      webSlow: 0.5,
      webRadius: 70,
      webLifeSec: 12,
      healTick: 0.5,
      separation: 0.5,
    },

    // Player worms. squad = units per summon. range 0 = melee.
    units: {
      wriggler: { name: 'Wriggler', key: 1, role: 'light',  cost: 30,  squad: 8, hp: 20,  dmg: 4,  range: 0,   cd: 0.8, speed: 95,  r: 6,  cooldown: 1.0, desc: 'Cheap melee swarm' },
      spitter:  { name: 'Spitter',  key: 2, role: 'ranged', cost: 60,  squad: 5, hp: 16,  dmg: 8,  range: 140, cd: 1.1, speed: 80,  r: 6,  cooldown: 1.5, ranged: true, desc: 'Acid spit. Only ranged units hit flyers' },
      tunneler: { name: 'Tunneler', key: 3, role: 'light',  cost: 90,  squad: 3, hp: 40,  dmg: 14, range: 0,   cd: 1.0, speed: 120, r: 8,  cooldown: 3.0, burrow: true, desc: 'Moves underground, pops up and stuns' },
      bulwark:  { name: 'Bulwark',  key: 4, role: 'heavy',  cost: 120, squad: 1, hp: 320, dmg: 14, range: 0,   cd: 1.2, speed: 60,  r: 15, cooldown: 4.0, taunt: true, desc: 'Armored tank, bugs attack it first' },
      queen:    { name: 'Grub Queen', key: 5, role: 'support', cost: 200, squad: 1, hp: 150, dmg: 0, range: 0, cd: 1, speed: 50, r: 16, cooldown: 8.0, heal: 4, healRadius: 120, spawnEvery: 6, spawnType: 'wriggler', desc: 'Heals worms near her, births Wrigglers' },
    },
    unitOrder: ['wriggler', 'spitter', 'tunneler', 'bulwark', 'queen'],
    unlocks: { tunneler: 3, bulwark: 9, queen: 18 }, // total stars needed

    // Enemy factions. weight = how often the bot buys it.
    factions: {
      ants: {
        name: 'Ants', world: 'Anthill', tip: 'Ants come in huge numbers. Spitters behind a wall of Wrigglers shred them.',
        units: {
          worker:  { name: 'Worker Ant', role: 'light',  cost: 25,  squad: 8, hp: 16,  dmg: 3,  range: 0,   cd: 0.8, speed: 100, r: 5,  weight: 4 },
          acid:    { name: 'Acid Ant',   role: 'ranged', cost: 55,  squad: 4, hp: 14,  dmg: 6,  range: 130, cd: 1.2, speed: 85,  r: 6,  weight: 2, ranged: true },
          soldier: { name: 'Soldier Ant', role: 'heavy', cost: 100, squad: 2, hp: 90,  dmg: 9,  range: 0,   cd: 1.0, speed: 80,  r: 9,  weight: 1 },
        },
      },
      spiders: {
        name: 'Spiders', world: 'Web Hollow', tip: 'Spiders hide in ambush and spin webs that slow worms. Tunnelers move under webs.',
        units: {
          jumper: { name: 'Jumper',  role: 'light',  cost: 35,  squad: 4, hp: 22,  dmg: 6,  range: 0,   cd: 0.9, speed: 130, r: 6,  weight: 3 },
          weaver: { name: 'Weaver',  role: 'ranged', cost: 70,  squad: 2, hp: 30,  dmg: 5,  range: 150, cd: 1.4, speed: 75,  r: 8,  weight: 2, ranged: true, webEvery: 8 },
          widow:  { name: 'Widow',   role: 'heavy',  cost: 140, squad: 1, hp: 200, dmg: 16, range: 0,   cd: 1.1, speed: 70,  r: 14, weight: 1 },
        },
      },
      beetles: {
        name: 'Beetles', world: 'Shell Ridge', tip: 'Beetle shells block bites (half melee damage). Bring Spitters.',
        units: {
          mite:       { name: 'Mite',        role: 'light',  cost: 25,  squad: 6, hp: 18,  dmg: 3,  range: 0,   cd: 0.7, speed: 90, r: 5,  weight: 3, armor: 0.3 },
          bombardier: { name: 'Bombardier',  role: 'ranged', cost: 80,  squad: 2, hp: 40,  dmg: 10, range: 130, cd: 2.0, speed: 65, r: 9,  weight: 2, armor: 0.5, ranged: true, splash: 40 },
          rhino:      { name: 'Rhino Beetle', role: 'heavy', cost: 150, squad: 1, hp: 260, dmg: 18, range: 0,   cd: 1.3, speed: 55, r: 16, weight: 1, armor: 0.5 },
        },
      },
      wasps: {
        name: 'Wasps', world: 'Hive Peak', tip: 'Wasps fly over rocks and only ranged units can hit them. Mass Spitters, protect them with Bulwarks.',
        units: {
          drone:   { name: 'Drone',      role: 'light',  cost: 35,  squad: 4, hp: 18,  dmg: 5,  range: 0,   cd: 0.9, speed: 120, r: 6,  weight: 3, air: true },
          stinger: { name: 'Stinger',    role: 'ranged', cost: 70,  squad: 3, hp: 22,  dmg: 7,  range: 120, cd: 1.2, speed: 105, r: 7,  weight: 2, air: true, ranged: true },
          guard:   { name: 'Hive Guard', role: 'heavy',  cost: 120, squad: 1, hp: 220, dmg: 14, range: 0,   cd: 1.2, speed: 60,  r: 14, weight: 1 },
        },
      },
    },

    // Bot behaviour tiers.
    ai: {
      graceSec: 20,     // bots don't attack in the first seconds
      buyEverySec: 0.5,
      tiers: [
        { name: 'Spammer',   waves: false, mounds: 0, defend: false, retreatHpPct: 0,   counter: false, focus: false },
        { name: 'Waver',     waves: true,  mounds: 1, defend: false, retreatHpPct: 0,   counter: false, focus: false },
        { name: 'Tactician', waves: true,  mounds: 2, defend: true,  retreatHpPct: 0.3, counter: false, focus: false },
        { name: 'Counter',   waves: true,  mounds: 3, defend: true,  retreatHpPct: 0.3, counter: true,  focus: true, counterEverySec: 15 },
      ],
      defendRadius: 800,
      moundSquad: 6,
    },

    // Boss nest specials (last level of each world).
    bosses: {
      ants:    { name: 'Ant Queen Mound',    hpMult: 3, every: 20, spawn: ['worker', 6] },
      spiders: { name: 'Spider Matriarch Den', hpMult: 3, every: 20, web: true },
      beetles: { name: 'Beetle Fortress',   hpMult: 3, armor: 0.5, dmgMult: 3 },
      wasps:   { name: 'Royal Hive',        hpMult: 3, every: 15, spawn: ['drone', 3] },
    },

    // 15 levels. Multipliers apply to the enemy only.
    levels: [
      { faction: 'ants',    size: 'S', ai: 0, startDirt: 60,  income: 0.55, hp: 0.90, dmg: 0.90, wave: 0,  minWave: 0,  nestHp: 1500, mounds: 1, par: 240 },
      { faction: 'ants',    size: 'S', ai: 0, startDirt: 100, income: 0.65, hp: 0.95, dmg: 0.95, wave: 0,  minWave: 0,  nestHp: 1800, mounds: 2, par: 270 },
      { faction: 'ants',    size: 'S', ai: 1, startDirt: 120, income: 0.75, hp: 1.00, dmg: 1.00, wave: 45, minWave: 14, nestHp: 2000, mounds: 2, par: 300 },
      { faction: 'ants',    size: 'S', ai: 1, startDirt: 150, income: 0.85, hp: 1.05, dmg: 1.00, wave: 40, minWave: 16, nestHp: 2000, mounds: 3, par: 360, boss: true },
      { faction: 'spiders', size: 'M', ai: 1, startDirt: 150, income: 0.85, hp: 1.05, dmg: 1.05, wave: 40, minWave: 10, nestHp: 2200, mounds: 2, par: 330, webs: 4, ambush: 2 },
      { faction: 'spiders', size: 'M', ai: 1, startDirt: 160, income: 0.90, hp: 1.10, dmg: 1.05, wave: 38, minWave: 12, nestHp: 2400, mounds: 2, par: 360, webs: 6, ambush: 3 },
      { faction: 'spiders', size: 'M', ai: 2, startDirt: 180, income: 0.95, hp: 1.10, dmg: 1.10, wave: 36, minWave: 12, nestHp: 2600, mounds: 3, par: 390, webs: 6, ambush: 3 },
      { faction: 'spiders', size: 'M', ai: 2, startDirt: 200, income: 1.00, hp: 1.15, dmg: 1.10, wave: 35, minWave: 14, nestHp: 2400, mounds: 3, par: 420, webs: 8, ambush: 4, boss: true },
      { faction: 'beetles', size: 'L', ai: 2, startDirt: 200, income: 1.00, hp: 1.15, dmg: 1.15, wave: 36, minWave: 10, nestHp: 2800, mounds: 2, par: 420 },
      { faction: 'beetles', size: 'L', ai: 2, startDirt: 220, income: 1.05, hp: 1.20, dmg: 1.15, wave: 34, minWave: 12, nestHp: 3000, mounds: 3, par: 450 },
      { faction: 'beetles', size: 'L', ai: 2, startDirt: 240, income: 1.10, hp: 1.25, dmg: 1.20, wave: 32, minWave: 12, nestHp: 3200, mounds: 3, par: 450 },
      { faction: 'beetles', size: 'L', ai: 3, startDirt: 260, income: 1.15, hp: 1.30, dmg: 1.20, wave: 32, minWave: 14, nestHp: 2600, mounds: 3, par: 480, boss: true },
      { faction: 'wasps',   size: 'L', ai: 3, startDirt: 260, income: 1.20, hp: 1.30, dmg: 1.25, wave: 32, minWave: 12, nestHp: 3200, mounds: 3, par: 480 },
      { faction: 'wasps',   size: 'L', ai: 3, startDirt: 280, income: 1.25, hp: 1.35, dmg: 1.30, wave: 30, minWave: 14, nestHp: 3400, mounds: 3, par: 510 },
      { faction: 'mixed',   size: 'L', ai: 3, startDirt: 300, income: 1.30, hp: 1.40, dmg: 1.30, wave: 30, minWave: 16, nestHp: 2600, mounds: 3, par: 540, boss: true, webs: 4 },
    ],

    stars: { nestHpPctFor2: 0.5 },

    // Colony upgrades: 1 point per star earned, 5 ranks each, free respec.
    upgrades: {
      ranks: 5,
      list: [
        { id: 'hp',     name: 'Thicker Skin',   per: 0.06,  desc: '+6% worm HP per rank' },
        { id: 'dmg',    name: 'Sharper Jaws',   per: 0.06,  desc: '+6% worm damage per rank' },
        { id: 'income', name: 'Rich Soil',      per: 0.08,  desc: '+8% dirt income per rank' },
        { id: 'cost',   name: 'Fast Burrows',   per: -0.08, desc: '-8% summon cost per rank' },
        { id: 'nest',   name: 'Fortified Nest', per: 0.15,  desc: '+15% nest HP per rank' },
      ],
    },

    fx: { maxSplats: 260, maxFloats: 50, maxParticles: 400 },
    analyticsCap: 5000,
  };
})(typeof window !== 'undefined' ? window : globalThis);
