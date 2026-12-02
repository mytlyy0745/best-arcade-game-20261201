// EMBER TIDE — Harbor Defense
// config.js — every tuning number in one place (DESIGN §4/§5/§6/§7).
// No other file holds a magic number for speeds, HP, scores or durations.

var CFG = {
  W: 960,
  H: 540,
  LIGHTHOUSE_X: 480,
  LIGHTHOUSE_Y: 270,
  LIGHTHOUSE_R: 34,
  LIGHTHOUSE_PIPS: 3,
  BITE_COOLDOWN: 3.0,
  PLAYER_SPEED: 240,
  PLAYER_R: 16,
  PLAYER_LIVES: 3,
  FIRE_RATE: 6,
  RAPID_FIRE_RATE: 12,
  BULLET_SPEED: 520,
  BULLET_R: 4,
  BULLET_DAMAGE: 1,
  BOMB_START: 2,
  BOMB_MAX: 3,
  BOMB_DAMAGE: 6,
  BOMB_BOSS_DAMAGE: 30,
  COMBO_WINDOW: 3.0,
  COMBO_MAX_MULT: 5,
  SHARD_VALUE: 10,
  SHARD_DRIFT: 20,
  SHARD_LIFE: 8,
  SHARD_MAGNET: 48,
  SHARD_PICKUP_R: 20,
  GRAZE_R: 40,
  GRAZE_SCORE: 25,
  GRAZE_COMBO_BONUS: 0.5,
  EDGE_PLAYER_R: 120,
  EDGE_LIGHT_R: 80,
  INVULN_TIME: 2.0,
  RESPAWN_TIME: 1.2,
  RESPAWN_X: 480,
  RESPAWN_Y: 420,
  LIFE_BONUS: 500,
  WAVE_BREATHER: 4.0,
  BANNER_TIME: 2.5,
  WARNING_TIME: 1.5,
  SLOWMO_TIME: 1.0,
  SLOWMO_SCALE: 0.3,
  SPAWN_INTERVAL_BASE: 1.1,
  SPAWN_INTERVAL_STEP: 0.06,
  SPAWN_INTERVAL_FLOOR: 0.45,
  MAX_CONCURRENT_BASE: 8,
  MAX_CONCURRENT_CAP: 24,
  SPAWN_MARGIN: 30,
  SPAWN_MIN_PLAYER_DIST: 200,
  BEST_KEY: 'ember-tide-best',
};

// Enemy table (DESIGN §4): hp / speed / radius / score / first wave.
var ENEMY_DEFS = {
  drifter:  { hp: 1, speed: 55,  r: 14, score: 50,  firstWave: 1, label: 'Drifter' },
  skitter:  { hp: 1, speed: 120, r: 12, score: 75,  firstWave: 2, label: 'Skitter' },
  spitter:  { hp: 2, speed: 40,  r: 16, score: 100, firstWave: 3, label: 'Spitter' },
  bulwark:  { hp: 5, speed: 30,  r: 26, score: 150, firstWave: 4, label: 'Bulwark' },
  wisp:     { hp: 1, speed: 170, r: 10, score: 125, firstWave: 5, label: 'Wisp' },
  maw:      { hp: 8, speed: 45,  r: 24, score: 250, firstWave: 6, label: 'Maw' },
  splitter: { hp: 3, speed: 65,  r: 18, score: 200, firstWave: 7, label: 'Splitter' },
};

// Boss table (DESIGN §4): hp 120 + 60 per extra boss, score 2000 x boss number.
var BOSS_DEF = {
  r: 70,
  baseHp: 120,
  hpPerBoss: 60,
  scorePerBoss: 2000,
  shardDrops: 10,
  parkDist: 180,
  attackTime: 3.0,
  telegraphTime: 0.6,
  fanCount: 9,
  fanSpread: 2.094,
  fanSpeed: 110,
  sweepSpeed: 300,
};

// Power-up table (DESIGN §7): duration in seconds; shield lasts until hit, max 20 s.
var POWERUP_DEFS = {
  spread: { duration: 12, color: '#FF9F43', label: 'Spread Shot' },
  rapid:  { duration: 10, color: '#FFD166', label: 'Rapid Fire' },
  shield: { duration: 20, color: '#2EC4B6', label: 'Lantern Shield' },
  magnet: { duration: 10, color: '#EF476F', label: 'Ember Magnet' },
};
var POWERUP_DROP_RATE = 0.06;
var POWERUP_DROP_RATE_HEAVY = 0.15;
var POWERUP_FLOAT_LIFE = 10;
var POWERUP_PICKUP_R = 24;
var POWERUP_GRACE_WAVE1 = 15;

// Wave table (DESIGN §5). Boss waves (5, 10, 15, ...) have no queue.
var WAVE_DEFS = {
  1:  { drifter: 8 },
  2:  { drifter: 8, skitter: 4 },
  3:  { drifter: 9, skitter: 4, spitter: 3 },
  4:  { drifter: 10, skitter: 5, spitter: 3, bulwark: 2 },
  6:  { drifter: 12, skitter: 6, spitter: 4, bulwark: 2, maw: 2 },
  7:  { drifter: 12, skitter: 6, spitter: 5, bulwark: 3, maw: 2, splitter: 2 },
  8:  { drifter: 11, skitter: 7, spitter: 6, bulwark: 3, maw: 3, splitter: 2, wisp: 2 },
  9:  { drifter: 14, skitter: 8, spitter: 6, bulwark: 4, maw: 3, splitter: 3 },
};

function waveIsBoss(wave) {
  return wave % 5 === 0;
}

function waveTotalSpawns(wave) {
  if (waveIsBoss(wave)) return 0;
  if (WAVE_DEFS[wave]) {
    var total = 0;
    for (var k in WAVE_DEFS[wave]) total += WAVE_DEFS[wave][k];
    return total;
  }
  return Math.min(60, 40 + 4 * (wave - 10));
}

function waveSpawnInterval(wave) {
  return Math.max(CFG.SPAWN_INTERVAL_FLOOR,
    CFG.SPAWN_INTERVAL_BASE - CFG.SPAWN_INTERVAL_STEP * (wave - 1));
}

function waveMaxConcurrent(wave) {
  return Math.min(CFG.MAX_CONCURRENT_CAP, CFG.MAX_CONCURRENT_BASE + wave);
}

// HP scaling (DESIGN §4): +1 per 3 waves from wave 6; Drifters stay 1 HP
// until wave 9, then join the same scale.
function scaledHp(type, wave) {
  var base = ENEMY_DEFS[type].hp;
  var bonus = wave < 6 ? 0 : Math.floor((wave - 6) / 3) + 1;
  if (type === 'drifter' && wave < 9) bonus = 0;
  return base + bonus;
}

function scaledSpeed(type, wave) {
  var base = ENEMY_DEFS[type].speed;
  var bonus = wave <= 3 ? 0 : Math.min(0.40, 0.03 * (wave - 3));
  return base * (1 + bonus);
}
