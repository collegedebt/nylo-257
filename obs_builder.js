/* Stockfish-style browser/Node observation & legal-mask reconstructor (Contract c).
 * Exact 1:1 JavaScript port of `src/nylo/eval_engine.py:reconstruct_states` supporting both
 * simulated duo recordings and human Blert recordings. Zero external dependencies.
 * UMD export: Node `module.exports`, browser `window.NyloObsBuilder`, Worker `self.NyloObsBuilder`.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NyloObsBuilder = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  // ---------------- constants (exact match to rules.py, room.py, env.py, options.py, special.py) ----------------
  const MAX_NYLOS = 48;
  const NYLO_FEATURES = 32;
  const PLAYER_FEATURES = 73;
  const ROOM_FEATURES = 21;
  const WAVE_LOOKAHEAD = 4;
  const WAVE_FEATURES = 17;
  const MAX_OPTIONS = 24;
  const OPTION_FEATURES = 32;

  const OPT_MODE_BASIC = 0;
  const OPT_MODE_SPECIAL = 1;
  const OPT_MODE_BARRAGE = 2;
  const MODE_ZORYA_EMPOWERED = 3;
  const OPT_MODE_THRUST = 4;

  const CYCLE = 4;
  const BOSS_DELAY = 16;
  const CAP_PRE = 12;
  const CAP_POST = 24;
  const CAP_RAISED_AT_WAVE = 21;
  const LIFE_SMALL = 52;
  const LIFE_BIG = 55;
  const PILLAR_HP = 280;
  const PLAYER_HP = 99;
  const CHINS_DEFAULT = 15;
  const BARRAGE_SPEED = 5;
  const THRUST_SPEED = 5;
  const THRALL_COOLDOWN = 16;
  const THRALL_WASTED = 20;
  const THRALL_DURATION = 224; // 2 * setups.LEVELS['magic'][0] (112)
  const VENGEANCE_COOLDOWN = 50;
  const PRE_ROOM_DC_TICKS = 92;
  const ZORYA_BUFF_TICKS = 80;

  const TEAM_BURST_HP = 36.0;
  const TEAM_BASE_DPS = 16.0;
  const CHIN_SPLASH_HP = 16.0;
  const BARRAGE_BONUS_DPS = 28.0;
  const BULWARK_SPEC_RESERVE = 80.0;
  const ZORYA_CHARGE_RESERVE = 16.0;
  const THRALL_ACTIVE_RESERVE = 6.0;

  const STYLES = ['melee', 'range', 'mage'];
  const BOOKS = ['lunar', 'ancient', 'arceuus', 'standard'];
  const PRAYERS = [null, 'melee', 'range', 'mage'];
  const START = {ranged: [3295, 4254], mage: [3296, 4254]};
  const BOOK_DEFAULT = {ranged: 'lunar', mage: 'ancient'};
  const SPELL_CASTS_ORDER = [
    'ice barrage', 'death charge', 'thrall', 'spellbook swap',
    'energy transfer', 'vengeance', 'vengeance other', 'heal other',
  ];
  const UTILITY_LABELS = [
    'Continue', 'Thrall', 'Swap Ancient', 'Swap Arceuus', 'Death Charge',
    'Energy Transfer', 'Vengeance', 'Veng Other', 'Redemption Orb', 'Heal Other',
  ];
  const UTILITY_BADGES = [
    'Wait', 'Thrall', 'SBS Anc', 'SBS Arc', 'DC', 'ET', 'Veng', 'Veng O', 'Redemp', 'Heal O',
  ];

  const MOVES = [[0, 0]];
  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      if (dx !== 0 || dy !== 0) MOVES.push([dx, dy]);
    }
  }
  const MOVE_INDEX = new Map();
  for (let i = 0; i < MOVES.length; i++) MOVE_INDEX.set(MOVES[i][0] + ',' + MOVES[i][1], i);

  const OVERHEAD_MAP = {
    'protect from melee': 'melee',
    'protect from missiles': 'range',
    'protect from magic': 'mage',
  };
  const OFFENSIVE_MAP = {
    'zeal': 'melee',
    'piety': 'melee',
    'chivalry': 'melee',
    'rigour': 'range',
    'deadeye': 'range',
    'augury': 'mage',
    'mystic vigour': 'mage',
  };

  const STYLE_OF = {
    8342: 'melee', 8343: 'range', 8344: 'mage',
    8345: 'melee', 8346: 'range', 8347: 'mage',
    8348: 'melee', 8349: 'range', 8350: 'mage',
    8351: 'melee', 8352: 'range', 8353: 'mage',
  };
  const AGGRO_FORM = new Set([8348, 8349, 8350, 8351, 8352, 8353]);

  const BARRAGES = new Set([1, 30, 35, 37, 41, 42, 44, 49, 50, 53, 55]);
  const BARRAGE_ONLY = new Set([28266]);
  const NO_FORMULA = new Set([28919, 28922]);
  const CHINCHOMPAS = new Set([10033, 10034, 11959]);
  const BULWARKS = new Set([21015, 28682]);
  const OBLIGATORS = new Set([34715, 34717]);
  const OBLIGATOR_THRUST = 120;
  const OBLIGATOR_SMASH = 121;
  const BULWARK_SPECIAL = 24;
  const SPECIALS = {12926: 68, 31113: 105, 34725: 126, 13652: 20, 21003: 85, 21015: 24};
  const AOE_AREAS = new Set(['chins', 'barrage', 'bash', 'line']);

  const RANGED_SCORE_WEAPONS = {11959: 100, 10033: 100, 10034: 100, 12926: 50, 28688: 50, 28922: 30};
  const MAGE_SCORE_WEAPONS = {
    27275: 100, 21006: 100, 28266: 100, 28262: 100, 22323: 100, 25731: 100,
    21015: 80, 28682: 80,
    11230: 60,
    34715: 50, 34717: 50,
  };

  const RUNE_NAMES = new Set([
    'water', 'death', 'blood', 'soul', 'fire', 'cosmic', 'astral', 'law', 'nature', 'earth',
    'lava', 'mist', 'aether',
  ]);
  const COMBO_RUNES = {
    lava: ['earth', 'fire'],
    mist: ['water'],
    aether: ['cosmic', 'soul'],
  };
  const COMBO_COVERED = new Set(['earth', 'fire', 'water', 'cosmic', 'soul']);
  const RUNE_COSTS = {
    'ice barrage': {water: 6, death: 4, blood: 2},
    'death charge': {blood: 1, death: 1, soul: 1},
    'thrall': {fire: 10, blood: 5, cosmic: 1},
    'spellbook swap': {astral: 3, cosmic: 2, law: 1},
    'energy transfer': {astral: 3, law: 2, nature: 1},
    'vengeance': {earth: 10, astral: 4, death: 2},
    'vengeance other': {earth: 10, astral: 3, death: 2},
    'heal other': {astral: 3, law: 3, blood: 1},
  };
  const SPECIAL_COSTS = {68: 50, 105: 50, 126: 50, 20: 50, 28: 50, 85: 50, 24: 50, 58: 75};

  const NATURAL_GAPS = {
    1: 1, 2: 1, 3: 1, 4: 1, 5: 4, 6: 1, 7: 3, 8: 1, 9: 3, 10: 2, 11: 2, 12: 2, 13: 2, 14: 2,
    15: 2, 16: 1, 17: 3, 18: 2, 19: 3, 20: 4, 21: 2, 22: 3, 23: 2, 24: 2, 25: 2, 26: 1,
    27: 2, 28: 1, 29: 1, 30: 1,
  };

  // ---------------- room geometry, OSRS 16.16 fixed-point LOS & 128-tile BFS ----------------
  const PILLARS = {NW: [3290, 4253], NE: [3300, 4253], SW: [3290, 4243], SE: [3300, 4243]};
  const PILLAR_NAMES = ['NW', 'NE', 'SW', 'SE'];
  const tileKey = (x, y) => (x << 14) | y; // x in [3276..3317], y in [4228..4260] -> fits cleanly in 32-bit int

  const PILLAR_TILES = new Set();
  const PILLAR_TILE_BY_NAME = {};
  for (const name of PILLAR_NAMES) {
    const [sx, sy] = PILLARS[name];
    const s = new Set();
    for (let a = 0; a < 2; a++) {
      for (let b = 0; b < 2; b++) {
        const k = tileKey(sx + a, sy + b);
        PILLAR_TILES.add(k);
        s.add(k);
      }
    }
    PILLAR_TILE_BY_NAME[name] = s;
  }

  const WALK = new Set();
  const PLAYER_WALK = new Set();
  const PLAYER_WALK_LIST = [];
  for (let x = 3290; x <= 3301; x++) {
    for (let y = 4243; y <= 4254; y++) {
      const k = tileKey(x, y);
      if (!PILLAR_TILES.has(k)) {
        WALK.add(k);
        PLAYER_WALK.add(k);
        PLAYER_WALK_LIST.push([x, y]);
      }
    }
  }
  for (let x = 3281; x < 3290; x++) {
    WALK.add(tileKey(x, 4248));
    WALK.add(tileKey(x, 4249));
  }
  for (let x = 3302; x < 3312; x++) {
    WALK.add(tileKey(x, 4248));
    WALK.add(tileKey(x, 4249));
  }
  for (let y = 4233; y < 4243; y++) {
    WALK.add(tileKey(3295, y));
    WALK.add(tileKey(3296, y));
  }

  // SIGHT_BLOCKED = WALLS | PILLAR_TILES over x in [3276..3316], y in [4228..4259]
  const SIGHT_BLOCKED = new Set(PILLAR_TILES);
  for (let x = 3276; x < 3317; x++) {
    for (let y = 4228; y < 4260; y++) {
      const k = tileKey(x, y);
      if (!WALK.has(k)) SIGHT_BLOCKED.add(k);
    }
  }

  function inRoom(x, y) {
    return x >= 3290 && x <= 3301 && y >= 4243 && y <= 4254;
  }

  function playerCanStep(x, y, mx, my) {
    if (!PLAYER_WALK.has(tileKey(x + mx, y + my))) return false;
    if (mx && my) {
      return PLAYER_WALK.has(tileKey(x + mx, y)) && PLAYER_WALK.has(tileKey(x, y + my));
    }
    return true;
  }

  function nearestPlayerTile(gx, gy) {
    if (PLAYER_WALK.has(tileKey(gx, gy))) return [gx, gy];
    let best = PLAYER_WALK_LIST[0];
    let bestC = Infinity, bestE = Infinity;
    for (let i = 0; i < PLAYER_WALK_LIST.length; i++) {
      const t = PLAYER_WALK_LIST[i];
      const dx = t[0] - gx, dy = t[1] - gy;
      const c = Math.max(Math.abs(dx), Math.abs(dy));
      const e = dx * dx + dy * dy;
      if (
        c < bestC
        || (c === bestC && e < bestE)
        || (c === bestC && e === bestE && (t[0] < best[0] || (t[0] === best[0] && t[1] < best[1])))
      ) {
        best = t;
        bestC = c;
        bestE = e;
      }
    }
    return best;
  }

  const BFS_ORDER = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
  const ROUTE_CACHE = new Map();

  function routeCached(sx, sy, gx, gy) {
    const cacheKey = sx + ',' + sy + '>' + gx + ',' + gy;
    const hit = ROUTE_CACHE.get(cacheKey);
    if (hit !== undefined) return hit;

    const startK = tileKey(sx, sy);
    const goalK = tileKey(gx, gy);
    const parent = new Map();
    parent.set(startK, null);
    const qx = [sx], qy = [sy];
    let head = 0;
    while (head < qx.length) {
      const hx = qx[head], hy = qy[head];
      head++;
      if (hx === gx && hy === gy) break;
      for (let d = 0; d < 8; d++) {
        const mx = BFS_ORDER[d][0], my = BFS_ORDER[d][1];
        const nx = hx + mx, ny = hy + my;
        const nk = tileKey(nx, ny);
        if (!parent.has(nk) && playerCanStep(hx, hy, mx, my)) {
          parent.set(nk, [hx, hy]);
          qx.push(nx);
          qy.push(ny);
        }
      }
    }
    if (!parent.has(goalK)) {
      ROUTE_CACHE.set(cacheKey, null);
      return null;
    }
    const rev = [];
    let cur = [gx, gy];
    while (cur !== null) {
      rev.push(cur);
      cur = parent.get(tileKey(cur[0], cur[1]));
    }
    rev.reverse();
    ROUTE_CACHE.set(cacheKey, rev);
    return rev;
  }

  function route(start, goal) {
    const g = nearestPlayerTile(goal[0], goal[1]);
    return routeCached(start[0], start[1], g[0], g[1]);
  }

  // Precompute 1-tick reachable moves for all 128 PLAYER_WALK tiles (matches space._REACHABLE_MOVES)
  const REACHABLE_MOVES = new Map();
  for (let i = 0; i < PLAYER_WALK_LIST.length; i++) {
    const pos = PLAYER_WALK_LIST[i];
    const legal = new Uint8Array(MOVES.length);
    legal[0] = 1;
    for (let m = 1; m < MOVES.length; m++) {
      const dx = pos[0] + MOVES[m][0], dy = pos[1] + MOVES[m][1];
      if (PLAYER_WALK.has(tileKey(dx, dy))) {
        const way = routeCached(pos[0], pos[1], dx, dy);
        if (way !== null && way.length <= 3) {
          const last = way[way.length - 1];
          if (last[0] === dx && last[1] === dy) legal[m] = 1;
        }
      }
    }
    REACHABLE_MOVES.set(tileKey(pos[0], pos[1]), legal);
  }

  // Exact OSRS 16.16 fixed-point projectile line of sight (matches player.py:has_line_of_sight)
  function hasLineOfSight(x0, y0, x1, y1) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    if (Math.abs(dx) > Math.abs(dy)) {
      let x = x0;
      let big = (y0 << 16) + 0x8000 - (dy < 0 ? 1 : 0);
      const slope = Math.trunc((dy << 16) / Math.abs(dx));
      const step = dx > 0 ? 1 : -1;
      while (x !== x1) {
        x += step;
        const y = big >> 16;
        if (SIGHT_BLOCKED.has(tileKey(x, y))) return false;
        big += slope;
        const y2 = big >> 16;
        if (y2 !== y && SIGHT_BLOCKED.has(tileKey(x, y2))) return false;
      }
    } else if (dy !== 0) {
      let y = y0;
      let big = (x0 << 16) + 0x8000 - (dx < 0 ? 1 : 0);
      const slope = Math.trunc((dx << 16) / Math.abs(dy));
      const step = dy > 0 ? 1 : -1;
      while (y !== y1) {
        y += step;
        const x = big >> 16;
        if (SIGHT_BLOCKED.has(tileKey(x, y))) return false;
        big += slope;
        const x2 = big >> 16;
        if (x2 !== x && SIGHT_BLOCKED.has(tileKey(x2, y))) return false;
      }
    }
    return true;
  }

  function boxLos(px, py, nx, ny, big) {
    const cx = Math.min(Math.max(px, nx), nx + (big ? 1 : 0));
    const cy = Math.min(Math.max(py, ny), ny + (big ? 1 : 0));
    return hasLineOfSight(px, py, cx, cy);
  }

  function footprint(x, y, big) {
    if (!big) return [[x, y]];
    return [[x, y], [x, y + 1], [x + 1, y], [x + 1, y + 1]];
  }

  function chebyshevCells(px, py, cells) {
    let best = Infinity;
    for (let i = 0; i < cells.length; i++) {
      const d = Math.max(Math.abs(px - cells[i][0]), Math.abs(py - cells[i][1]));
      if (d < best) best = d;
    }
    return best;
  }

  function diagonalOnly(px, py, cells) {
    if (chebyshevCells(px, py, cells) !== 1) return false;
    for (let i = 0; i < cells.length; i++) {
      if (Math.abs(px - cells[i][0]) + Math.abs(py - cells[i][1]) === 1) return false;
    }
    return true;
  }

  function touchingPillar(x, y, big) {
    const fp = footprint(x, y, big);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let p = 0; p < PILLAR_NAMES.length; p++) {
      const pname = PILLAR_NAMES[p];
      const pt = PILLAR_TILE_BY_NAME[pname];
      for (let i = 0; i < fp.length; i++) {
        for (let d = 0; d < 4; d++) {
          if (pt.has(tileKey(fp[i][0] + dirs[d][0], fp[i][1] + dirs[d][1]))) return pname;
        }
      }
    }
    return null;
  }

  const mod4 = v => ((v % 4) + 4) % 4;
  function capFor(wave) { return wave >= CAP_RAISED_AT_WAVE ? CAP_POST : CAP_PRE; }
  function ceilCycle(t, anchor) { return t + mod4(anchor - t); }
  function bossSpawn(lastDespawn, anchor) { return BOSS_DELAY + ceilCycle(lastDespawn, anchor); }

  function spawnTile(ownerTile) {
    if (!ownerTile) return null;
    const ox = ownerTile[0], oy = ownerTile[1];
    for (let d = 0; d < 8; d++) {
      const cx = ox + BFS_ORDER[d][0], cy = oy + BFS_ORDER[d][1];
      if (PLAYER_WALK.has(tileKey(cx, cy))) return [cx, cy];
    }
    return ownerTile;
  }

  function hitDelayFallback(wid, distance, attackType) {
    const d = Math.max(1, distance || 1);
    const isBar = attackType != null && BARRAGES.has(attackType);
    let base;
    if (isBar) {
      base = 1 + Math.floor((1 + d) / 3);
    } else {
      base = 1 + Math.floor((1 + d) / 3);
    }
    return base + 1;
  }

  // ---------------- runes, Energy, Spellbook, Clock (exact match to special.py & actions.py) ----------------
  function affordable(pouch, spell) {
    const cost = RUNE_COSTS[spell];
    for (const rune in cost) {
      if (!COMBO_COVERED.has(rune) && (pouch[rune] || 0) < cost[rune]) return false;
    }
    for (const combo in COMBO_RUNES) {
      const bases = COMBO_RUNES[combo];
      let shortfall = 0;
      for (let i = 0; i < bases.length; i++) {
        const b = bases[i];
        const need = cost[b] || 0;
        const have = pouch[b] || 0;
        if (need > have) shortfall += need - have;
      }
      if (shortfall > 0 && (pouch[combo] || 0) < shortfall) return false;
    }
    return true;
  }

  function castsLeft(pouch, spell) {
    const cost = RUNE_COSTS[spell];
    let limit = null;
    for (const rune in cost) {
      const need = cost[rune];
      if (!COMBO_COVERED.has(rune) && need > 0) {
        const c = Math.floor(Math.max(0, (pouch[rune] || 0) | 0) / need);
        limit = limit === null ? c : Math.min(limit, c);
      }
    }
    for (const combo in COMBO_RUNES) {
      const bases = COMBO_RUNES[combo];
      const active = [];
      for (let i = 0; i < bases.length; i++) {
        const b = bases[i];
        if ((cost[b] || 0) > 0) active.push([b, cost[b]]);
      }
      if (!active.length) continue;
      const haveCombo = Math.max(0, (pouch[combo] || 0) | 0);
      let c;
      if (active.length === 1) {
        const [b, need] = active[0];
        c = Math.floor((Math.max(0, (pouch[b] || 0) | 0) + haveCombo) / need);
      } else {
        let hi = Infinity;
        for (let i = 0; i < active.length; i++) {
          const [b, need] = active[i];
          const ub = Math.floor((Math.max(0, (pouch[b] || 0) | 0) + haveCombo) / need);
          if (ub < hi) hi = ub;
        }
        let lo = 0;
        while (lo < hi) {
          const mid = Math.floor((lo + hi + 1) / 2);
          let shortfall = 0;
          for (let i = 0; i < active.length; i++) {
            const [b, need] = active[i];
            const have = Math.max(0, (pouch[b] || 0) | 0);
            if (mid * need > have) shortfall += mid * need - have;
          }
          if (shortfall <= haveCombo) lo = mid;
          else hi = mid - 1;
        }
        c = lo;
      }
      limit = limit === null ? c : Math.min(limit, c);
    }
    return limit === null ? 0 : limit;
  }

  function payRunes(pouch, spell) {
    if (!affordable(pouch, spell)) return false;
    const cost = RUNE_COSTS[spell];
    for (const rune in cost) {
      if (!COMBO_COVERED.has(rune)) pouch[rune] = (pouch[rune] || 0) - cost[rune];
    }
    for (const combo in COMBO_RUNES) {
      const bases = COMBO_RUNES[combo];
      let shortfall = 0;
      for (let i = 0; i < bases.length; i++) {
        const b = bases[i];
        const need = cost[b] || 0;
        if (need) {
          const have = pouch[b] || 0;
          const use = Math.min(have, need);
          if (use) pouch[b] = have - use;
          shortfall += need - use;
        }
      }
      if (shortfall) pouch[combo] = (pouch[combo] || 0) - shortfall;
    }
    return true;
  }

  class Energy {
    constructor(energy, lightbearer) {
      this.energy = energy != null ? energy : 100;
      this.lightbearer = !!lightbearer;
      this.timer = this.energy >= 100 ? 0 : (this.lightbearer ? 25 : 50);
      this.charge = null; // [lastTick, killsLeft]
    }
    tick() {
      if (this.energy >= 100) { this.timer = 0; return; }
      if (this.timer <= 0) this.timer = this.lightbearer ? 25 : 50;
      this.timer -= 1;
      if (this.timer <= 0) {
        this.energy = Math.min(100, this.energy + 10);
        this.timer = this.energy >= 100 ? 0 : (this.lightbearer ? 25 : 50);
      }
    }
    wear(lb) {
      lb = !!lb;
      if (lb === this.lightbearer) return;
      this.lightbearer = lb;
      if (this.energy < 100) {
        if (lb) this.timer = this.timer > 0 ? Math.min(this.timer, 25) : 25;
        else this.timer = 50;
      } else {
        this.timer = 0;
      }
    }
    use(attackType) {
      const cost = SPECIAL_COSTS[attackType] || 0;
      if (this.energy < cost) return false;
      const wasFull = this.energy >= 100;
      this.energy -= cost;
      if (wasFull && this.energy < 100) this.timer = this.lightbearer ? 25 : 50;
      return true;
    }
    deathCharge(tick, kills, duration) {
      this.charge = [tick + (duration != null ? duration : 100), kills != null ? kills : 2];
    }
    killed(tick) {
      if (this.charge && tick <= this.charge[0] && this.charge[1] > 0) {
        this.charge[1] -= 1;
        this.energy = Math.min(100, this.energy + 15);
        if (this.energy >= 100) this.timer = 0;
      }
    }
  }

  class Spellbook {
    constructor(home) {
      this.home = home || 'lunar';
      this.swapped_until = null;
      this.swapped_to = null;
      this.swap_flip_at = -1;
      this.reverted_at = -1;
    }
    swap(tick, book) {
      const target = book || 'arceuus';
      if (this.home !== 'lunar' || target === 'lunar' || !this.canCast('lunar', tick)) return false;
      this.swapped_to = target;
      this.swap_flip_at = tick + 3;
      this.swapped_until = tick + 203;
      return true;
    }
    isPending(tick) {
      return (
        this.swapped_to !== null
        && this.swapped_until !== null
        && tick <= this.swapped_until
        && this.swap_flip_at >= 0
        && tick < this.swap_flip_at
      );
    }
    current(tick) {
      if (this.swapped_to && this.swapped_until !== null && tick <= this.swapped_until) {
        if (this.swap_flip_at >= 0 && tick < this.swap_flip_at) return this.home;
        return this.swapped_to;
      }
      this.swapped_to = null;
      this.swapped_until = null;
      this.swap_flip_at = -1;
      return this.home;
    }
    canCast(book, tick) {
      if (this.swapped_to && this.swapped_until !== null && tick <= this.swapped_until) {
        if (this.swap_flip_at >= 0 && tick <= this.swap_flip_at) return false;
        return book === this.swapped_to;
      }
      this.swapped_to = null;
      this.swapped_until = null;
      this.swap_flip_at = -1;
      if (book === this.home && tick === this.reverted_at) return false;
      return book === this.home;
    }
    cast(book, tick) {
      if (!this.canCast(book, tick)) return false;
      if (book !== this.home) {
        this.swapped_until = null;
        this.swapped_to = null;
        this.swap_flip_at = -1;
        this.reverted_at = tick;
      }
      return true;
    }
  }

  const CAST_RULES = {
    'spellbook swap': [3, 1, null],
    'death charge': [0, 0, null],
    'vengeance': [0, 0, null],
    'thrall': [0, 0, null],
    'heal other': [0, 0, 1],
    'redemption orb': [0, 0, null],
  };

  class Clock {
    constructor() {
      this.next_attack = 0;
      this.next_new = 0;
      this.last_swap = -1;
      this.sbs_freeze_until = -1;
      this.frozen = new Set();
    }
    inSbsPrayerLock(tick) {
      return this.last_swap >= 0 && this.last_swap + 1 <= tick && tick <= this.last_swap + 2;
    }
    inSbsInputLock(tick) {
      return this.last_swap >= 0 && this.last_swap + 1 <= tick && tick <= this.last_swap + 3;
    }
    cast(tick, spell) {
      const rule = CAST_RULES[spell];
      const stall = rule[0], extra = rule[1], frozenAfter = rule[2];
      if (spell === 'spellbook swap') {
        this.last_swap = tick;
        this.sbs_freeze_until = Math.max(this.sbs_freeze_until, tick + 2);
      }
      this.next_attack = Math.max(this.next_attack, tick + stall);
      this.next_new = Math.max(this.next_new, tick + stall + extra);
      if (frozenAfter !== null) this.frozen.add(tick + frozenAfter);
    }
    canStep(tick) {
      if (this.frozen.has(tick)) return false;
      if (this.last_swap >= 0 && this.sbs_freeze_until >= 0 && this.last_swap <= tick && tick <= this.sbs_freeze_until) {
        return false;
      }
      return true;
    }
  }

  function arceuusUseful(p, readyAt, t) {
    const chargeRunning = !!(p.energy.charge && t <= p.energy.charge[0]);
    const canThrall = readyAt >= p.thrall_ready && affordable(p.runes, 'thrall') && (p.thrall_until - t <= THRALL_WASTED);
    const canCharge = affordable(p.runes, 'death charge') && !chargeRunning;
    return canThrall || canCharge;
  }

  function energyTransfer(caster, target, book, tick) {
    if (caster.energy < 100 || !book.canCast('lunar', tick) || !book.cast('lunar', tick)) return false;
    target.energy = 100;
    target.timer = 0;
    caster.energy = 0;
    caster.timer = caster.lightbearer ? 25 : 50;
    return true;
  }

  // ---------------- helpers matching eval_engine.py ----------------
  function normalizeWeaponName(name) {
    return String(name).trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function statusAt(rows, t) {
    if (!rows || !rows.length || rows[0][0] > t) return null;
    let lo = 0, hi = rows.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (rows[mid][0] <= t) lo = mid;
      else hi = mid - 1;
    }
    return rows[lo];
  }

  function pillarHpStepLookup(rows, t) {
    if (!rows || !rows.length || rows[0][0] > t) {
      return {NW: PILLAR_HP, NE: PILLAR_HP, SW: PILLAR_HP, SE: PILLAR_HP};
    }
    let lo = 0, hi = rows.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (rows[mid][0] <= t) lo = mid;
      else hi = mid - 1;
    }
    const r = rows[lo];
    return {
      NW: r[1] != null ? Number(r[1]) : PILLAR_HP,
      NE: r[2] != null ? Number(r[2]) : PILLAR_HP,
      SW: r[3] != null ? Number(r[3]) : PILLAR_HP,
      SE: r[4] != null ? Number(r[4]) : PILLAR_HP,
    };
  }

  function parsePrayers(prayersList) {
    let prot = null, off = null;
    if (!prayersList) return [prot, off];
    for (let i = 0; i < prayersList.length; i++) {
      const low = String(prayersList[i]).trim().toLowerCase();
      if (low in OVERHEAD_MAP) prot = OVERHEAD_MAP[low];
      else if (low in OFFENSIVE_MAP) off = OFFENSIVE_MAP[low];
    }
    return [prot, off];
  }

  function hasLightbearerWorn(worn) {
    if (!worn) return false;
    if (Array.isArray(worn)) {
      for (let i = 0; i < worn.length; i++) {
        if (String(worn[i]).toLowerCase().indexOf('lightbearer') >= 0) return true;
      }
      return false;
    }
    if (typeof worn === 'object') {
      const vals = Object.values(worn);
      for (let i = 0; i < vals.length; i++) {
        if (String(vals[i]).toLowerCase().indexOf('lightbearer') >= 0) return true;
      }
    }
    return false;
  }

  function wornWeaponWid(worn, nameToWid) {
    if (worn && typeof worn === 'object' && !Array.isArray(worn)) {
      const wName = worn.weapon;
      if (wName) {
        const wid = nameToWid[normalizeWeaponName(wName)];
        return wid != null ? wid : null;
      }
    }
    return null;
  }

  function parseInvRunesAndChins(inv) {
    const runes = {};
    let chins = null;
    if (!inv || !inv.length) return [runes, chins];
    const re = /^(.+?)\s+x(\d+)$/i;
    for (let i = 0; i < inv.length; i++) {
      const m = re.exec(String(inv[i]).trim());
      if (!m) continue;
      const base = m[1].trim().toLowerCase();
      const cnt = parseInt(m[2], 10);
      if (base.indexOf('chinchompa') >= 0) {
        chins = cnt;
      } else if (base.endsWith(' rune')) {
        const rname = base.slice(0, -5).trim();
        if (RUNE_NAMES.has(rname)) runes[rname] = cnt;
      }
    }
    return [runes, chins];
  }

  function styleAtSeq(seq, age) {
    if (!seq || !seq.length) return null;
    let st = seq[0][0];
    for (let i = 0; i < seq.length; i++) {
      if (seq[i][1] <= age) st = seq[i][0];
      else break;
    }
    return st;
  }

  function detectSourceAndRoles(payload, tables) {
    const players = payload.players || {};
    const playerNames = Object.keys(players).sort();
    const status = payload.status || {};
    let hasSimStatus = false;
    for (const k in status) {
      const rows = status[k];
      if (!rows) continue;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if ((row.length > 1 && row[1] != null) || (row.length > 2 && row[2] != null) || (row.length > 7 && row[7] != null)) {
          hasSimStatus = true;
          break;
        }
      }
      if (hasSimStatus) break;
    }
    const isSimulated = playerNames.length === 2 && playerNames[0] === 'mage' && playerNames[1] === 'ranged' && hasSimStatus;
    if (isSimulated) {
      return {isSimulated: true, roleMap: {ranged: 'ranged', mage: 'mage'}, caveats: []};
    }

    const atkPlayers = payload.attack_players || [];
    const rawAttacks = payload.attacks || [];
    const weaponMeta = tables.weapon_meta || {};
    const thrallsMap = payload.thralls || {};
    const weaponsSeen = {};
    const rangedAtks = {};
    const mageAtks = {};
    for (let i = 0; i < playerNames.length; i++) {
      weaponsSeen[playerNames[i]] = new Set();
      rangedAtks[playerNames[i]] = 0;
      mageAtks[playerNames[i]] = 0;
    }

    for (let i = 0; i < rawAttacks.length; i++) {
      const a = rawAttacks[i];
      const pIdx = a[1] | 0;
      const wid = a[2] | 0;
      const atkType = a.length > 8 ? (a[8] | 0) : 0;
      if (pIdx >= 0 && pIdx < atkPlayers.length) {
        const pname = atkPlayers[pIdx];
        if (!weaponsSeen[pname]) weaponsSeen[pname] = new Set();
        weaponsSeen[pname].add(wid);
        const wm = weaponMeta[String(wid)];
        const st = BARRAGES.has(atkType) ? 'mage' : (wm ? wm.style : null);
        if (st === 'range') rangedAtks[pname] = (rangedAtks[pname] || 0) + 1;
        else if (st === 'mage') mageAtks[pname] = (mageAtks[pname] || 0) + 1;
      }
    }

    const scores = {};
    for (let i = 0; i < playerNames.length; i++) {
      const pname = playerNames[i];
      let rScore = rangedAtks[pname] || 0;
      let mScore = mageAtks[pname] || 0;
      const ws = weaponsSeen[pname];
      if (ws) {
        ws.forEach(wid => {
          rScore += RANGED_SCORE_WEAPONS[wid] || 0;
          mScore += MAGE_SCORE_WEAPONS[wid] || 0;
        });
      }
      const thList = thrallsMap[pname] || [];
      for (let j = 0; j < thList.length; j++) {
        const kind = thList[j][2];
        if (kind === 'skeleton') rScore += 20;
        else if (kind === 'ghost') mScore += 20;
      }
      scores[pname] = rScore - mScore;
    }

    const ranked = playerNames.slice().sort((a, b) => (scores[b] - scores[a]) || (a < b ? -1 : a > b ? 1 : 0));
    let roleMap;
    if (ranked.length >= 2) roleMap = {ranged: ranked[0], mage: ranked[1]};
    else if (ranked.length === 1) roleMap = {ranged: ranked[0], mage: ranked[0]};
    else roleMap = {ranged: 'ranged', mage: 'mage'};

    let detail = 'ranged=' + roleMap.ranged + ', mage=' + roleMap.mage;
    if (ranked.length !== 2) detail += ' (recording has ' + ranked.length + ' player(s))';
    const caveats = [{field: 'role_assignment', mode: 'inferred', detail}];
    return {isSimulated: false, roleMap, caveats};
  }

  function enumerateOptionsFromTables(wList, role, tables) {
    const seen = new Set();
    const dedupW = [];
    for (let i = 0; i < wList.length; i++) {
      const w = wList[i] | 0;
      if (!seen.has(w)) {
        seen.add(w);
        dedupW.push(w);
      }
    }

    const weaponMeta = tables.weapon_meta;
    const scRole = tables.static_combat[role];
    const catalogSet = new Set(tables.catalog_weapon_ids);
    const out = [];
    const unmodeled = [];

    for (let i = 0; i < dedupW.length; i++) {
      const wid = dedupW[i];
      if (wid === 0 || NO_FORMULA.has(wid)) continue;
      const wstr = String(wid);
      const wm = weaponMeta[wstr];
      if (catalogSet.has(wid) && scRole[wstr] && wm) {
        const modes = scRole[wstr];
        if (modes['0'] && out.length < MAX_OPTIONS) {
          const area = wm.is_chin ? 'chins' : null;
          const atkType = wm.is_obligator ? OBLIGATOR_SMASH : null;
          out.push({wid, mode: OPT_MODE_BASIC, style: wm.style, area, attack_type: atkType});
        }
        if (modes['4'] && out.length < MAX_OPTIONS) {
          out.push({wid, mode: OPT_MODE_THRUST, style: 'melee', area: 'line', attack_type: OBLIGATOR_THRUST});
        }
        if (modes['1'] && out.length < MAX_OPTIONS) {
          const specType = wm.special_type;
          const area = (specType === BULWARK_SPECIAL && wm.is_bulwark)
            ? 'bash'
            : (wm.is_chin ? 'chins' : null);
          out.push({wid, mode: OPT_MODE_SPECIAL, style: wm.style, area, attack_type: specType});
        }
      } else {
        unmodeled.push(wid);
        if (out.length < MAX_OPTIONS) {
          const st = wm ? wm.style : 'melee';
          out.push({wid, mode: OPT_MODE_BASIC, style: st, area: null, attack_type: null});
        }
      }
      if (out.length >= MAX_OPTIONS) return [out, unmodeled];
    }

    if (out.length < MAX_OPTIONS) {
      const validCands = [];
      const mageCands = [];
      for (let i = 0; i < dedupW.length; i++) {
        const w = dedupW[i];
        if (w !== 0 && !NO_FORMULA.has(w) && weaponMeta[String(w)]) {
          validCands.push(w);
          if (weaponMeta[String(w)].style === 'mage') mageCands.push(w);
        }
      }
      const cands = mageCands.length ? mageCands : validCands;
      if (cands.length) {
        let bestIdx = 0;
        let bestMd = Number(weaponMeta[String(cands[0])].magic_damage);
        let bestMa = weaponMeta[String(cands[0])].magic_attack | 0;
        for (let idx = 1; idx < cands.length; idx++) {
          const wm = weaponMeta[String(cands[idx])];
          const md = Number(wm.magic_damage);
          const ma = wm.magic_attack | 0;
          if (md > bestMd || (md === bestMd && ma > bestMa)) {
            bestIdx = idx;
            bestMd = md;
            bestMa = ma;
          }
        }
        const bWid = cands[bestIdx];
        const bKind = weaponMeta[String(bWid)].barrage_type | 0;
        out.push({wid: bWid, mode: OPT_MODE_BARRAGE, style: 'mage', area: 'barrage', attack_type: bKind});
      }
    }
    return [out, unmodeled];
  }

  function optionLegalAndWait(p, opt, t) {
    if (CHINCHOMPAS.has(opt.wid) && opt.mode !== OPT_MODE_BARRAGE) {
      return p.chins > 0 ? [true, 0.0] : [false, 1.0];
    }
    if (opt.mode === OPT_MODE_SPECIAL) {
      const specCost = SPECIAL_COSTS[opt.attack_type] != null ? SPECIAL_COSTS[opt.attack_type] : 50;
      if (p.energy.energy >= specCost) return [true, 0.0];
      const deficit = specCost - p.energy.energy;
      const period = p.lightbearer ? 25 : 50;
      const steps = Math.floor((deficit + 9) / 10);
      const first = p.energy.timer > 0 ? p.energy.timer : period;
      return [false, Math.min(1.0, (first + (steps - 1) * period) / 50.0)];
    }
    if (opt.mode === OPT_MODE_BARRAGE) {
      const hasBarrageRunes = affordable(p.runes, 'ice barrage');
      if (p.book.canCast('ancient', t) && hasBarrageRunes) return [true, 0.0];
      if (!hasBarrageRunes || (p.book.home !== 'ancient' && p.book.home !== 'lunar')) return [false, 1.0];
      if (p.book.home === 'lunar') {
        if (
          p.book.swapped_to === 'ancient'
          && p.book.swapped_until !== null
          && t <= p.book.swapped_until
          && p.book.swap_flip_at >= 0
          && t <= p.book.swap_flip_at
        ) {
          return [false, Math.min(1.0, Math.max(1, (p.book.swap_flip_at + 1) - t) / 50.0)];
        }
        if (!affordable(p.runes, 'spellbook swap')) return [false, 1.0];
        if (p.book.canCast('lunar', t)) return [false, 4.0 / 50.0];
        if (p.book.reverted_at === t) return [false, 5.0 / 50.0];
        const arceuusSwapped = (
          p.book.swapped_to === 'arceuus'
          && p.book.swapped_until !== null
          && t <= p.book.swapped_until
        );
        if (arceuusSwapped) {
          const earliestArc = (p.book.swap_flip_at >= 0 && t <= p.book.swap_flip_at)
            ? (p.book.swap_flip_at + 1)
            : t;
          const chargeBlocks = !!(p.energy.charge && earliestArc <= p.energy.charge[0]);
          const canClearArceuus = (
            (earliestArc >= p.thrall_ready && affordable(p.runes, 'thrall'))
            || (!chargeBlocks && affordable(p.runes, 'death charge'))
          );
          if (canClearArceuus) return [false, Math.min(1.0, ((earliestArc + 5) - t) / 50.0)];
          return [false, Math.min(1.0, Math.max(1, (p.book.swapped_until - t + 5)) / 50.0)];
        }
        const rem = p.book.swapped_until !== null ? (p.book.swapped_until - t + 5) : 5;
        return [false, Math.min(1.0, Math.max(1, rem) / 50.0)];
      }
      return [false, p.book.reverted_at === t ? (1.0 / 50.0) : 1.0];
    }
    return [true, 0.0];
  }

  function buildOptionFeaturesFromTables(p, role, t, tables) {
    const feats = new Float32Array(MAX_OPTIONS * OPTION_FEATURES);
    const mask = new Uint8Array(MAX_OPTIONS);
    const weaponMeta = tables.weapon_meta;
    const scRole = tables.static_combat[role];
    const fallback = tables.style_fallback_combat;
    const lim = Math.min(p.options.length, MAX_OPTIONS);

    for (let o = 0; o < lim; o++) {
      const opt = p.options[o];
      const wstr = String(opt.wid);
      const wm = weaponMeta[wstr] || null;
      const zoryaActive = (
        opt.wid === 34725
        && opt.mode === OPT_MODE_BASIC
        && p.zorya_charges > 0
        && t <= p.zorya_expires
      );
      const effMode = zoryaActive ? MODE_ZORYA_EMPOWERED : opt.mode;
      const normSpeed = wm ? (wm.speed | 0) : 4;
      let effClock;
      if (zoryaActive) effClock = 2;
      else if (opt.mode === OPT_MODE_BARRAGE) effClock = BARRAGE_SPEED;
      else if (opt.mode === OPT_MODE_THRUST) effClock = THRUST_SPEED;
      else if (opt.mode === OPT_MODE_SPECIAL) effClock = (wm && wm.special_speed != null) ? (wm.special_speed | 0) : normSpeed;
      else effClock = normSpeed;

      let reach;
      if (opt.mode === OPT_MODE_BARRAGE) reach = 10;
      else if (wm) reach = wm.reach | 0;
      else reach = opt.style === 'melee' ? 1 : 10;

      let hd1, hd6;
      if (wm) {
        hd1 = wm.hd1[effMode] | 0;
        hd6 = wm.hd6[effMode] | 0;
      } else {
        hd1 = hitDelayFallback(opt.wid, 1, opt.attack_type);
        hd6 = hitDelayFallback(opt.wid, 6, opt.attack_type);
      }

      const stVals = (scRole[wstr] && scRole[wstr][String(effMode)]) || fallback[opt.style] || fallback.melee;
      const area = opt.area;
      const maxTargets = area === 'chins' ? 11 : (area === 'barrage' || area === 'bash') ? 9 : area === 'line' ? 3 : 1;
      const specCost = (opt.mode === OPT_MODE_SPECIAL && wm) ? (wm.special_cost | 0) : 0;
      const isLimited = !!((wm && wm.is_chin) && opt.mode !== OPT_MODE_BARRAGE);
      const ammoLeft = isLimited ? (Math.min(15, Math.max(0, p.chins)) / 15.0) : 1.0;
      const barrageOnly = !!(wm && wm.barrage_only);
      const inHand = (
        p.weapon === opt.wid
        && (
          opt.mode === OPT_MODE_BASIC
          || opt.mode === OPT_MODE_THRUST
          || (opt.mode === OPT_MODE_BARRAGE && barrageOnly)
        )
      );
      const [legalNow, ticksWait] = optionLegalAndWait(p, opt, t);
      const twoTick = !!(
        (opt.mode === OPT_MODE_SPECIAL && wm && wm.is_two_tick_spec)
        || (opt.mode === OPT_MODE_BASIC && wm && wm.is_two_tick_basic)
      );

      const base = o * OPTION_FEATURES;
      feats[base + 0] = opt.style === 'melee' ? 1.0 : 0.0;
      feats[base + 1] = opt.style === 'range' ? 1.0 : 0.0;
      feats[base + 2] = opt.style === 'mage' ? 1.0 : 0.0;
      feats[base + 3] = effClock / 7.0;
      feats[base + 4] = reach / 10.0;
      feats[base + 5] = hd1 / 4.0;
      feats[base + 6] = hd6 / 4.0;
      for (let k = 0; k < 10; k++) feats[base + 7 + k] = stVals[k];
      feats[base + 17] = (area === 'chins' || area === 'barrage') ? 1.0 : 0.0;
      feats[base + 18] = area === 'bash' ? 1.0 : 0.0;
      feats[base + 19] = area === 'line' ? 1.0 : 0.0;
      feats[base + 20] = maxTargets / 11.0;
      feats[base + 21] = area === 'chins' ? 1.0 : 0.0;
      feats[base + 22] = specCost / 100.0;
      feats[base + 23] = isLimited ? 1.0 : 0.0;
      feats[base + 24] = ammoLeft;
      feats[base + 25] = zoryaActive ? (p.zorya_charges / 3.0) : 0.0;
      feats[base + 26] = stVals[10];
      feats[base + 27] = inHand ? 1.0 : 0.0;
      feats[base + 28] = legalNow ? 1.0 : 0.0;
      feats[base + 29] = ticksWait;
      feats[base + 30] = twoTick ? 1.0 : 0.0;
      feats[base + 31] = 0.0;
      mask[o] = legalNow ? 1 : 0;
    }
    return [feats, mask];
  }

  function meleeAttackPos(p, n, t) {
    const x = n.pos[0], y = n.pos[1];
    const cells = footprint(x, y, n.big);
    const px = p.pos[0], py = p.pos[1];
    const d = chebyshevCells(px, py, cells);
    if (d > 3) return null;
    if (d === 1 && !diagonalOnly(px, py, cells)) return p.pos;
    if (!p.clock.canStep(t)) return null;

    const cellSet = new Set();
    for (let i = 0; i < cells.length; i++) cellSet.add(tileKey(cells[i][0], cells[i][1]));

    const openBeside = [];
    const seenB = new Set();
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < cells.length; i++) {
      for (let k = 0; k < 4; k++) {
        const bx = cells[i][0] + dirs[k][0], by = cells[i][1] + dirs[k][1];
        const bk = tileKey(bx, by);
        if (!cellSet.has(bk) && !seenB.has(bk) && PLAYER_WALK.has(bk)) {
          seenB.add(bk);
          openBeside.push([bx, by]);
        }
      }
    }

    let goal;
    if (openBeside.length) {
      let bestLen = Infinity;
      let bestC = openBeside[0];
      for (let i = 0; i < openBeside.length; i++) {
        const c = openBeside[i];
        const w = route(p.pos, c);
        const wLen = (w && w.length) ? w.length : 1000000;
        if (
          wLen < bestLen
          || (wLen === bestLen && (c[0] < bestC[0] || (c[0] === bestC[0] && c[1] < bestC[1])))
        ) {
          bestLen = wLen;
          bestC = c;
        }
      }
      goal = bestC;
    } else {
      let bestD = Infinity;
      let bestC = cells[0];
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        const cd = Math.max(Math.abs(c[0] - px), Math.abs(c[1] - py));
        if (
          cd < bestD
          || (cd === bestD && (c[0] < bestC[0] || (c[0] === bestC[0] && c[1] < bestC[1])))
        ) {
          bestD = cd;
          bestC = c;
        }
      }
      goal = bestC;
    }

    const nGoal = nearestPlayerTile(goal[0], goal[1]);
    const way = route(p.pos, nGoal);
    if (!way || way.length < 2) return null;
    const stop = Math.min(way.length, 3);
    for (let i = 1; i < stop; i++) {
      const tile = way[i];
      if (chebyshevCells(tile[0], tile[1], cells) === 1 && !diagonalOnly(tile[0], tile[1], cells)) {
        return tile;
      }
    }
    return null;
  }

  function rayThrustSecondaries(attackerPos, primary, aliveValues, t) {
    const px = attackerPos[0], py = attackerPos[1];
    const pCells = footprint(primary.pos[0], primary.pos[1], primary.big);
    let adj = null;
    for (let i = 0; i < pCells.length; i++) {
      if (Math.abs(pCells[i][0] - px) + Math.abs(pCells[i][1] - py) === 1) {
        adj = pCells[i];
        break;
      }
    }
    if (!adj) return [];
    const ux = adj[0] - px, uy = adj[1] - py;
    const r1 = tileKey(px + ux, py + uy);
    const r2 = tileKey(px + 2 * ux, py + 2 * uy);
    const r3 = tileKey(px + 3 * ux, py + 3 * uy);
    const cands = [];
    for (let i = 0; i < aliveValues.length; i++) {
      const m = aliveValues[i];
      if (m === primary || m.hp <= 0 || m.spawn > t) continue;
      const mx = m.pos[0], my = m.pos[1];
      let minF = 0;
      if (!m.big) {
        const mk = tileKey(mx, my);
        if (mk === r1) minF = 1;
        else if (mk === r2) minF = 2;
        else if (mk === r3) minF = 3;
      } else {
        const m0 = tileKey(mx, my), m1 = tileKey(mx, my + 1), m2 = tileKey(mx + 1, my), m3 = tileKey(mx + 1, my + 1);
        if (m0 === r1 || m1 === r1 || m2 === r1 || m3 === r1) minF = 1;
        else if (m0 === r2 || m1 === r2 || m2 === r2 || m3 === r2) minF = 2;
        else if (m0 === r3 || m1 === r3 || m2 === r3 || m3 === r3) minF = 3;
      }
      if (minF > 0) cands.push([minF, -m.spawn_ord, m]);
    }
    cands.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
    const out = [];
    for (let i = 0; i < Math.min(2, cands.length); i++) out.push(cands[i][2]);
    return out;
  }

  function projectedBossSpecInt(energy, timer, lightbearer, left) {
    const e = energy | 0;
    const l = left | 0;
    const tm = timer | 0;
    if (e >= 100 || l < tm) return Math.min(100, Math.max(0, e));
    const period = lightbearer ? 25 : 50;
    const timerEff = tm <= 0 ? period : tm;
    if (l < timerEff) return Math.min(100, Math.max(0, e));
    const nTicks = 1 + Math.floor((l - timerEff) / period);
    return Math.min(100, e + 10 * nTicks);
  }

  function teamDpsBudget(playersState, thrallObjs, t) {
    const pr = playersState.ranged, pm = playersState.mage;
    const chins = Math.max(0, pr.chins) + Math.max(0, pm.chins);
    const playersArr = [pr, pm];
    let hasBarrage = false;
    for (let i = 0; i < 2; i++) {
      const p = playersArr[i];
      if (
        (p.book.home === 'ancient'
          || p.book.swapped_to === 'ancient'
          || (p.book.home === 'lunar' && affordable(p.runes, 'spellbook swap')))
        && affordable(p.runes, 'ice barrage')
      ) {
        hasBarrage = true;
        break;
      }
    }
    const dps = TEAM_BASE_DPS + (hasBarrage ? BARRAGE_BONUS_DPS : 0.0);
    let readyBurst = 0.0;
    let bulwarkReserve = 0.0;
    let zoryaReserve = 0.0;
    for (let i = 0; i < 2; i++) {
      const p = playersArr[i];
      readyBurst += 0.5 * TEAM_BURST_HP * Math.max(0.0, 1.0 - Math.max(0, p.clock.next_attack - t) / 5.0);
      let hasBulw = false;
      for (let j = 0; j < p.weapons.length; j++) {
        if (BULWARKS.has(p.weapons[j])) { hasBulw = true; break; }
      }
      if (hasBulw) bulwarkReserve += BULWARK_SPEC_RESERVE * Math.floor(Math.max(0, p.energy.energy) / 50);
      if (p.zorya_charges > 0 && t <= p.zorya_expires) zoryaReserve += ZORYA_CHARGE_RESERVE * p.zorya_charges;
    }
    let thrallReserve = 0.0;
    for (let i = 0; i < thrallObjs.length; i++) {
      if (t < thrallObjs[i].expires) thrallReserve += THRALL_ACTIVE_RESERVE;
    }
    return [dps, readyBurst + CHIN_SPLASH_HP * chins + bulwarkReserve + zoryaReserve + thrallReserve];
  }

  function minBossTick(t, w, due, aliveValues, incMap, playersState, thrallObjs, wave1, waveCounts) {
    let lastD = t;
    const spans = [];   // [d_self, clear, is_dying_big]
    const hpItems = []; // [natural_clear_tick, required_hp]

    for (let i = 0; i < aliveValues.length; i++) {
      const n = aliveValues[i];
      let clear;
      if (n.hp <= 0) {
        const d = n.despawn !== null ? n.despawn : n.expire;
        clear = n.big ? d + 2 : d;
        spans.push([d, clear, !!n.big]);
        if (n.big) hpItems.push([d + 52, 16]);
      } else {
        const inc = incMap.get(n.key) || 0;
        const rem = Math.max(0, n.hp - inc);
        const killLb = rem === 0 ? t : (Math.max(t, n.spawn) + 1);
        if (n.big) {
          const dMin = Math.min(n.expire, killLb + 6);
          clear = Math.min(n.expire + 2, killLb + 8);
          spans.push([clear, clear, false]);
          if (rem > 0) hpItems.push([n.expire + 2, rem]);
          hpItems.push([dMin + 52, 16]);
        } else {
          clear = Math.min(n.expire, killLb + 1);
          spans.push([clear, clear, false]);
          if (rem > 0) hpItems.push([n.expire, rem]);
        }
      }
      if (clear > lastD) lastD = clear;
    }

    if (w <= 31) {
      const simSpans = spans.slice();
      let wt = due;
      for (let u = w; u <= 31; u++) {
        const cap = capFor(u);
        while (true) {
          let cnt = 0;
          for (let j = 0; j < simSpans.length; j++) {
            const sp = simSpans[j];
            if (wt < sp[0]) cnt += 1;
            else if (sp[2] && wt < sp[1]) cnt += 2;
          }
          if (cnt < cap) break;
          wt += CYCLE;
        }
        const wc = waveCounts[String(u)];
        const ns = wc[0], nb = wc[1];
        for (let k = 0; k < ns; k++) simSpans.push([wt + 2, wt + 2, false]);
        if (ns) hpItems.push([wt + 52, 8 * ns]);
        for (let k = 0; k < nb; k++) simSpans.push([wt + 9, wt + 9, false]);
        if (nb) {
          hpItems.push([wt + 57, 16 * nb]);
          hpItems.push([wt + 59, 16 * nb]);
        }
        if (u === 30) lastD = Math.max(lastD, wt + 11);
        if (u === 31) lastD = Math.max(lastD, wt + 3);
        if (u < 31) wt += CYCLE * (NATURAL_GAPS[u] || 0);
      }
    }

    if (hpItems.length) {
      const [dps, reserve] = teamDpsBudget(playersState, thrallObjs, t);
      while (true) {
        let req = 0;
        let nextExp = Infinity;
        for (let i = 0; i < hpItems.length; i++) {
          const item = hpItems[i];
          if (item[0] > lastD) {
            req += item[1];
            if (item[0] < nextExp) nextExp = item[0];
          }
        }
        const avail = Math.max(0, lastD - t) * dps + reserve;
        if (avail >= req) break;
        const step = Math.max(1, Math.trunc((req - avail) / dps));
        lastD = Math.min(lastD + step, nextExp);
      }
    }
    return bossSpawn(lastD, wave1);
  }

  function inferHumanSpellbook(role, playerSpells, playerAttacks) {
    const lunarCodes = new Set([1, 5, 6, 7, 14]);
    const arceuusCodes = new Set([8, 15, 16, 17]);
    let hasLunar = false, hasArceuus = false, hasBarrage = false;
    for (let i = 0; i < playerSpells.length; i++) {
      const code = playerSpells[i][1];
      if (lunarCodes.has(code)) hasLunar = true;
      if (arceuusCodes.has(code)) hasArceuus = true;
      if (code === 99) hasBarrage = true;
    }
    for (let i = 0; i < playerAttacks.length; i++) {
      const a = playerAttacks[i];
      if (BARRAGES.has(a[8]) || BARRAGE_ONLY.has(a[2])) { hasBarrage = true; break; }
    }

    let home;
    if (hasLunar) home = 'lunar';
    else if (hasBarrage) home = 'ancient';
    else if (hasArceuus) home = 'arceuus';
    else home = BOOK_DEFAULT[role];

    let preSwappedTo = null;
    if (home === 'lunar') {
      let firstSbs = 1e9, firstArc = 1e9, firstBar = 1e9;
      for (let i = 0; i < playerSpells.length; i++) {
        const [st, code] = playerSpells[i];
        if (code === 1 && st < firstSbs) firstSbs = st;
        if (arceuusCodes.has(code) && st < firstArc) firstArc = st;
        if (code === 99 && st < firstBar) firstBar = st;
      }
      for (let i = 0; i < playerAttacks.length; i++) {
        const a = playerAttacks[i];
        if ((BARRAGES.has(a[8]) || BARRAGE_ONLY.has(a[2])) && a[0] < firstBar) firstBar = a[0];
      }
      if (firstArc < firstSbs && firstArc <= firstBar) preSwappedTo = 'arceuus';
      else if (firstBar < firstSbs) preSwappedTo = 'ancient';
    }
    return [home, preSwappedTo];
  }

  function sbsTargetBook(t, playerSpells, playerAttacks, p) {
    let nextArc = 1e9, nextBar = 1e9;
    for (let i = 0; i < playerSpells.length; i++) {
      const [st, code] = playerSpells[i];
      if (st <= t) continue;
      if ((code === 8 || code === 15 || code === 16 || code === 17) && st < nextArc) nextArc = st;
      if (code === 99 && st < nextBar) nextBar = st;
    }
    for (let i = 0; i < playerAttacks.length; i++) {
      const a = playerAttacks[i];
      if (a[0] <= t) continue;
      if ((BARRAGES.has(a[8]) || BARRAGE_ONLY.has(a[2])) && a[0] < nextBar) nextBar = a[0];
    }
    if (nextBar < nextArc) return 'ancient';
    if (nextArc < 1e9) return 'arceuus';
    if (affordable(p.runes, 'ice barrage') && !arceuusUseful(p, t + 4, t)) return 'ancient';
    return 'arceuus';
  }

  function matchOptionIdx(p, wid, atkType) {
    const isBarrage = BARRAGES.has(atkType) || BARRAGE_ONLY.has(wid);
    if (isBarrage) {
      for (let i = 0; i < p.options.length; i++) {
        if (p.options[i].mode === OPT_MODE_BARRAGE) return [i, OPT_MODE_BARRAGE];
      }
      return [-1, OPT_MODE_BARRAGE];
    }
    if (OBLIGATORS.has(wid) && atkType === OBLIGATOR_THRUST) {
      for (let i = 0; i < p.options.length; i++) {
        if (p.options[i].wid === wid && p.options[i].mode === OPT_MODE_THRUST) return [i, OPT_MODE_THRUST];
      }
      return [-1, OPT_MODE_THRUST];
    }
    if (SPECIALS[wid] != null && atkType === SPECIALS[wid]) {
      for (let i = 0; i < p.options.length; i++) {
        if (p.options[i].wid === wid && p.options[i].mode === OPT_MODE_SPECIAL) return [i, OPT_MODE_SPECIAL];
      }
      return [-1, OPT_MODE_SPECIAL];
    }
    const modeOut = (wid === 34725 && atkType === 127) ? MODE_ZORYA_EMPOWERED : OPT_MODE_BASIC;
    for (let i = 0; i < p.options.length; i++) {
      if (p.options[i].wid === wid && p.options[i].mode === OPT_MODE_BASIC) return [i, modeOut];
    }
    return [-1, modeOut];
  }

  function buildMasksForRecon(p, partner, obs, rows, incMap, ragged, bLb, t) {
    const ok = obs.option_target_mask; // Uint8Array(24 * 48)
    const targetMask = new Uint8Array(MAX_NYLOS);
    let hasTarget = false;
    for (let i = 0; i < MAX_NYLOS; i++) {
      for (let o = 0; o < MAX_OPTIONS; o++) {
        if (ok[o * MAX_NYLOS + i]) { targetMask[i] = 1; hasTarget = true; break; }
      }
    }
    const optionMask = new Uint8Array(MAX_OPTIONS);
    if (hasTarget) {
      for (let o = 0; o < MAX_OPTIONS; o++) {
        const base = o * MAX_NYLOS;
        for (let i = 0; i < MAX_NYLOS; i++) {
          if (ok[base + i]) { optionMask[o] = 1; break; }
        }
      }
    } else {
      for (let o = 0; o < MAX_OPTIONS; o++) optionMask[o] = obs.option_mask[o];
    }

    if (p.clock.inSbsInputLock(t)) {
      const kindMask = new Uint8Array([1, 0, 0]);
      const moveMask = new Uint8Array(MOVES.length); moveMask[0] = 1;
      const utilityMask = new Uint8Array(10); utilityMask[0] = 1;
      const prayerMask = new Uint8Array(4);
      if (p.clock.inSbsPrayerLock(t)) {
        const pi = PRAYERS.indexOf(p.prayer);
        prayerMask[pi >= 0 ? pi : 0] = 1;
      } else {
        prayerMask.fill(1);
      }
      const lbMask = new Uint8Array([p.lightbearer ? 0 : 1, p.lightbearer ? 1 : 0]);
      return {
        kind: kindMask, target: targetMask, option: optionMask,
        move: moveMask, utility: utilityMask, prayer: prayerMask, lightbearer: lbMask,
      };
    }

    let moveMask;
    if (!p.clock.canStep(t)) {
      moveMask = new Uint8Array(MOVES.length); moveMask[0] = 1;
    } else {
      const pre = REACHABLE_MOVES.get(tileKey(p.pos[0], p.pos[1]));
      if (pre) {
        moveMask = new Uint8Array(pre);
      } else {
        moveMask = new Uint8Array(MOVES.length);
        moveMask.fill(1);
      }
    }

    let hasUndoomed = false;
    for (let i = 0; i < rows.length; i++) {
      const n = rows[i];
      if (n.hp > 0 && n.spawn <= t && (incMap.get(n.key) || 0) < n.hp && !ragged.has(p.name + '|' + n.key)) {
        hasUndoomed = true;
        break;
      }
    }
    const kindMask = new Uint8Array([
      !(hasUndoomed && hasTarget) ? 1 : 0,
      hasTarget ? 1 : 0,
      1,
    ]);

    const utilityMask = new Uint8Array(10);
    utilityMask[0] = 1;
    const chargeRunning = !!(p.energy.charge && t <= p.energy.charge[0]);
    utilityMask[1] = (t >= p.thrall_ready && p.book.canCast('arceuus', t) && affordable(p.runes, 'thrall')) ? 1 : 0;
    const canSwap = p.book.home === 'lunar' && p.book.canCast('lunar', t) && affordable(p.runes, 'spellbook swap');
    utilityMask[2] = (canSwap && affordable(p.runes, 'ice barrage')) ? 1 : 0;
    utilityMask[3] = (canSwap && arceuusUseful(p, t + 4, t)) ? 1 : 0;
    utilityMask[4] = (p.book.canCast('arceuus', t) && affordable(p.runes, 'death charge') && !chargeRunning) ? 1 : 0;
    utilityMask[5] = (
      p.book.canCast('lunar', t) && p.energy.energy >= 100
      && partner.energy.energy < 100 && p.hp > 10 && affordable(p.runes, 'energy transfer')
    ) ? 1 : 0;
    utilityMask[6] = (p.book.canCast('lunar', t) && t >= p.venge_ready && !p.venged && affordable(p.runes, 'vengeance')) ? 1 : 0;
    utilityMask[7] = (p.book.canCast('lunar', t) && t >= p.venge_ready && !partner.venged && affordable(p.runes, 'vengeance other')) ? 1 : 0;
    utilityMask[8] = (p.name === 'mage' && p.redemption_left > 0 && p.hp >= 2 && p.hp <= 19) ? 1 : 0;
    utilityMask[9] = (
      p.heal_other_left > 0 && p.book.canCast('lunar', t) && affordable(p.runes, 'heal other')
      && p.hp >= 12 && partner.hp < PLAYER_HP
      && Math.max(Math.abs(p.pos[0] - partner.pos[0]), Math.abs(p.pos[1] - partner.pos[1])) <= 10
      && hasLineOfSight(p.pos[0], p.pos[1], partner.pos[0], partner.pos[1])
    ) ? 1 : 0;

    const prayerMask = new Uint8Array([1, 1, 1, 1]);
    let lbMask;
    if (!p.gear_has_lb) {
      lbMask = new Uint8Array([1, 0]);
    } else if (p.lightbearer && p.energy.energy < 100 && p.energy.timer > 0 && p.energy.timer < 25 && (bLb - t >= p.energy.timer)) {
      lbMask = new Uint8Array([0, 1]);
    } else {
      lbMask = new Uint8Array([1, 1]);
    }

    return {
      kind: kindMask, target: targetMask, option: optionMask,
      move: moveMask, utility: utilityMask, prayer: prayerMask, lightbearer: lbMask,
    };
  }

  function applyIntentToObs(obsSecond, firstAct, firstInLock, rows) {
    const players = new Float32Array(obsSecond.players);
    const nylos = new Float32Array(obsSecond.nylos);
    const pOff = PLAYER_FEATURES; // row 1 = partner
    players[pOff + 59] = 1.0; // moved_first
    if (firstInLock) {
      players[pOff + 60] = 1.0;
    } else {
      const k = firstAct.k | 0;
      players[pOff + 60 + k] = 1.0;
      if (k === 1) {
        const st = firstAct.style;
        if (st === 'melee') players[pOff + 63] = 1.0;
        else if (st === 'range') players[pOff + 64] = 1.0;
        else if (st === 'mage') players[pOff + 65] = 1.0;
        const area = firstAct.area;
        if (area === 'chins' || area === 'barrage') players[pOff + 66] = 1.0;
        else if (area === 'bash') players[pOff + 67] = 1.0;
        else if (area === 'line') players[pOff + 68] = 1.0;
        if (firstAct.m === OPT_MODE_SPECIAL) players[pOff + 69] = 1.0;
        const rid = firstAct.rid;
        if (rid != null) {
          for (let i = 0; i < rows.length; i++) {
            if (rows[i].rid === rid) {
              nylos[i * NYLO_FEATURES + 20] = 1.0;
              break;
            }
          }
        }
      }
      const u = firstAct.u | 0;
      if (u === 9) players[pOff + 70] = 1.0;
      else if (u === 7) players[pOff + 71] = 1.0;
      else if (u === 8) players[pOff + 72] = 1.0;
    }
    return {
      nylos,
      mask: obsSecond.mask,
      players,
      room: obsSecond.room,
      waves: obsSecond.waves,
      wave_mask: obsSecond.wave_mask,
      options: obsSecond.options,
      option_mask: obsSecond.option_mask,
      option_target_mask: obsSecond.option_target_mask,
    };
  }

  function formatActionLabel(k, wid, mode, mv, u, targetLbl, weaponMeta) {
    if (k === 1) {
      const wm = wid != null ? weaponMeta[String(wid)] : null;
      const short = wm ? wm.short : (wid != null ? ('#' + wid) : 'Atk');
      let prefix, badge;
      if (mode === OPT_MODE_BARRAGE) { prefix = 'Barrage'; badge = 'Barrage'; }
      else if (mode === MODE_ZORYA_EMPOWERED) { prefix = 'Flow 2t'; badge = 'Flow 2t'; }
      else if (mode === OPT_MODE_THRUST) { prefix = 'Thrust'; badge = 'Thrust'; }
      else if (mode === OPT_MODE_SPECIAL) { prefix = short + ' spec'; badge = short + ' spec'; }
      else { prefix = short; badge = short; }
      return [prefix + ' -> ' + (targetLbl || 'nylo'), badge];
    }
    if (k === 2) {
      const pair = (mv >= 0 && mv < MOVES.length) ? MOVES[mv] : [0, 0];
      const dx = pair[0], dy = pair[1];
      const fmtD = v => (v >= 0 ? '+' + v : String(v));
      return [mv === 0 ? 'Stay' : ('Move (' + fmtD(dx) + ',' + fmtD(dy) + ')'), 'Move'];
    }
    if (u !== 0 && u >= 0 && u < UTILITY_LABELS.length) {
      return [UTILITY_LABELS[u], UTILITY_BADGES[u]];
    }
    return ['Continue', 'Wait'];
  }

  function unpackAttack(a) {
    return [
      a[0] | 0, a[1] | 0, a[2] | 0, a[3] | 0,
      a[4] | 0, a[5] | 0, a[6] | 0, a[7] | 0,
      a.length > 8 ? (a[8] | 0) : 0,
    ];
  }

  function buildEpisodeObs(payload, tables, settings) {
    const s = settings || {};
    const nameToWid = Object.assign({}, tables.name_to_wid || {});
    const weaponMeta = tables.weapon_meta || {};
    const det = detectSourceAndRoles(payload, tables);
    const isSimulated = det.isSimulated;
    const roleMap = det.roleMap;
    const caveats = det.caveats;
    const sourceKind = isSimulated ? 'simulated' : 'blert_human';

    const wave1 = payload.wave1 != null ? (payload.wave1 | 0) : 4;
    const waves = {};
    const wavesRaw = payload.waves || {};
    for (const wk in wavesRaw) waves[parseInt(wk, 10)] = wavesRaw[wk] | 0;
    const checks = payload.checks || [];
    const stallSet = new Set();
    for (let i = 0; i < checks.length; i++) {
      const c = checks[i];
      if (c.length >= 6 && c[5] === 'stall') stallSet.add(c[0] | 0);
    }
    const stallTicks = Array.from(stallSet).sort((a, b) => a - b);

    const nylosRaw = payload.nylos || [];
    const tStart = Math.max(0, wave1 - 4);
    let tEnd;
    if (payload.last_despawn != null) {
      tEnd = payload.last_despawn | 0;
    } else if (nylosRaw.length) {
      tEnd = tStart;
      for (let i = 0; i < nylosRaw.length; i++) {
        const n = nylosRaw[i];
        const e = n.despawn != null ? (n.despawn | 0) : ((n.spawn | 0) + n.path.length - 1);
        if (e > tEnd) tEnd = e;
      }
    } else {
      tEnd = tStart;
    }
    const t1Bound = payload.t1 != null ? (payload.t1 | 0) : tEnd;
    tEnd = Math.max(tStart, Math.min(tEnd, t1Bound));
    const nTicks = tEnd - tStart + 1;

    // Index attacks, spells, thralls, positions, status
    const atkPlayers = payload.attack_players || [];
    const rawAttacks = [];
    const attacksByTick = new Map();
    const attacksByPlayer = {};
    const attacksByRid = new Map();
    const payloadAttacks = payload.attacks || [];
    for (let i = 0; i < payloadAttacks.length; i++) {
      const atk = unpackAttack(payloadAttacks[i]);
      rawAttacks.push(atk);
      let bt = attacksByTick.get(atk[0]);
      if (!bt) { bt = []; attacksByTick.set(atk[0], bt); }
      bt.push(atk);
      let br = attacksByRid.get(atk[3]);
      if (!br) { br = []; attacksByRid.set(atk[3], br); }
      br.push(atk);
      if (atk[1] >= 0 && atk[1] < atkPlayers.length) {
        const ap = atkPlayers[atk[1]];
        if (!attacksByPlayer[ap]) attacksByPlayer[ap] = [];
        attacksByPlayer[ap].push(atk);
      }
    }

    const spellsByTickPlayer = new Map();
    const spellsByPlayer = {};
    const payloadSpells = payload.spells || [];
    for (let i = 0; i < payloadSpells.length; i++) {
      const sp = payloadSpells[i];
      const st = sp[0] | 0, spName = String(sp[1]), spCode = sp[2] | 0;
      const k = st + '|' + spName;
      let lst = spellsByTickPlayer.get(k);
      if (!lst) { lst = []; spellsByTickPlayer.set(k, lst); }
      lst.push(spCode);
      if (!spellsByPlayer[spName]) spellsByPlayer[spName] = [];
      spellsByPlayer[spName].push([st, spCode]);
    }

    const thrallShotsByRid = new Map();
    const payloadThAtks = payload.thrall_attacks || [];
    for (let i = 0; i < payloadThAtks.length; i++) {
      const th = payloadThAtks[i];
      const thT = th[0] | 0;
      const owner = String(th[1]);
      const rid = th[2] | 0;
      const dmg = th[3] != null ? (th[3] | 0) : 0;
      const land = th[4] != null ? (th[4] | 0) : (thT + 1);
      let lst = thrallShotsByRid.get(rid);
      if (!lst) { lst = []; thrallShotsByRid.set(rid, lst); }
      lst.push([thT, owner, rid, dmg, land]);
    }

    const thrallTrackByPlayer = {};
    const payloadThTrack = payload.thrall_track || {};
    for (const pname in payloadThTrack) {
      const rows = payloadThTrack[pname];
      const mp = new Map();
      for (let i = 0; i < rows.length; i++) mp.set(rows[i][0] | 0, [rows[i][1] | 0, rows[i][2] | 0]);
      thrallTrackByPlayer[pname] = mp;
    }

    const posMaps = {};
    const payloadPlayers = payload.players || {};
    for (const pname in payloadPlayers) {
      const track = payloadPlayers[pname];
      const mp = new Map();
      for (let i = 0; i < track.length; i++) mp.set(track[i][0] | 0, [track[i][1] | 0, track[i][2] | 0]);
      posMaps[pname] = mp;
    }

    const statusMap = payload.status || {};
    const payloadWeapons = payload.weapons || {};

    const pillarHpRows = (Array.isArray(payload.pillar_hp) && payload.pillar_hp.length > 0) ? payload.pillar_hp : null;
    const hasExactPillars = !!pillarHpRows;
    if (!isSimulated && !hasExactPillars) {
      caveats.push({
        field: 'pillar_hp',
        mode: 'estimated',
        detail: 'Estimated from parked non-aggro nylos (~1/3 HP/tick) starting at 280 HP',
      });
    }

    // Pre-index nylos & deterministic sequences
    const spawnSeqs = tables.spawn_sequences || {};
    const nylosByRid = new Map();
    const nyloMeta = [];
    for (let idx = 0; idx < nylosRaw.length; idx++) {
      const n = nylosRaw[idx];
      const rid = n.rid | 0;
      nylosByRid.set(rid, n);
      const big = !!n.big;
      const spawnT = n.spawn | 0;
      const despawnT = n.despawn != null ? (n.despawn | 0) : null;
      const path = n.path;
      const endT = despawnT !== null ? despawnT : (spawnT + path.length);
      const wave = n.wave != null ? (n.wave | 0) : 0;
      const slot = n.slot != null ? String(n.slot) : 'split';
      const isSplit = !!n.split;
      let seq = null;
      if (!isSplit) {
        const rawSeq = spawnSeqs[wave + ':' + slot];
        if (rawSeq && rawSeq.length) {
          seq = rawSeq.map(e => [String(e[0]), e[1] | 0]);
        }
      }
      if (seq === null && !isSplit && n.styles && n.styles.length) {
        seq = [];
        for (let j = 0; j < n.styles.length; j++) {
          const ts = n.styles[j][0], st = n.styles[j][1];
          if (st) seq.push([String(st), Math.max(0, (ts | 0) - spawnT)]);
        }
      }
      nyloMeta.push({
        n,
        rid,
        key: isSplit ? (wave + ':' + slot + ':split:' + rid) : (wave + ':' + slot),
        big,
        spawn: spawnT,
        expire: spawnT + (big ? LIFE_BIG : LIFE_SMALL),
        despawn: despawnT,
        end_t: endT,
        hp0: n.hp0 != null ? (n.hp0 | 0) : null,
        hp_max: n.hp_max != null ? (n.hp_max | 0) : (big ? 16 : 8),
        path,
        seq,
        aggro: !!n.aggro,
        pillar: n.pillar || null,
        label: n.label ? String(n.label) : ('nylo ' + rid),
        wave,
        slot,
        split: isSplit,
        spawn_ord: idx,
      });
    }
    nyloMeta.sort((a, b) =>
      (a.spawn - b.spawn)
      || (a.wave - b.wave)
      || (a.slot < b.slot ? -1 : a.slot > b.slot ? 1 : 0)
      || ((a.split ? 1 : 0) - (b.split ? 1 : 0))
      || (a.rid - b.rid)
    );

    // Initialize both players
    const redemptionCap = s.redemption_cap != null ? (s.redemption_cap | 0) : 2;
    const healOtherCap = s.heal_other_cap != null ? (s.heal_other_cap | 0) : 1;
    const playersState = {};
    const unmodeledAll = new Set();
    const inferredBooksDesc = [];
    const missingHpRoles = [];
    const roles = ['ranged', 'mage'];

    for (let ri = 0; ri < 2; ri++) {
      const role = roles[ri];
      const pname = roleMap[role];
      const pStatus = statusMap[pname] || [];
      const st0 = statusAt(pStatus, tStart);
      const pPosMap = posMaps[pname] || new Map();
      const pos0 = isSimulated ? START[role].slice() : (pPosMap.get(tStart) || START[role]).slice();

      let wList = [];
      const seenW = new Set();
      if (isSimulated) {
        const baseW = (s.weapon_ids && s.weapon_ids[role]) ? s.weapon_ids[role] : tables.default_weapons[role];
        for (let i = 0; i < baseW.length; i++) {
          const w = baseW[i] | 0;
          wList.push(w);
          seenW.add(w);
        }
        const pAtks = attacksByPlayer[pname] || [];
        for (let i = 0; i < pAtks.length; i++) {
          const w = pAtks[i][2];
          if (w !== 0 && !seenW.has(w)) { wList.push(w); seenW.add(w); }
        }
      } else {
        if (st0 && st0.length > 6) {
          const w0 = wornWeaponWid(st0[6], nameToWid);
          if (w0 && !seenW.has(w0)) { wList.push(w0); seenW.add(w0); }
        }
        const pAtks = attacksByPlayer[pname] || [];
        for (let i = 0; i < pAtks.length; i++) {
          const w = pAtks[i][2];
          if (w !== 0 && !seenW.has(w)) { wList.push(w); seenW.add(w); }
        }
        for (let i = 0; i < pStatus.length; i++) {
          const row = pStatus[i];
          if (row.length > 6 && row[6]) {
            const ww = wornWeaponWid(row[6], nameToWid);
            if (ww && !seenW.has(ww)) { wList.push(ww); seenW.add(ww); }
          }
        }
        if (!wList.length) wList = tables.default_weapons[role].slice();
      }

      const [opts, unmod] = enumerateOptionsFromTables(wList, role, tables);
      for (let i = 0; i < unmod.length; i++) unmodeledAll.add(unmod[i]);

      let initWeapon;
      if (isSimulated) {
        initWeapon = wList[0] | 0;
      } else {
        const w0 = (st0 && st0.length > 6) ? wornWeaponWid(st0[6], nameToWid) : null;
        initWeapon = (w0 != null ? w0 : wList[0]) | 0;
      }

      let initHp;
      if (isSimulated) {
        if (role === 'mage' && st0 && st0.length > 3 && st0[3] != null) initHp = st0[3] | 0;
        else initHp = PLAYER_HP;
      } else {
        let firstHp = null;
        for (let i = 0; i < pStatus.length; i++) {
          if (pStatus[i].length > 3 && pStatus[i][3] != null) { firstHp = pStatus[i][3] | 0; break; }
        }
        if (firstHp !== null) {
          initHp = (st0 && st0.length > 3 && st0[3] != null) ? (st0[3] | 0) : firstHp;
        } else {
          initHp = PLAYER_HP;
          missingHpRoles.push(pname);
        }
      }

      let book, runes, initChins, gearHasLb, homeBook;
      const hasChins = wList.some(w => CHINCHOMPAS.has(w));
      if (isSimulated) {
        homeBook = (s.books && s.books[role]) ? s.books[role] : 'lunar';
        book = new Spellbook(homeBook);
        if (st0 && st0.length > 2 && typeof st0[2] === 'string' && st0[2].indexOf('(swap)') >= 0) {
          const swTarget = st0[2].split(/\s+/)[0].trim().toLowerCase();
          if (swTarget === 'arceuus' || swTarget === 'ancient') {
            book.swapped_to = swTarget;
            book.swapped_until = 190;
            book.swap_flip_at = -1;
          }
        }
        runes = Object.assign({}, (s.runes && s.runes[role]) ? s.runes[role] : tables.default_runes[role]);
        initChins = hasChins ? (s.chins != null ? (s.chins | 0) : CHINS_DEFAULT) : 0;
        gearHasLb = true;
      } else {
        const [hb, preSw] = inferHumanSpellbook(role, spellsByPlayer[pname] || [], attacksByPlayer[pname] || []);
        homeBook = hb;
        book = new Spellbook(homeBook);
        if (preSw !== null) {
          book.swapped_to = preSw;
          book.swapped_until = 190;
          book.swap_flip_at = -1;
        }
        inferredBooksDesc.push(pname + '=' + homeBook + (preSw ? (' (pre-swap ' + preSw + ')') : ''));
        runes = Object.assign({}, (role === 'mage' && homeBook === 'ancient') ? tables.ancient_mage_runes : tables.default_runes[role]);
        initChins = hasChins ? CHINS_DEFAULT : 0;
        gearHasLb = true;
      }

      const pObj = {
        name: role,
        rec_name: pname,
        pos: pos0,
        weapon: initWeapon,
        weapons: wList.slice(),
        options: opts,
        hp: initHp,
        prayer: null,
        offensive: 'mage',
        lightbearer: false,
        gear_has_lb: gearHasLb,
        energy: new Energy(100, false),
        book,
        clock: new Clock(),
        thrall_ready: 0,
        thrall_until: 0,
        thrall_pos: null,
        venged: false,
        venge_ready: 0,
        zorya_charges: 0,
        zorya_expires: -1,
        chins: initChins,
        runes,
        redemption_left: role === 'mage' ? redemptionCap : 0,
        heal_other_left: healOtherCap,
      };

      if (isSimulated) {
        if (st0 && st0.length > 8 && st0[8] && st0[8].length) {
          for (let i = 0; i < st0[8].length; i++) {
            if (String(st0[8][i]).toLowerCase().indexOf('vengeance') >= 0) { pObj.venged = true; break; }
          }
        } else {
          pObj.venged = true;
        }
      } else {
        if (st0 && st0.length > 5 && st0[5]) {
          const [prot0, off0] = parsePrayers(st0[5]);
          pObj.prayer = prot0;
          if (off0 !== null) pObj.offensive = off0;
        }
        if (st0 && st0.length > 6 && st0[6]) {
          pObj.lightbearer = hasLightbearerWorn(st0[6]);
          pObj.energy.wear(pObj.lightbearer);
        }
        if (homeBook === 'lunar') pObj.venged = true;
      }
      playersState[role] = pObj;
    }

    if (!isSimulated) {
      caveats.push({
        field: 'special_energy',
        mode: 'reconstructed',
        detail: 'Reconstructed forward from 100% start, observed specials, Death Charge, Energy Transfer, and Lightbearer',
      });
      if (missingHpRoles.length) {
        caveats.push({
          field: 'partner_hp',
          mode: 'assumed',
          detail: 'HP unavailable in recording for ' + missingHpRoles.join(', ') + '; assumed 99 HP',
        });
      } else {
        caveats.push({
          field: 'partner_hp',
          mode: 'assumed',
          detail: 'Partner HP inferred from player update rows where available',
        });
      }
      caveats.push({
        field: 'runes_chins',
        mode: 'assumed',
        detail: 'Rune pouch and chinchompa counts assumed from standard duo defaults and decremented on casts/throws',
      });
      caveats.push({
        field: 'spellbook',
        mode: 'inferred',
        detail: 'Inferred home spellbooks from observed casts: ' + inferredBooksDesc.join(', '),
      });
      if (unmodeledAll.size > 0) {
        const sortedU = Array.from(unmodeledAll).sort((a, b) => a - b);
        caveats.push({
          field: 'unmodeled_weapon',
          mode: 'assumed',
          detail: 'Style-fallback combat features used for non-catalog weapon(s): [' + sortedU.join(', ') + ']',
        });
      }
    }

    const ragged = new Set();
    const estPillars = {NW: PILLAR_HP, NE: PILLAR_HP, SW: PILLAR_HP, SE: PILLAR_HP};

    const bLbList = new Array(nTicks);
    const obsPreByRole = {ranged: new Array(nTicks), mage: new Array(nTicks)};
    const obsPolByRole = {ranged: new Array(nTicks), mage: new Array(nTicks)};
    const masksByRole = {ranged: new Array(nTicks), mage: new Array(nTicks)};
    const actualByRole = {ranged: new Array(nTicks), mage: new Array(nTicks)};
    const tickMeta = new Array(nTicks);

    function nyloPosAt(m, tick) {
      const idx = Math.min(Math.max(0, tick - m.spawn), m.path.length - 1);
      const step = m.path[idx];
      return [step[0] | 0, step[1] | 0, step[2] | 0, step[3] | 0];
    }
    function nyloHpPre(m, tick) {
      if (tick <= m.spawn) return m.hp_max;
      const idx = Math.min(Math.max(0, tick - 1 - m.spawn), m.path.length - 1);
      return m.path[idx][3] | 0;
    }

    const dcRe = /death charge\s*\((\d+)\)/i;

    for (let tickIdx = 0; tickIdx < nTicks; tickIdx++) {
      const t = tStart + tickIdx;

      // Expire Zorya charges before tick t observations
      for (let ri = 0; ri < 2; ri++) {
        const p = playersState[roles[ri]];
        if (p.zorya_charges > 0 && t > p.zorya_expires) {
          p.zorya_charges = 0;
          p.zorya_expires = -1;
        }
      }

      // 1. Wave / due / stalls at start of tick t
      const waveTickNow = {};
      let lastW = 0;
      for (const wkStr in waves) {
        const wNum = parseInt(wkStr, 10);
        if (waves[wNum] <= t) {
          waveTickNow[wNum] = waves[wNum];
          if (wNum > lastW) lastW = wNum;
        }
      }
      const curWave = lastW + 1;
      let stallsNow = 0;
      let stalledDue = -1;
      for (let i = 0; i < checks.length; i++) {
        const c = checks[i];
        if (c.length >= 6 && c[5] === 'stall' && (c[0] | 0) <= t) {
          stallsNow++;
          if ((c[1] | 0) === curWave) {
            const d = (c[0] | 0) + CYCLE;
            if (d > stalledDue) stalledDue = d;
          }
        }
      }
      let dueNow;
      if (curWave === 1) {
        dueNow = wave1;
      } else if (curWave <= 31) {
        const baseDue = waveTickNow[lastW] + CYCLE * (NATURAL_GAPS[lastW] || 0);
        dueNow = Math.max(baseDue, stalledDue);
        if (t > dueNow) {
          dueNow += Math.floor((t - dueNow + CYCLE - 1) / CYCLE) * CYCLE;
        }
      } else {
        dueNow = waveTickNow[31] != null ? waveTickNow[31] : t;
      }

      // 2. Pillar HP at tick t
      const pillarsNow = hasExactPillars ? pillarHpStepLookup(pillarHpRows, t) : {
        NW: estPillars.NW, NE: estPillars.NE, SW: estPillars.SW, SE: estPillars.SE,
      };

      // 3. Present nylos at tick t (pre-action)
      const aliveValues = [];
      const incMap = new Map();
      const rows = [];
      const rowByRid = new Map();
      const prPos = playersState.ranged.pos;
      const pmPos = playersState.mage.pos;

      for (let i = 0; i < nyloMeta.length; i++) {
        const m = nyloMeta[i];
        if (t < m.spawn || t >= m.end_t) continue;
        const [x, y, npcId] = nyloPosAt(m, t);
        const hpPre = nyloHpPre(m, t);
        const style = STYLE_OF[npcId] || 'melee';
        const isAggro = AGGRO_FORM.has(npcId) || m.aggro;
        let chases = null;
        if (isAggro) {
          const cells = footprint(x, y, m.big);
          const dr = chebyshevCells(prPos[0], prPos[1], cells);
          const dm = chebyshevCells(pmPos[0], pmPos[1], cells);
          chases = dr <= dm ? 'ranged' : 'mage';
        }
        const hp0Pre = (m.hp0 !== null && m.hp0 < t) ? m.hp0 : null;
        const desp = hpPre <= 0 ? m.despawn : null;
        const proxy = {
          rid: m.rid, key: m.key, big: m.big, hp: Math.max(0, hpPre),
          spawn: m.spawn, expire: m.expire, despawn: desp, hp0: hp0Pre,
          pos: [x, y], style, seq: m.seq, chases, aggro: isAggro,
          pillar: m.pillar, spawn_ord: m.spawn_ord, label: m.label,
          wave: m.wave, slot: m.slot, split: m.split,
        };
        aliveValues.push(proxy);

        let inc = 0;
        const rAtks = attacksByRid.get(m.rid);
        if (rAtks) {
          for (let j = 0; j < rAtks.length; j++) {
            const a = rAtks[j];
            if (a[0] < t && t <= a[5]) {
              inc += a[6] >= 0 ? a[6] : (m.big ? 6 : 4);
            }
          }
        }
        const thShots = thrallShotsByRid.get(m.rid);
        if (thShots) {
          for (let j = 0; j < thShots.length; j++) {
            const th = thShots[j];
            if (th[0] < t && t <= th[4]) inc += Math.max(0, th[3]);
          }
        }
        incMap.set(proxy.key, inc);
        if (rows.length < MAX_NYLOS) {
          rowByRid.set(m.rid, rows.length);
          rows.push(proxy);
        }
      }

      // Active thralls at tick t
      const thrallObjs = [];
      const thrallAtPos = {};
      for (let ri = 0; ri < 2; ri++) {
        const role = roles[ri];
        const p = playersState[role];
        if (t < p.thrall_until) {
          const trMap = thrallTrackByPlayer[p.rec_name];
          const tpos = (trMap && trMap.get(t - 1)) || p.thrall_pos || (trMap && trMap.get(t)) || p.pos;
          thrallAtPos[role] = tpos;
          thrallObjs.push({owner: role, expires: p.thrall_until, pos: tpos});
        }
      }

      const bLb = minBossTick(t, curWave, dueNow, aliveValues, incMap, playersState, thrallObjs, wave1, tables.wave_counts);
      bLbList[tickIdx] = bLb;

      // Wave lookahead & room vector
      const wavesArr = new Float32Array(WAVE_LOOKAHEAD * WAVE_FEATURES);
      const waveMask = new Uint8Array(WAVE_LOOKAHEAD);
      let dueTicks = Math.max(0, dueNow - t);
      for (let k = 0; k < WAVE_LOOKAHEAD; k++) {
        const wk = curWave + k;
        if (wk >= 1 && wk <= 31) {
          const base = k * WAVE_FEATURES;
          wavesArr[base + 0] = wk / 31.0;
          wavesArr[base + 1] = dueTicks / 32.0;
          const ws = tables.wave_static[String(wk)];
          for (let j = 0; j < 15; j++) wavesArr[base + 2 + j] = ws[j];
          waveMask[k] = 1;
          dueTicks += 4 * (NATURAL_GAPS[wk] || 0);
        }
      }

      let s29Est;
      if (waveTickNow[29] != null) {
        s29Est = waveTickNow[29];
      } else if (curWave <= 29) {
        let gSum = 0;
        for (let u = curWave; u < 29; u++) gSum += NATURAL_GAPS[u];
        s29Est = dueNow + 4 * gSum;
      } else {
        s29Est = dueNow;
      }

      const checkTicksUpcoming = [];
      if (curWave <= 31) {
        let ct = dueNow;
        for (let u = curWave; u <= 31; u++) {
          checkTicksUpcoming.push(ct);
          ct += 4 * (NATURAL_GAPS[u] || 0);
        }
      }

      const capNow = capFor(Math.min(curWave, 31));
      let livingNow = 0;
      for (let i = 0; i < aliveValues.length; i++) if (aliveValues[i].hp > 0) livingNow++;
      const atCapNow = (curWave <= 31 && aliveValues.length >= capNow) ? 1.0 : 0.0;
      const ticksToW29 = (waveTickNow[29] == null && curWave <= 29) ? (Math.max(0, s29Est - t) / 240.0) : 0.0;
      const postW29 = curWave > 29 ? 1.0 : 0.0;
      const phase = mod4(t - wave1);
      const roomArr = new Float32Array([
        t / 400.0, curWave / 31.0, Math.max(0, dueNow - t) / 16.0, aliveValues.length / 24.0,
        livingNow / 24.0, capNow / 24.0, atCapNow, stallsNow / 10.0,
        ticksToW29, postW29,
        pillarsNow.NW / PILLAR_HP, pillarsNow.NE / PILLAR_HP,
        pillarsNow.SW / PILLAR_HP, pillarsNow.SE / PILLAR_HP,
        phase === 0 ? 1.0 : 0.0, phase === 1 ? 1.0 : 0.0, phase === 2 ? 1.0 : 0.0, phase === 3 ? 1.0 : 0.0,
        (bLb - 260) / 50.0, (bLb - t) / 100.0, 1.0,
      ]);

      // Precompute option features per role
      const optFeatsRole = {}, optMaskRole = {};
      for (let ri = 0; ri < 2; ri++) {
        const role = roles[ri];
        const [f, m] = buildOptionFeaturesFromTables(playersState[role], role, t, tables);
        optFeatsRole[role] = f;
        optMaskRole[role] = m;
      }

      // Build pre-action observations & legal masks for both roles
      const roleObsPre = {};
      const roleMasks = {};
      const roleSplashCounts = {};
      const leftTicks = Math.max(0, bLb - t);

      for (let ri = 0; ri < 2; ri++) {
        const role = roles[ri];
        const partnerRole = role === 'ranged' ? 'mage' : 'ranged';
        const me = playersState[role];
        const partner = playersState[partnerRole];

        const nylosArr = new Float32Array(MAX_NYLOS * NYLO_FEATURES);
        const nyloMask = new Uint8Array(MAX_NYLOS);
        const bashSplash = new Uint8Array(MAX_NYLOS);
        const lineSplash = new Uint8Array(MAX_NYLOS);
        const spRCounts = new Array(rows.length).fill(0);
        const spMCounts = new Array(rows.length).fill(0);
        const bashCounts = new Array(rows.length).fill(0);
        const lineCounts = new Array(rows.length).fill(0);

        const liveSw = [];
        const meleeLiveSw = [];
        for (let i = 0; i < aliveValues.length; i++) {
          const n = aliveValues[i];
          if (n.hp > 0 && n.spawn <= t && (incMap.get(n.key) || 0) < n.hp && !ragged.has(role + '|' + n.key)) {
            liveSw.push([n.pos[0], n.pos[1], n.style]);
            if (n.style === 'melee' && inRoom(n.pos[0], n.pos[1])) {
              meleeLiveSw.push([n.pos[0], n.pos[1]]);
            }
          }
        }

        for (let i = 0; i < rows.length; i++) {
          const n = rows[i];
          const x = n.pos[0], y = n.pos[1];
          const cells = footprint(x, y, n.big);
          const age = t - n.spawn;
          const nowSt = n.style;
          let change = null;
          if (n.seq) {
            for (let j = 0; j < n.seq.length; j++) {
              if (n.seq[j][1] > age) { change = n.seq[j][1]; break; }
            }
          }
          const later = (change !== null && n.seq) ? styleAtSeq(n.seq, change) : nowSt;

          let srCnt = 0, smCnt = 0, srrCnt = 0, srmCnt = 0;
          if (n.hp > 0 && n.spawn <= t) {
            for (let j = 0; j < liveSw.length; j++) {
              const lx = liveSw[j][0], ly = liveSw[j][1], st = liveSw[j][2];
              if (Math.max(Math.abs(lx - x), Math.abs(ly - y)) <= 1) {
                if (st === 'range') srCnt++; else srrCnt++;
                if (st === 'mage') smCnt++; else srmCnt++;
              }
            }
            spRCounts[i] = srCnt;
            spMCounts[i] = smCnt;
            const apos = meleeAttackPos(me, n, t);
            if (apos !== null) {
              if (meleeLiveSw.length) {
                let bc = 0;
                for (let j = 0; j < meleeLiveSw.length; j++) {
                  const mx = meleeLiveSw[j][0], my = meleeLiveSw[j][1];
                  if (Math.max(Math.abs(mx - apos[0]), Math.abs(my - apos[1])) <= 5 && hasLineOfSight(apos[0], apos[1], mx, my)) {
                    bc++;
                  }
                }
                bashCounts[i] = bc;
                bashSplash[i] = bc > 0 ? 1 : 0;
              }
              const top2 = rayThrustSecondaries(apos, n, aliveValues, t);
              let lc = 0;
              for (let j = 0; j < top2.length; j++) {
                const mSec = top2[j];
                if (mSec.style === 'melee' && (incMap.get(mSec.key) || 0) < mSec.hp && !ragged.has(role + '|' + mSec.key)) {
                  lc++;
                }
              }
              lineCounts[i] = (nowSt === 'melee' ? 1 : 0) + lc;
              lineSplash[i] = lc > 0 ? 1 : 0;
            }
          }

          const dimSafe = (!n.big && n.hp > 0 && n.expire <= s29Est + 52) ? 1.0 : 0.0;
          let natEnd;
          if (n.hp <= 0) {
            const hp0T = n.hp0 !== null ? n.hp0 : t;
            natEnd = Math.min(n.expire, hp0T + (n.big ? 7 : 2));
          } else {
            natEnd = n.big ? (n.expire + 2) : n.expire;
          }
          let checksBlocked = 0.0;
          if (checkTicksUpcoming.length) {
            let cb = 0;
            for (let j = 0; j < checkTicksUpcoming.length; j++) {
              if (checkTicksUpcoming[j] < natEnd) cb++;
            }
            checksBlocked = Math.min(13, cb) / 13.0;
          }

          const base = i * NYLO_FEATURES;
          nylosArr[base + 0] = (x - 3295) / 10.0;
          nylosArr[base + 1] = (y - 4248) / 10.0;
          nylosArr[base + 2] = n.big ? 1.0 : 0.0;
          nylosArr[base + 3] = n.hp / 16.0;
          nylosArr[base + 4] = nowSt === 'melee' ? 1.0 : 0.0;
          nylosArr[base + 5] = nowSt === 'range' ? 1.0 : 0.0;
          nylosArr[base + 6] = nowSt === 'mage' ? 1.0 : 0.0;
          nylosArr[base + 7] = later === 'melee' ? 1.0 : 0.0;
          nylosArr[base + 8] = later === 'range' ? 1.0 : 0.0;
          nylosArr[base + 9] = later === 'mage' ? 1.0 : 0.0;
          nylosArr[base + 10] = (change !== null ? (change - age) : 0) / 20.0;
          nylosArr[base + 11] = age / 55.0;
          nylosArr[base + 12] = (n.expire - t) / 55.0;
          nylosArr[base + 13] = n.chases === role ? 1.0 : 0.0;
          nylosArr[base + 14] = n.chases === partnerRole ? 1.0 : 0.0;
          nylosArr[base + 15] = n.hp <= 0 ? 1.0 : 0.0;
          nylosArr[base + 16] = (incMap.get(n.key) || 0) / 16.0;
          nylosArr[base + 17] = ragged.has(role + '|' + n.key) ? 1.0 : 0.0;
          nylosArr[base + 18] = ragged.has(partnerRole + '|' + n.key) ? 1.0 : 0.0;
          nylosArr[base + 19] = 0.0;
          nylosArr[base + 20] = 0.0;
          nylosArr[base + 21] = chebyshevCells(me.pos[0], me.pos[1], cells) / 15.0;
          nylosArr[base + 22] = chebyshevCells(partner.pos[0], partner.pos[1], cells) / 15.0;
          nylosArr[base + 23] = boxLos(me.pos[0], me.pos[1], x, y, n.big) ? 1.0 : 0.0;
          nylosArr[base + 24] = boxLos(partner.pos[0], partner.pos[1], x, y, n.big) ? 1.0 : 0.0;
          nylosArr[base + 25] = inRoom(x, y) ? 1.0 : 0.0;
          nylosArr[base + 26] = srCnt / 8.0;
          nylosArr[base + 27] = smCnt / 8.0;
          nylosArr[base + 28] = srrCnt / 8.0;
          nylosArr[base + 29] = srmCnt / 8.0;
          nylosArr[base + 30] = dimSafe;
          nylosArr[base + 31] = checksBlocked;
          nyloMask[i] = 1;
        }

        roleSplashCounts[role] = {
          chins: spRCounts,
          barrage: spMCounts,
          bash: bashCounts,
          line: lineCounts,
        };

        // Player features (2 * 73)
        const pArr = new Float32Array(2 * PLAYER_FEATURES);
        const pairPlayers = [me, partner];
        for (let prow = 0; prow < 2; prow++) {
          const pCur = pairPlayers[prow];
          const wmCur = weaponMeta[String(pCur.weapon)] || null;
          const wStyle = wmCur ? wmCur.style : 'melee';
          const wReach = wmCur ? (wmCur.reach | 0) : (wStyle === 'melee' ? 1 : 10);
          const baseSpeed = wmCur ? (wmCur.speed | 0) : 4;
          const chargeActive = !!(pCur.energy.charge && t <= pCur.energy.charge[0]);
          const chargeTicks = chargeActive ? (Math.max(0, pCur.energy.charge[0] - t) / 100.0) : 0.0;
          const chargeKills = chargeActive ? (pCur.energy.charge[1] / 2.0) : 0.0;
          const tpos = thrallAtPos[pCur.name] || pCur.pos;
          const bookNow = pCur.book.current(t);
          const swapLeft = (
            pCur.book.swapped_to
            && pCur.book.swapped_until !== null
            && t <= pCur.book.swapped_until
            && !pCur.book.isPending(t)
          ) ? (Math.max(0, pCur.book.swapped_until - t) / 200.0) : 0.0;
          const zoryaActive = pCur.zorya_charges > 0 && t <= pCur.zorya_expires;
          const wSpeed = ((pCur.weapon === 34725 && zoryaActive) ? 2 : baseSpeed) / 7.0;
          const hasSpecW = SPECIALS[pCur.weapon] != null ? 1.0 : 0.0;
          const zoryaCh = zoryaActive ? (pCur.zorya_charges / 3.0) : 0.0;
          const zoryaRem = zoryaActive ? (Math.max(0, pCur.zorya_expires - t + 1) / ZORYA_BUFF_TICKS) : 0.0;
          const redemptionNorm = (pCur.name === 'mage' && redemptionCap > 0)
            ? (pCur.redemption_left / Math.max(1.0, redemptionCap)) : 0.0;
          const healOtherNorm = healOtherCap > 0
            ? (pCur.heal_other_left / Math.max(1.0, healOtherCap)) : 0.0;
          const projSpec = projectedBossSpecInt(pCur.energy.energy, pCur.energy.timer, pCur.lightbearer, leftTicks) / 100.0;

          const base = prow * PLAYER_FEATURES;
          pArr[base + 0] = prow === 0 ? 1.0 : 0.0;
          pArr[base + 1] = pCur.name === 'ranged' ? 1.0 : 0.0;
          pArr[base + 2] = (pCur.pos[0] - 3295) / 10.0;
          pArr[base + 3] = (pCur.pos[1] - 4248) / 10.0;
          pArr[base + 4] = wStyle === 'melee' ? 1.0 : 0.0;
          pArr[base + 5] = wStyle === 'range' ? 1.0 : 0.0;
          pArr[base + 6] = wStyle === 'mage' ? 1.0 : 0.0;
          pArr[base + 7] = wReach / 10.0;
          pArr[base + 8] = Math.max(0, pCur.clock.next_attack - t) / 5.0;
          pArr[base + 9] = Math.max(0, pCur.clock.next_new - t) / 5.0;
          pArr[base + 10] = pCur.clock.canStep(t) ? 1.0 : 0.0;
          pArr[base + 11] = 0.0;
          pArr[base + 12] = pCur.energy.energy / 100.0;
          pArr[base + 13] = pCur.energy.timer / 50.0;
          pArr[base + 14] = pCur.lightbearer ? 1.0 : 0.0;
          pArr[base + 15] = chargeTicks;
          pArr[base + 16] = chargeKills;
          pArr[base + 17] = Math.max(0, pCur.thrall_ready - t) / 16.0;
          pArr[base + 18] = Math.max(0, pCur.thrall_until - t) / 224.0;
          pArr[base + 19] = (tpos[0] - 3295) / 10.0;
          pArr[base + 20] = (tpos[1] - 4248) / 10.0;
          pArr[base + 21] = bookNow === 'lunar' ? 1.0 : 0.0;
          pArr[base + 22] = bookNow === 'ancient' ? 1.0 : 0.0;
          pArr[base + 23] = bookNow === 'arceuus' ? 1.0 : 0.0;
          pArr[base + 24] = bookNow === 'standard' ? 1.0 : 0.0;
          pArr[base + 25] = swapLeft;
          pArr[base + 26] = pCur.hp / PLAYER_HP;
          pArr[base + 27] = pCur.prayer === 'melee' ? 1.0 : 0.0;
          pArr[base + 28] = pCur.prayer === 'range' ? 1.0 : 0.0;
          pArr[base + 29] = pCur.prayer === 'mage' ? 1.0 : 0.0;
          pArr[base + 30] = pCur.offensive === 'melee' ? 1.0 : 0.0;
          pArr[base + 31] = pCur.offensive === 'range' ? 1.0 : 0.0;
          pArr[base + 32] = pCur.offensive === 'mage' ? 1.0 : 0.0;
          pArr[base + 33] = pCur.chins / Math.max(1, CHINS_DEFAULT);
          for (let si = 0; si < SPELL_CASTS_ORDER.length; si++) {
            pArr[base + 34 + si] = Math.min(1.0, castsLeft(pCur.runes, SPELL_CASTS_ORDER[si]) / 20.0);
          }
          pArr[base + 42] = pCur.venged ? 1.0 : 0.0;
          pArr[base + 43] = Math.max(0, pCur.venge_ready - t) / VENGEANCE_COOLDOWN;
          pArr[base + 44] = wSpeed;
          pArr[base + 45] = hasSpecW;
          pArr[base + 46] = zoryaCh;
          pArr[base + 47] = zoryaRem;
          // 48..55 queued = 0.0
          pArr[base + 56] = redemptionNorm;
          pArr[base + 57] = healOtherNorm;
          pArr[base + 58] = projSpec;
          // 59..72 intent = 0.0 (pre-action)
        }

        // 2D option_target_mask (24 * 48)
        const optArr = new Float32Array(2 * MAX_OPTIONS * OPTION_FEATURES);
        optArr.set(optFeatsRole[role], 0);
        optArr.set(optFeatsRole[partnerRole], MAX_OPTIONS * OPTION_FEATURES);

        const optMask = new Uint8Array(2 * MAX_OPTIONS);
        optMask.set(optMaskRole[role], 0);
        optMask.set(optMaskRole[partnerRole], MAX_OPTIONS);

        const ok = new Uint8Array(MAX_OPTIONS * MAX_NYLOS);
        const optLim = Math.min(me.options.length, MAX_OPTIONS);
        for (let i = 0; i < rows.length; i++) {
          const n = rows[i];
          if (!(nyloMask[i] && n.hp > 0 && n.spawn <= t)) continue;
          const ragMe = nylosArr[i * NYLO_FEATURES + 17] > 0.5;
          const spR = nylosArr[i * NYLO_FEATURES + 26] > 0.0;
          const spM = nylosArr[i * NYLO_FEATURES + 27] > 0.0;
          const spB = bashSplash[i] !== 0;
          const spL = lineSplash[i] !== 0;
          for (let o = 0; o < optLim; o++) {
            if (!optMask[o]) continue;
            const opt = me.options[o];
            let allow = false;
            if (!ragMe) allow = true;
            else if (opt.area === 'chins') allow = spR;
            else if (opt.area === 'barrage') allow = spM;
            else if (opt.area === 'bash') allow = spB;
            else if (opt.area === 'line') allow = spL;
            if (allow) ok[o * MAX_NYLOS + i] = 1;
          }
        }

        const obsDict = {
          nylos: nylosArr,
          mask: nyloMask,
          players: pArr,
          room: roomArr,
          waves: wavesArr,
          wave_mask: waveMask,
          options: optArr,
          option_mask: optMask,
          option_target_mask: ok,
        };
        roleObsPre[role] = obsDict;
        roleMasks[role] = buildMasksForRecon(me, partner, obsDict, rows, incMap, ragged, bLb, t);
      }

      // 4. Reconstruct actual actions on tick t for both players
      const tickAttacks = attacksByTick.get(t) || [];
      const tickActual = {};
      const tickInLock = {
        ranged: playersState.ranged.clock.inSbsInputLock(t),
        mage: playersState.mage.clock.inSbsInputLock(t),
      };
      const tickReadyNew = {
        ranged: Math.max(0, playersState.ranged.clock.next_new - t),
        mage: Math.max(0, playersState.mage.clock.next_new - t),
      };

      for (let ri = 0; ri < 2; ri++) {
        const role = roles[ri];
        const p = playersState[role];
        const pname = p.rec_name;
        const stT = statusAt(statusMap[pname], t);
        const posT = (posMaps[pname] && posMaps[pname].get(t)) || p.pos;

        let uAct = 0;
        const tickSp = spellsByTickPlayer.get(t + '|' + pname) || [];
        for (let i = 0; i < tickSp.length; i++) {
          const spCode = tickSp[i];
          if (spCode === 15 || spCode === 16 || spCode === 17) uAct = 1;
          else if (spCode === 1) {
            const swBook = sbsTargetBook(t, spellsByPlayer[pname] || [], attacksByPlayer[pname] || [], p);
            uAct = swBook === 'ancient' ? 2 : 3;
          } else if (spCode === 8) uAct = 4;
          else if (spCode === 7) uAct = 5;
          else if (spCode === 5) uAct = 6;
          else if (spCode === 6) uAct = 7;
          else if (spCode === 98) uAct = 8;
          else if (spCode === 14) uAct = 9;
        }
        if (uAct === 0 && t === 0 && isSimulated && stT && stT.length > 8 && stT[8] && p.energy.charge === null) {
          for (let i = 0; i < stT[8].length; i++) {
            if (String(stT[8][i]).toLowerCase().indexOf('death charge') >= 0) { uAct = 4; break; }
          }
        }

        let prAct;
        if (stT && stT.length > 5 && stT[5] != null) {
          const [protT] = parsePrayers(stT[5]);
          const pi = PRAYERS.indexOf(protT);
          prAct = pi >= 0 ? pi : 0;
        } else {
          const pi = PRAYERS.indexOf(p.prayer);
          prAct = pi >= 0 ? pi : 0;
        }
        let lbAct;
        if (stT && stT.length > 6 && stT[6]) lbAct = hasLightbearerWorn(stT[6]) ? 1 : 0;
        else lbAct = p.lightbearer ? 1 : 0;

        let myAtk = null;
        for (let i = 0; i < tickAttacks.length; i++) {
          const a = tickAttacks[i];
          if (a[1] >= 0 && a[1] < atkPlayers.length && atkPlayers[a[1]] === pname) {
            myAtk = a;
            break;
          }
        }

        let actInfo;
        if (myAtk !== null) {
          const wid = myAtk[2], rid = myAtk[3], atkType = myAtk[8];
          const tRow = rowByRid.has(rid) ? rowByRid.get(rid) : -1;
          const [oIdx, mode] = matchOptionIdx(p, wid, atkType);
          const nObj = (tRow >= 0 && tRow < rows.length) ? rows[tRow] : null;
          const wm = weaponMeta[String(wid)] || null;
          const isBarrage = mode === OPT_MODE_BARRAGE;
          const pwEntry = payloadWeapons[String(wid)];
          const actStyle = isBarrage ? 'mage' : (wm ? wm.style : (pwEntry ? pwEntry[2] : null));
          let actArea = null;
          if (isBarrage) actArea = 'barrage';
          else if (wm && wm.is_chin) actArea = 'chins';
          else if (mode === OPT_MODE_SPECIAL && wm && wm.is_bulwark) actArea = 'bash';
          else if (mode === OPT_MODE_THRUST && wm && wm.is_obligator) actArea = 'line';
          const tx = nObj ? nObj.pos[0] : null;
          const ty = nObj ? nObj.pos[1] : null;
          const tLbl = nObj ? nObj.label : ((nylosByRid.get(rid) && nylosByRid.get(rid).label) || ('nylo ' + rid));
          const [lbl] = formatActionLabel(1, wid, mode, 0, uAct, tLbl, weaponMeta);
          const targetDimSafe = (tRow >= 0 && tRow < rows.length) ? (roleObsPre[role].nylos[tRow * NYLO_FEATURES + 30] > 0.5) : false;
          const actSplash = (actArea && AOE_AREAS.has(actArea) && tRow >= 0 && tRow < rows.length)
            ? roleSplashCounts[role][actArea][tRow] : 1;
          actInfo = {
            k: 1, target_row: tRow, opt_idx: oIdx, rid, w: wid, m: mode,
            mv: 0, u: uAct, pr: prAct, lb: lbAct,
            tx, ty, lbl, style: actStyle, area: actArea,
            target_style: nObj ? nObj.style : null,
            target_dim_safe: targetDimSafe,
            act_splash: actSplash,
          };
        } else {
          const dx = posT[0] - p.pos[0], dy = posT[1] - p.pos[1];
          const mvKey = dx + ',' + dy;
          if ((dx !== 0 || dy !== 0) && MOVE_INDEX.has(mvKey)) {
            const mvIdx = MOVE_INDEX.get(mvKey);
            const [lbl] = formatActionLabel(2, null, null, mvIdx, uAct, null, weaponMeta);
            actInfo = {
              k: 2, target_row: -1, opt_idx: -1, rid: null, w: null, m: null,
              mv: mvIdx, u: uAct, pr: prAct, lb: lbAct,
              tx: posT[0], ty: posT[1], lbl, style: null, area: null,
              target_style: null, target_dim_safe: false, act_splash: 0,
            };
          } else {
            const [lbl] = formatActionLabel(0, null, null, 0, uAct, null, weaponMeta);
            actInfo = {
              k: 0, target_row: -1, opt_idx: -1, rid: null, w: null, m: null,
              mv: 0, u: uAct, pr: prAct, lb: lbAct,
              tx: null, ty: null, lbl, style: null, area: null,
              target_style: null, target_dim_safe: false, act_splash: 0,
            };
          }
        }
        tickActual[role] = actInfo;
      }

      // 5. Sequential policy observations per turn_order(t)
      const firstRole = (t % 2 === 0) ? 'ranged' : 'mage';
      const secondRole = (t % 2 === 0) ? 'mage' : 'ranged';
      const obsPolFirst = roleObsPre[firstRole];
      const obsPolSecond = applyIntentToObs(roleObsPre[secondRole], tickActual[firstRole], tickInLock[firstRole], rows);

      for (let ri = 0; ri < 2; ri++) {
        const role = roles[ri];
        obsPreByRole[role][tickIdx] = roleObsPre[role];
        obsPolByRole[role][tickIdx] = role === firstRole ? obsPolFirst : obsPolSecond;
        masksByRole[role][tickIdx] = roleMasks[role];
        actualByRole[role][tickIdx] = tickActual[role];
      }

      // 6. RNG clues for tick t
      const rngClues = [];
      // 6a. miss_zero
      for (let i = 0; i < rawAttacks.length; i++) {
        const atk = rawAttacks[i];
        if ((atk[5] === t || atk[5] === t + 1) && atk[6] === 0 && !atk[7]) {
          const nEntry = nylosByRid.get(atk[3]);
          if (nEntry) {
            const nPath = nEntry.path;
            const idxA = Math.min(Math.max(0, atk[0] - (nEntry.spawn | 0)), nPath.length - 1);
            const tStyle = STYLE_OF[nPath[idxA][2] | 0] || null;
            const wm = weaponMeta[String(atk[2])] || null;
            const aStyle = BARRAGES.has(atk[8]) ? 'mage' : (wm ? wm.style : null);
            if (tStyle !== null && aStyle === tStyle) {
              rngClues.push({sub: 'miss_zero', detail: '0-hit miss on ' + (nEntry.label || 'nylo')});
              break;
            }
          }
        }
      }
      // 6b. style_flip
      let flippedLbl = null;
      for (let i = 0; i < rawAttacks.length; i++) {
        const atk = rawAttacks[i];
        if (atk[0] <= t && t < atk[5]) {
          const nEntry = nylosByRid.get(atk[3]);
          if (nEntry) {
            const nPath = nEntry.path;
            const spT = nEntry.spawn | 0;
            const stA = STYLE_OF[nPath[Math.min(Math.max(0, atk[0] - spT), nPath.length - 1)][2] | 0] || null;
            const stT0 = STYLE_OF[nPath[Math.min(Math.max(0, t - spT), nPath.length - 1)][2] | 0] || null;
            const stT1 = STYLE_OF[nPath[Math.min(Math.max(0, t + 1 - spT), nPath.length - 1)][2] | 0] || null;
            if (stA !== null && (stT0 !== stA || stT1 !== stA)) {
              flippedLbl = String(nEntry.label || 'nylo');
              break;
            }
          }
        }
      }
      if (flippedLbl === null) {
        for (let i = 0; i < nyloMeta.length; i++) {
          const m = nyloMeta[i];
          if (m.big && m.spawn < t && t < m.end_t) {
            const npcPrev = nyloPosAt(m, t - 1)[2];
            const npcNow = nyloPosAt(m, t)[2];
            const npcNxt = nyloPosAt(m, Math.min(t + 1, m.end_t - 1))[2];
            if (STYLE_OF[npcNow] !== STYLE_OF[npcPrev] || STYLE_OF[npcNxt] !== STYLE_OF[npcNow]) {
              flippedLbl = m.label;
              break;
            }
          }
        }
      }
      if (flippedLbl !== null) {
        rngClues.push({sub: 'style_flip', detail: 'Style flip on ' + flippedLbl});
      }
      // 6c. hazard_spike
      for (let ri = 0; ri < 2; ri++) {
        const p = playersState[roles[ri]];
        const stCur = statusAt(statusMap[p.rec_name], t);
        const stNxt = statusAt(statusMap[p.rec_name], t + 1);
        const hpCur = (stCur && stCur.length > 3) ? stCur[3] : null;
        const hpNxt = (stNxt && stNxt.length > 3) ? stNxt[3] : null;
        if (hpCur != null && hpNxt != null && ((hpCur | 0) - (hpNxt | 0)) >= 10) {
          rngClues.push({sub: 'hazard_spike', detail: p.rec_name + ' took ' + ((hpCur | 0) - (hpNxt | 0)) + ' damage'});
          break;
        }
      }

      const dimSafeRows = new Array(rows.length);
      for (let i = 0; i < rows.length; i++) {
        dimSafeRows[i] = roleObsPre.ranged.nylos[i * NYLO_FEATURES + 30] > 0.5;
      }

      tickMeta[tickIdx] = {
        t,
        wave: curWave <= 31 ? curWave : 31,
        cur_wave: curWave,
        alive_count: aliveValues.length,
        at_cap: atCapNow > 0.5,
        rows,
        in_lock: tickInLock,
        ready_new: tickReadyNew,
        splash_counts: roleSplashCounts,
        dim_safe_rows: dimSafeRows,
        rng_clues: rngClues,
        options_by_role: {
          ranged: playersState.ranged.options.slice(),
          mage: playersState.mage.options.slice(),
        },
      };

      // 7. END OF TICK t: advance forward-tracked player & room state
      if (!hasExactPillars) {
        for (let i = 0; i < aliveValues.length; i++) {
          const n = aliveValues[i];
          if (n.hp > 0 && !n.chases && n.pillar && (n.pillar in estPillars)) {
            if (touchingPillar(n.pos[0], n.pos[1], n.big) === n.pillar) {
              estPillars[n.pillar] = Math.max(0.0, estPillars[n.pillar] - (1.0 / 3.0));
            }
          }
        }
      }

      for (let ri = 0; ri < 2; ri++) {
        const role = roles[ri];
        const p = playersState[role];
        const partner = playersState[role === 'ranged' ? 'mage' : 'ranged'];
        const pname = p.rec_name;
        const act = tickActual[role];

        p.prayer = PRAYERS[act.pr];
        p.lightbearer = !!act.lb && p.gear_has_lb;
        p.energy.wear(p.lightbearer);

        const u = act.u;
        if (u === 1) {
          p.book.cast('arceuus', t);
          payRunes(p.runes, 'thrall');
          p.thrall_ready = t + THRALL_COOLDOWN;
          p.thrall_until = t + THRALL_DURATION;
          p.thrall_pos = spawnTile(p.pos);
          p.clock.cast(t, 'thrall');
        } else if (u === 2 || u === 3) {
          p.book.swap(t, u === 2 ? 'ancient' : 'arceuus');
          payRunes(p.runes, 'spellbook swap');
          p.clock.cast(t, 'spellbook swap');
        } else if (u === 4) {
          if (t === 0 && isSimulated && p.book.home === 'lunar' && p.book.swapped_to === 'arceuus' && p.book.swap_flip_at === -1) {
            p.energy.deathCharge(0, 2, PRE_ROOM_DC_TICKS);
            payRunes(p.runes, 'spellbook swap');
            payRunes(p.runes, 'death charge');
          } else {
            p.book.cast('arceuus', t);
            p.energy.deathCharge(t);
            payRunes(p.runes, 'death charge');
          }
          p.clock.cast(t, 'death charge');
        } else if (u === 5) {
          energyTransfer(p.energy, partner.energy, p.book, t);
          payRunes(p.runes, 'energy transfer');
        } else if (u === 6) {
          p.book.cast('lunar', t);
          payRunes(p.runes, 'vengeance');
          p.venged = true;
          p.venge_ready = t + VENGEANCE_COOLDOWN;
        } else if (u === 7) {
          p.book.cast('lunar', t);
          payRunes(p.runes, 'vengeance other');
          partner.venged = true;
          p.venge_ready = t + VENGEANCE_COOLDOWN;
        } else if (u === 8) {
          p.redemption_left = Math.max(0, p.redemption_left - 1);
          p.clock.cast(t, 'redemption orb');
        } else if (u === 9) {
          p.book.cast('lunar', t);
          payRunes(p.runes, 'heal other');
          p.heal_other_left = Math.max(0, p.heal_other_left - 1);
          p.clock.cast(t, 'heal other');
        }

        if (act.k === 1) {
          const wid = act.w | 0;
          const mode = act.m | 0;
          p.weapon = wid;
          const wm = weaponMeta[String(wid)] || null;
          let spd;
          if (mode === OPT_MODE_BARRAGE) {
            p.book.cast('ancient', t);
            payRunes(p.runes, 'ice barrage');
            spd = BARRAGE_SPEED;
          } else if (mode === MODE_ZORYA_EMPOWERED) {
            p.zorya_charges = Math.max(0, p.zorya_charges - 1);
            if (p.zorya_charges === 0) p.zorya_expires = -1;
            spd = 2;
          } else if (mode === OPT_MODE_THRUST) {
            spd = THRUST_SPEED;
          } else if (mode === OPT_MODE_SPECIAL) {
            const specType = wm ? wm.special_type : null;
            if (specType != null) p.energy.use(specType);
            spd = (wm && wm.special_speed) ? (wm.special_speed | 0) : (wm ? (wm.speed | 0) : 4);
          } else {
            spd = wm ? (wm.speed | 0) : 4;
          }
          if (mode !== OPT_MODE_BARRAGE && CHINCHOMPAS.has(wid)) {
            p.chins = Math.max(0, p.chins - 1);
          }
          p.clock.next_attack = t + spd;
          p.clock.next_new = t + spd;
          if (act.area === null && act.style !== null && act.target_style !== null && act.style !== act.target_style) {
            if (rowByRid.has(act.rid)) {
              const nHit = rows[rowByRid.get(act.rid)];
              ragged.add(role + '|' + nHit.key);
            }
          }
        }

        const posT = posMaps[pname] && posMaps[pname].get(t);
        if (posT) p.pos = posT;
      }

      // Energy tick regen
      playersState.ranged.energy.tick();
      playersState.mage.energy.tick();

      // Zorya's Flow (126) grants 3 charges expiring at t + 80 on >0 dmg
      for (let i = 0; i < tickAttacks.length; i++) {
        const atk = tickAttacks[i];
        if (atk[8] === 126 && atk[6] > 0 && atk[1] >= 0 && atk[1] < atkPlayers.length) {
          const ap = atkPlayers[atk[1]];
          for (let ri = 0; ri < 2; ri++) {
            const role = roles[ri];
            if (roleMap[role] === ap) {
              playersState[role].zorya_charges = 3;
              playersState[role].zorya_expires = t + ZORYA_BUFF_TICKS;
            }
          }
        }
      }

      // Check kills on tick t for Death Charge
      for (let i = 0; i < nyloMeta.length; i++) {
        const m = nyloMeta[i];
        if (m.hp0 !== t) continue;
        let killerRole = null;
        const rAtks = attacksByRid.get(m.rid);
        if (rAtks) {
          for (let j = 0; j < rAtks.length; j++) {
            const atk = rAtks[j];
            if (atk[5] === t && atk[6] > 0 && atk[1] >= 0 && atk[1] < atkPlayers.length) {
              const ap = atkPlayers[atk[1]];
              for (let ri = 0; ri < 2; ri++) {
                if (roleMap[roles[ri]] === ap) { killerRole = roles[ri]; break; }
              }
            }
          }
        }
        if (killerRole !== null) playersState[killerRole].energy.killed(t);
      }

      // Snap to exact status[t] values where present
      for (let ri = 0; ri < 2; ri++) {
        const role = roles[ri];
        const p = playersState[role];
        const stT = statusAt(statusMap[p.rec_name], t);
        if (!stT) continue;
        if (stT.length > 1 && stT[1] != null) {
          const specVal = stT[1] | 0;
          if (specVal !== p.energy.energy) {
            const wasFull = p.energy.energy >= 100;
            p.energy.energy = specVal;
            if (specVal >= 100) p.energy.timer = 0;
            else if (wasFull || p.energy.timer <= 0) p.energy.timer = p.lightbearer ? 25 : 50;
          }
        }
        if (stT.length > 3 && stT[3] != null) p.hp = stT[3] | 0;
        if (stT.length > 5 && stT[5] != null) {
          const [protS, offS] = parsePrayers(stT[5]);
          p.prayer = protS;
          if (offS !== null) p.offensive = offS;
        }
        if (stT.length > 6 && stT[6]) {
          const ww = wornWeaponWid(stT[6], nameToWid);
          if (ww !== null) p.weapon = ww;
          const lbS = hasLightbearerWorn(stT[6]);
          p.lightbearer = lbS && p.gear_has_lb;
          p.energy.wear(p.lightbearer);
        }
        if (isSimulated && stT.length > 7 && stT[7] && stT[7].length) {
          const [invRunes, invChins] = parseInvRunesAndChins(stT[7]);
          if (Object.keys(invRunes).length > 0) p.runes = invRunes;
          if (invChins !== null) p.chins = invChins;
          else if (!CHINCHOMPAS.has(p.weapon) && p.weapons.some(w => CHINCHOMPAS.has(w))) p.chins = 0;
        }
        if (isSimulated && stT.length > 8 && stT[8] != null) {
          const effs = stT[8].map(e => String(e));
          p.venged = effs.some(e => e.toLowerCase().indexOf('vengeance') >= 0);
          let dcMatch = null;
          let hasDcText = false;
          for (let i = 0; i < effs.length; i++) {
            if (effs[i].toLowerCase().indexOf('death charge') >= 0) {
              hasDcText = true;
              const m = dcRe.exec(effs[i]);
              if (m) { dcMatch = m; break; }
            }
          }
          if (dcMatch) {
            const kLeft = parseInt(dcMatch[1], 10);
            if (p.energy.charge === null) {
              p.energy.charge = [t + (t === 0 ? PRE_ROOM_DC_TICKS : 100), kLeft];
            } else {
              p.energy.charge[1] = kLeft;
            }
          } else if (!hasDcText) {
            if (p.energy.charge !== null) {
              if (t > p.energy.charge[0]) p.energy.charge = null;
              else p.energy.charge[1] = 0;
            }
          }
        }
      }
    }

    return {
      t_start: tStart,
      t_end: tEnd,
      n_ticks: nTicks,
      b_lb: bLbList,
      obs_pre: obsPreByRole,
      obs_pol: obsPolByRole,
      masks: masksByRole,
      actual: actualByRole,
      tick_meta: tickMeta,
      stall_ticks: stallTicks,
      is_simulated: isSimulated,
      source_kind: sourceKind,
      role_map: roleMap,
      caveats,
      payload,
    };
  }

  return {
    MAX_NYLOS,
    NYLO_FEATURES,
    PLAYER_FEATURES,
    ROOM_FEATURES,
    WAVE_LOOKAHEAD,
    WAVE_FEATURES,
    MAX_OPTIONS,
    OPTION_FEATURES,
    OPT_MODE_BASIC,
    OPT_MODE_SPECIAL,
    OPT_MODE_BARRAGE,
    MODE_ZORYA_EMPOWERED,
    OPT_MODE_THRUST,
    MOVES,
    AOE_AREAS,
    UTILITY_LABELS,
    UTILITY_BADGES,
    hasLineOfSight,
    boxLos,
    route,
    formatActionLabel,
    buildEpisodeObs,
  };
});
