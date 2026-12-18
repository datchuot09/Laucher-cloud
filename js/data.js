/* ===== INFINITE PIXEL — DATA / CONFIG (all tunable game data lives here) ===== */
window.IP = window.IP || {};
(function (IP) {
  IP.CFG = {
    version: 1,
    saveKey: 'infinite_pixel_save_v1',
    W: 960, H: 540,
    gacha: {
      cost1: 170, cost10: 17000,
      rates: { N: 50, R: 30, SR: 15, SSR: 4, UR: 1 }, // must total 100
      charChance: 0.42,            // chance that a pull is a character (else item)
      softPityStart: 40,           // pulls without SSR+ before rates ramp up
      softPityBoost: 1.5,          // extra % SSR+ weight per pull past softPityStart
      hardPity: 90,                // guaranteed SSR+ on this pull
      tenGuarantee: 'SR',          // x10 guarantees at least this rarity
      historyMax: 120
    },
    start: { gems: 20000, level: 1 },
    battle: { maxAlive: 6, spawnGap: 0.9, healOnClear: 0.4, heroX: 170, groundY: 400 },
    maxCharLevel: 100, starCap: 5, shardsPerStar: 10
  };

  IP.RAR = [
    { id: 'N',   name: 'Normal',           color: '#a3a8b0', stat: 1,   eff: 0.5 },
    { id: 'R',   name: 'Rare',             color: '#4c9dff', stat: 1.5, eff: 1 },
    { id: 'SR',  name: 'Super Rare',       color: '#b46cff', stat: 2.3, eff: 1.5 },
    { id: 'SSR', name: 'Super Super Rare', color: '#ffc93c', stat: 3.6, eff: 2.2 },
    { id: 'UR',  name: 'Ultra Rare',       color: '#ff3b4e', stat: 6,   eff: 3.5 }
  ];
  IP.RIDX = { N: 0, R: 1, SR: 2, SSR: 3, UR: 4 };

  IP.ELEMENTS = {
    Fire:  { color: '#ff6a2b', beats: 'Wind',  proc: 'Burn' },
    Water: { color: '#38b6ff', beats: 'Fire',  proc: 'Chill' },
    Earth: { color: '#a8803f', beats: 'Water', proc: 'Stun' },
    Wind:  { color: '#6ee7b7', beats: 'Earth', proc: 'Gale' },
    Light: { color: '#fff3a0', beats: 'Dark',  proc: 'Bless' },
    Dark:  { color: '#a05cff', beats: 'Light', proc: 'Curse' }
  };
  IP.ROLES = {
    Warrior:  { atk: 1.0,  def: 1.0, hp: 1.0, crit: 5,  range: 'melee' },
    Mage:     { atk: 1.3,  def: 0.6, hp: 0.8, crit: 8,  range: 'ranged' },
    Archer:   { atk: 1.15, def: 0.7, hp: 0.85, crit: 12, range: 'ranged' },
    Assassin: { atk: 1.25, def: 0.6, hp: 0.8, crit: 20, range: 'melee' },
    Tank:     { atk: 0.7,  def: 1.5, hp: 1.5, crit: 3,  range: 'melee' },
    Healer:   { atk: 0.8,  def: 0.9, hp: 1.1, crit: 5,  range: 'ranged' }
  };
  IP.RAR_BASE = { atk: 20, def: 5, hp: 160 };

  /* look: skin, hair color, hairStyle(0-4), armor, trim, boots, cape(null), helm(null|knight|hood|crown|horns), weapon, extra(null|halo|wings|both) */
  var C = function (id, name, rar, el, role, look, skill, passive, lore) {
    return { id: id, name: name, rar: rar, el: el, role: role, look: look, skill: skill, passive: passive, lore: lore };
  };
  IP.CHARS = [
    C('squire', 'Rookie Squire', 'N', 'Earth', 'Warrior',
      { skin: '#f0c090', hair: '#6b4423', hs: 0, armor: '#8a8f99', trim: '#c9a24a', boots: '#5a3b20', cape: null, helm: null, weapon: 'sword' },
      { name: 'Power Strike', type: 'burst', mult: 2.2, cd: 6, desc: 'A heavy blow for 220% damage.' },
      { name: 'Grit', desc: '+5% Max HP', stat: { hpP: 0.05 } }, 'A farm boy who dreams of glory.'),
    C('farmarcher', 'Village Archer', 'N', 'Wind', 'Archer',
      { skin: '#f0c090', hair: '#c88a3a', hs: 3, armor: '#5d8a4a', trim: '#e8d9a0', boots: '#5a3b20', cape: null, helm: null, weapon: 'bow' },
      { name: 'Double Shot', type: 'multi', hits: 2, mult: 1.3, cd: 6, desc: 'Fires two arrows at 130% each.' },
      { name: 'Steady Hands', desc: '+3% Crit Rate', stat: { crit: 3 } }, 'Hunts rabbits and the occasional goblin.'),
    C('embermage', 'Ember Mage', 'R', 'Fire', 'Mage',
      { skin: '#f0c090', hair: '#d9442a', hs: 2, armor: '#a02a2a', trim: '#ffb347', boots: '#3a2020', cape: '#701c1c', helm: null, weapon: 'staff' },
      { name: 'Fireball', type: 'burst', mult: 2.7, cd: 7, desc: 'Hurls a fireball for 270% damage.' },
      { name: 'Kindled Soul', desc: '+6% ATK', stat: { atkP: 0.06 } }, 'Her cinders never go out.'),
    C('tidecleric', 'Tide Cleric', 'R', 'Water', 'Healer',
      { skin: '#e9b98c', hair: '#e8f0ff', hs: 1, armor: '#2f6fb0', trim: '#e8f6ff', boots: '#274a70', cape: null, helm: 'hood', weapon: 'staff' },
      { name: 'Healing Tide', type: 'burst', mult: 1.3, heal: 0.3, cd: 8, desc: 'Deals 130% damage and heals 30% max HP.' },
      { name: 'Ocean Blessing', desc: '+8% Max HP', stat: { hpP: 0.08 } }, 'Sings to the waves for protection.'),
    C('ironguard', 'Iron Guard', 'R', 'Earth', 'Tank',
      { skin: '#d9a679', hair: '#444444', hs: 0, armor: '#6b7684', trim: '#b0b8c4', boots: '#3a3f48', cape: null, helm: 'knight', weapon: 'sword' },
      { name: 'Shield Bash', type: 'burst', mult: 2.0, cd: 7, status: 'stun', desc: '200% damage and stuns the target.' },
      { name: 'Bulwark', desc: '+12% DEF', stat: { defP: 0.12 } }, 'The wall that never crumbles.'),
    C('shadowblade', 'Shadow Blade', 'SR', 'Dark', 'Assassin',
      { skin: '#d9b18c', hair: '#1c1030', hs: 4, armor: '#2a2440', trim: '#a05cff', boots: '#1a1626', cape: '#3b2a66', helm: 'hood', weapon: 'dagger' },
      { name: 'Shadow Flurry', type: 'multi', hits: 5, mult: 0.8, cd: 7, desc: 'Five rapid slashes at 80% each.' },
      { name: 'Night Hunter', desc: '+8% Crit, +20% Crit DMG', stat: { crit: 8, critDmg: 0.2 } }, 'Nobody has seen his face twice.'),
    C('stormranger', 'Storm Ranger', 'SR', 'Wind', 'Archer',
      { skin: '#e9c49a', hair: '#2f9e7a', hs: 3, armor: '#2c7a5a', trim: '#b8ffe0', boots: '#2a4a3a', cape: '#1f5a44', helm: null, weapon: 'bow' },
      { name: 'Arrow Storm', type: 'aoe', mult: 1.7, cd: 8, desc: 'Rains arrows on all enemies for 170%.' },
      { name: 'Tempest Eye', desc: '+8% ATK, +4% Crit', stat: { atkP: 0.08, crit: 4 } }, 'Rides the lightning between peaks.'),
    C('frostwitch', 'Frost Witch', 'SR', 'Water', 'Mage',
      { skin: '#f4dcc4', hair: '#bfe8ff', hs: 1, armor: '#3a5fa0', trim: '#e0f6ff', boots: '#2a3f70', cape: '#2a4a8a', helm: 'crown', weapon: 'staff' },
      { name: 'Blizzard', type: 'aoe', mult: 1.9, cd: 8, status: 'slow', desc: '190% to all enemies and chills them.' },
      { name: 'Permafrost', desc: '+10% Skill Haste', stat: { cdr: 0.1 } }, 'Winter follows in her footsteps.'),
    C('dawnpaladin', 'Dawn Paladin', 'SSR', 'Light', 'Tank',
      { skin: '#f0c898', hair: '#ffe27a', hs: 0, armor: '#e8e2c8', trim: '#ffc93c', boots: '#b8a050', cape: '#c23b3b', helm: 'knight', weapon: 'greatsword', extra: 'halo' },
      { name: 'Holy Judgement', type: 'burst', mult: 3.4, heal: 0.15, cd: 8, desc: '340% damage and heals 15% max HP.' },
      { name: 'Radiant Aegis', desc: '+15% DEF, +10% Max HP', stat: { defP: 0.15, hpP: 0.1 } }, 'Sworn to hold back the endless night.'),
    C('infernoknight', 'Inferno Knight', 'SSR', 'Fire', 'Warrior',
      { skin: '#d9a679', hair: '#ff6a2b', hs: 2, armor: '#4a1a1a', trim: '#ff8a2b', boots: '#2a1010', cape: '#8a1a1a', helm: 'horns', weapon: 'greatsword' },
      { name: 'Inferno Slash', type: 'aoe', mult: 2.5, cd: 8, desc: 'A blazing wave hits all for 250%.' },
      { name: 'Burning Resolve', desc: '+15% ATK', stat: { atkP: 0.15 } }, 'Forged in a volcano, tempered by loss.'),
    C('voidsorcerer', 'Void Sorcerer', 'SSR', 'Dark', 'Mage',
      { skin: '#cbb6e0', hair: '#7a3cff', hs: 4, armor: '#1c0f3a', trim: '#c084ff', boots: '#120a26', cape: '#3a1a7a', helm: 'hood', weapon: 'staff', extra: 'halo' },
      { name: 'Void Collapse', type: 'burst', mult: 4.4, cd: 9, desc: 'Collapses space for 440% damage.' },
      { name: 'Abyssal Insight', desc: '+35% Crit DMG', stat: { critDmg: 0.35 } }, 'Whispers with things between stars.'),
    C('valkyrie', 'Celestial Valkyrie', 'UR', 'Light', 'Warrior',
      { skin: '#ffe0c0', hair: '#fff6c8', hs: 3, armor: '#f4f0ff', trim: '#ffd23c', boots: '#d8c070', cape: '#7ad7ff', helm: 'crown', weapon: 'sword', extra: 'both' },
      { name: 'Divine Descent', type: 'aoe', mult: 4.2, heal: 0.2, cd: 9, desc: '420% to all enemies and heals 20% HP.' },
      { name: 'Heaven\'s Favor', desc: '+20% ATK, +15% HP, +30% Crit DMG', stat: { atkP: 0.2, hpP: 0.15, critDmg: 0.3 } }, 'Descended when the sky first burned.'),
    C('dragonempress', 'Dragon Empress', 'UR', 'Fire', 'Mage',
      { skin: '#f0c8a8', hair: '#ff2f4a', hs: 1, armor: '#7a0f2a', trim: '#ffcf3c', boots: '#3a0a18', cape: '#b3122e', helm: 'horns', weapon: 'staff', extra: 'wings' },
      { name: 'Dragon Cataclysm', type: 'aoe', mult: 4.8, cd: 9, status: 'burn', desc: '480% fire to all and sets them ablaze.' },
      { name: 'Imperial Hoard', desc: '+25% ATK, +20% Gems', stat: { atkP: 0.25, gemP: 0.2 } }, 'Ruler of ash and gold.'),
    C('chronoreaper', 'Chrono Reaper', 'UR', 'Dark', 'Assassin',
      { skin: '#c9d0e8', hair: '#e8ecff', hs: 2, armor: '#10122a', trim: '#38e0ff', boots: '#0a0c1e', cape: '#1a2a5a', helm: 'hood', weapon: 'dagger', extra: 'halo' },
      { name: 'Time Rend', type: 'multi', hits: 8, mult: 1.0, cd: 9, desc: 'Eight time-slashes at 100% each.' },
      { name: 'Borrowed Time', desc: '+15% Crit, +8% Lifesteal', stat: { crit: 15, lifesteal: 0.08 } }, 'Collects the minutes you never used.')
  ];
  IP.CHAR = {}; IP.CHARS.forEach(function (c) { IP.CHAR[c.id] = c; });

  /* ---------- ITEMS ---------- */
  IP.ITEM_TYPES = {
    sword:      { name: 'Sword',       slot: 'weapon',   stats: { atk: 10 }, eff: ['lifesteal', 0.01], flavor: 'A dependable blade.' },
    greatsword: { name: 'Great Sword', slot: 'weapon',   stats: { atk: 15, hp: 20 }, eff: ['critDmg', 0.06], flavor: 'Heavy enough to split rocks.' },
    bow:        { name: 'Bow',         slot: 'weapon',   stats: { atk: 9, crit: 2 }, eff: ['crit', 1.5], flavor: 'Strung with patience.' },
    staff:      { name: 'Staff',       slot: 'weapon',   stats: { atk: 11 }, eff: ['cdr', 0.015], flavor: 'Hums with latent magic.' },
    dagger:     { name: 'Dagger',      slot: 'weapon',   stats: { atk: 7, crit: 4 }, eff: ['critDmg', 0.08], flavor: 'Quick and quiet.' },
    shield:     { name: 'Shield',      slot: 'offhand',  stats: { def: 6, hp: 40 }, eff: ['thorns', 0.03], flavor: 'Blocks more than blows.' },
    orb:        { name: 'Magic Orb',   slot: 'offhand',  stats: { atk: 6, crit: 2 }, eff: ['atkP', 0.02], flavor: 'A fragment of pure mana.' },
    helmet:     { name: 'Helmet',      slot: 'head',     stats: { def: 4, hp: 50 }, eff: ['hpP', 0.02], flavor: 'Protects the thinking part.' },
    armor:      { name: 'Armor',       slot: 'body',     stats: { def: 8, hp: 80 }, eff: ['defP', 0.02], flavor: 'Seen many battles.' },
    ring:       { name: 'Ring',        slot: 'ring',     stats: { atk: 4, crit: 3 }, eff: ['gemP', 0.03], flavor: 'Shines when coins are near.' },
    necklace:   { name: 'Necklace',    slot: 'neck',     stats: { hp: 70, def: 2 }, eff: ['cdr', 0.01], flavor: 'Warm against the skin.' },
    artifact:   { name: 'Artifact',    slot: 'artifact', stats: { atk: 5, def: 3, hp: 40 }, eff: ['allP', 0.015], flavor: 'Relic of a forgotten age.' }
  };
  IP.SLOTS = [
    ['weapon', 'Weapon'], ['offhand', 'Off-hand'], ['head', 'Helmet'], ['body', 'Armor'],
    ['ring', 'Ring'], ['neck', 'Necklace'], ['artifact', 'Artifact']
  ];
  IP.STAT_LABEL = {
    atk: 'ATK', def: 'DEF', hp: 'HP', crit: 'Crit %', critDmg: 'Crit DMG', lifesteal: 'Lifesteal', cdr: 'Skill Haste',
    gemP: 'Gem Bonus', thorns: 'Thorns', atkP: 'ATK %', defP: 'DEF %', hpP: 'HP %', allP: 'All Stats %'
  };
  var NAMES = {
    sword: ['Rusty Sword', 'Iron Blade', 'Moonsteel Saber', 'Dragonfang Sword', 'Kingsbane Excalibur'],
    greatsword: ['Rough Claymore', 'Steel Claymore', 'Obsidian Greatsword', 'Titan Cleaver', 'Worldsplitter'],
    bow: ['Hunting Bow', 'Elm Longbow', 'Windsong Bow', 'Phoenix Bow', 'Starfall Bow'],
    staff: ['Oak Staff', 'Mage Rod', 'Arcane Staff', 'Sunfire Staff', 'Staff of Eternity'],
    dagger: ['Rusty Knife', 'Steel Dagger', 'Venom Fang', 'Shadow Kris', 'Reaper\'s Kiss'],
    shield: ['Wooden Buckler', 'Iron Shield', 'Knight\'s Aegis', 'Holy Bulwark', 'Aegis of Ages'],
    orb: ['Glass Orb', 'Mana Sphere', 'Arcane Orb', 'Soul Orb', 'Orb of Creation'],
    helmet: ['Leather Cap', 'Iron Helm', 'Wolf Helm', 'Crown of Valor', 'Helm of Dawn'],
    armor: ['Cloth Tunic', 'Chainmail', 'Runic Plate', 'Dragonscale Armor', 'Celestial Plate'],
    ring: ['Copper Ring', 'Silver Ring', 'Sapphire Band', 'Ring of Flame', 'Ring of Infinity'],
    necklace: ['Bone Charm', 'Jade Pendant', 'Amethyst Amulet', 'Sun Locket', 'Heart of Stars'],
    artifact: ['Old Relic', 'Ancient Idol', 'Runed Tablet', 'Crown Relic', 'Infinity Grail']
  };
  var STAT_MULT = [1, 2, 3.8, 6.5, 11];
  IP.ITEMS = []; IP.ITEM = {};
  Object.keys(IP.ITEM_TYPES).forEach(function (t) {
    var T = IP.ITEM_TYPES[t];
    IP.RAR.forEach(function (r, i) {
      var stats = {};
      Object.keys(T.stats).forEach(function (k) { stats[k] = Math.round(T.stats[k] * STAT_MULT[i] * (k === 'crit' ? 0.7 : 1) * 10) / 10; });
      var eff = {}; eff[T.eff[0]] = Math.round(T.eff[1] * r.eff * 1000) / 1000;
      var d = { id: t + '_' + r.id, type: t, slot: T.slot, rar: r.id, name: NAMES[t][i], stats: stats, effect: eff,
        desc: T.flavor + (i >= 3 ? ' Its power is legendary.' : '') };
      IP.ITEMS.push(d); IP.ITEM[d.id] = d;
    });
  });

  /* ---------- MONSTERS ---------- */
  /* ai: melee | ranged | flyer ; stop = distance in front of hero ; gems [min,max] ; drop = item chance */
  IP.MONSTERS = {
    slime:   { name: 'Slime',        el: 'Water', hp: 55,  atk: 9,  def: 2,  spd: 40, scale: 3.4, ai: 'melee', stop: 70,  cd: 1.8, gems: [10, 22], drop: 0.02, from: 1,  w: 10, exp: 4,  stoneP: 0.4 },
    goblin:  { name: 'Goblin',       el: 'Earth', hp: 70,  atk: 12, def: 3,  spd: 70, scale: 3.4, ai: 'melee', stop: 76,  cd: 1.3, gems: [14, 28], drop: 0.025, from: 2, w: 9,  exp: 6,  stoneP: 0.5 },
    skeleton:{ name: 'Skeleton',     el: 'Dark',  hp: 85,  atk: 14, def: 5,  spd: 50, scale: 3.4, ai: 'melee', stop: 76,  cd: 1.5, gems: [16, 32], drop: 0.03, from: 4, w: 8,  exp: 8,  stoneP: 0.5 },
    undead:  { name: 'Undead',       el: 'Dark',  hp: 110, atk: 13, def: 4,  spd: 32, scale: 3.4, ai: 'melee', stop: 74,  cd: 1.7, gems: [18, 34], drop: 0.03, from: 6, w: 6,  exp: 10, stoneP: 0.55, revive: true },
    orc:     { name: 'Orc',          el: 'Earth', hp: 190, atk: 20, def: 9,  spd: 38, scale: 3.8, ai: 'melee', stop: 86,  cd: 1.9, gems: [24, 44], drop: 0.04, from: 7, w: 7,  exp: 14, stoneP: 0.6 },
    flyer:   { name: 'Flying Fiend', el: 'Wind',  hp: 100, atk: 15, def: 3,  spd: 60, scale: 3.4, ai: 'flyer', stop: 230, cd: 1.8, gems: [22, 40], drop: 0.035, from: 9, w: 6, exp: 12, stoneP: 0.5 },
    knight:  { name: 'Dark Knight',  el: 'Dark',  hp: 260, atk: 26, def: 16, spd: 34, scale: 3.8, ai: 'melee', stop: 88,  cd: 1.6, gems: [34, 60], drop: 0.05, from: 12, w: 6, exp: 20, stoneP: 0.65 },
    demon:   { name: 'Demon',        el: 'Fire',  hp: 230, atk: 30, def: 10, spd: 36, scale: 3.8, ai: 'ranged', stop: 300, cd: 2.2, gems: [38, 66], drop: 0.05, from: 15, w: 5, exp: 24, stoneP: 0.65 },
    elite:   { name: 'Elite Champion', el: 'Light', hp: 520, atk: 34, def: 20, spd: 40, scale: 4.0, ai: 'melee', stop: 92, cd: 1.5, gems: [90, 150], drop: 0.18, from: 8, w: 2, exp: 50, stoneP: 1, elite: true },
    miniboss:{ name: 'Ogre Warlord', el: 'Earth', hp: 2600, atk: 46, def: 22, spd: 26, scale: 5.6, ai: 'melee', stop: 120, cd: 2.0, gems: [500, 800], drop: 1, from: 999, w: 0, exp: 300, stoneP: 1, boss: true },
    worldboss:{ name: 'Abyss Dragon', el: 'Fire', hp: 4800, atk: 62, def: 28, spd: 22, scale: 6.0, ai: 'ranged', stop: 340, cd: 2.4, gems: [1200, 1800], drop: 1, from: 999, w: 0, exp: 800, stoneP: 1, boss: true }
  };
  IP.BOSS_CYCLE = ['miniboss', 'worldboss'];

  IP.PLAYER = { expNeed: function (lv) { return Math.floor(60 * Math.pow(lv, 1.5)); }, bonusPerLevel: 0.02 };
  IP.ZONES = [
    { name: 'Twilight Forest', sky: ['#1b1740', '#3a2a6a', '#8a4a7a', '#e8946a'], mount: '#2a2050', mid: '#1c2f3f', near: '#16281f', grass: '#2f6a3a', ground: '#3a2a1c', moon: '#fff3c8' },
    { name: 'Cursed Graveyard', sky: ['#0b1020', '#1a2040', '#2e3a5e', '#5a6a8a'], mount: '#1a2038', mid: '#141a2c', near: '#0e121e', grass: '#3a4a52', ground: '#262a36', moon: '#cfe6ff' },
    { name: 'Volcanic Wastes', sky: ['#200808', '#4a1410', '#8a2c14', '#ff8a2b'], mount: '#3a1410', mid: '#2a0e0c', near: '#1a0808', grass: '#5a2a1a', ground: '#2a1410', moon: '#ffb070' }
  ];
})(window.IP);
