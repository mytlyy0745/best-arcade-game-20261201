// powerups.js — the 4 power-ups (DESIGN §7): drop rules, durations,
// pickup, active-effect timers, and the nova-bomb stock grants.

var POWERUP_TYPES = ['spread', 'rapid', 'shield', 'magnet'];

function maybeDropPowerup(S, e) {
  // No power-up drops during the first 15 s of wave 1.
  if (S.wave === 1 && S.time < POWERUP_GRACE_WAVE1) return;
  var rate = (e.type === 'bulwark' || e.type === 'maw')
    ? POWERUP_DROP_RATE_HEAVY : POWERUP_DROP_RATE;
  if (rnd() >= rate) return;
  var type = pick(POWERUP_TYPES);
  S.powerupDrops.push({ type: type, x: e.x, y: e.y, life: POWERUP_FLOAT_LIFE });
}

function dropBossRewards(S) {
  // Boss: 10 shards + a guaranteed power-up.
  for (var i = 0; i < BOSS_DEF.shardDrops; i++) {
    var a = rand(0, TAU);
    S.shards.push({
      x: S.boss ? S.boss.x : CFG.LIGHTHOUSE_X,
      y: S.boss ? S.boss.y : CFG.LIGHTHOUSE_Y,
      vx: Math.cos(a) * CFG.SHARD_DRIFT,
      vy: Math.sin(a) * CFG.SHARD_DRIFT,
      value: CFG.SHARD_VALUE,
      life: CFG.SHARD_LIFE,
    });
  }
  S.powerupDrops.push({
    type: pick(POWERUP_TYPES),
    x: S.boss ? S.boss.x : CFG.LIGHTHOUSE_X,
    y: (S.boss ? S.boss.y : CFG.LIGHTHOUSE_Y) + 40,
    life: POWERUP_FLOAT_LIFE,
  });
}

function applyPowerup(S, type) {
  // Only one power-up is active at a time; picking up the same type
  // refreshes its duration, a new type replaces the old one.
  S.powerup.type = type;
  S.powerup.remaining = POWERUP_DEFS[type].duration;
  if (type === 'shield') S.player.shield = true;
  playSfx('powerupPickup');
  fx('text', S.player.x, S.player.y - 30, POWERUP_DEFS[type].label.toUpperCase() + '!', POWERUP_DEFS[type].color);
  fx('ring', S.player.x, S.player.y, POWERUP_DEFS[type].color);
}

function tickPowerup(S, dt) {
  if (!S.powerup.type) return;
  S.powerup.remaining -= dt;
  if (S.powerup.remaining <= 0) {
    if (S.powerup.type === 'shield') S.player.shield = false;
    S.powerup.type = null;
    S.powerup.remaining = 0;
  }
}

function updatePowerupDrops(S, dt) {
  for (var i = S.powerupDrops.length - 1; i >= 0; i--) {
    var d = S.powerupDrops[i];
    d.life -= dt;
    if (d.life <= 0) {
      S.powerupDrops.splice(i, 1);
      continue;
    }
    if (!S.player.dead && dist(d.x, d.y, S.player.x, S.player.y) <= POWERUP_PICKUP_R) {
      S.powerupDrops.splice(i, 1);
      applyPowerup(S, d.type);
    }
  }
}

function grantBombIfDue(S, clearedWave) {
  // +1 bomb after every boss wave and every 3rd wave clear, below max.
  if ((clearedWave % 5 === 0 || clearedWave % 3 === 0) && S.bombs < CFG.BOMB_MAX) {
    S.bombs += 1;
  }
}
