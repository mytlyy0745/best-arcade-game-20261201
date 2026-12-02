// combat.js — player bullets, enemy bullets, collisions, damage,
// knockback, graze, lighthouse bites, shard drift and collection.

function updateBullets(S, dt) {
  for (var i = S.bullets.length - 1; i >= 0; i--) {
    var b = S.bullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < -20 || b.x > CFG.W + 20 || b.y < -20 || b.y > CFG.H + 20) {
      S.bullets.splice(i, 1);
    }
  }
  for (var j = S.enemyBullets.length - 1; j >= 0; j--) {
    var eb = S.enemyBullets[j];
    eb.x += eb.vx * dt;
    eb.y += eb.vy * dt;
    if (eb.x < -20 || eb.x > CFG.W + 20 || eb.y < -20 || eb.y > CFG.H + 20) {
      S.enemyBullets.splice(j, 1);
    }
  }
}

function damageEnemy(S, e, dmg, opts) {
  opts = opts || {};
  e.hp -= dmg;
  e.flash = 0.08;
  playSfx('enemyHit');
  if (e.type !== 'bulwark' && !opts.byBomb) {
    // Small knockback along the bullet's travel direction is applied by
    // the caller through opts.kx / opts.ky when known.
    if (opts.kx !== undefined) {
      e.x += opts.kx * 6;
      e.y += opts.ky * 6;
    }
  }
  if (e.hp <= 0) killEnemy(S, e, opts);
}

function killEnemy(S, e, opts) {
  opts = opts || {};
  var idx = S.enemies.indexOf(e);
  if (idx === -1) return;
  S.enemies.splice(idx, 1);
  var def = ENEMY_DEFS[e.type];
  if (!opts.byBomb) {
    registerKill(S, e, def);
  } else {
    // Bomb kills still drop shards, but grant no combo / edge bonus and
    // no kill score.
    dropShards(S, e);
  }
  fx('burst', e.x, e.y, '#EF476F', 12);
  fx('burst', e.x, e.y, '#FFB703', 6);
  if (!opts.byBomb) {
    fx('text', e.x, e.y - 14, '+' + fmtNum(lastKillScore(S)), '#FFD166');
  }
  playSfx('enemyDeath');
  maybeDropPowerup(S, e);
  // Splits (DESIGN §4): Bulwark -> 2 Drifters, Splitter -> 2 Skitters.
  if (e.type === 'bulwark' || e.type === 'splitter') {
    var child = e.type === 'bulwark' ? 'drifter' : 'skitter';
    for (var i = 0; i < 2; i++) {
      var c = makeEnemy(child, e.x + rand(-12, 12), e.y + rand(-12, 12), S.wave);
      S.enemies.push(c);
    }
  }
}

function dropShards(S, e) {
  var count = Math.max(1, Math.ceil(ENEMY_DEFS[e.type].hp / 2));
  for (var i = 0; i < count; i++) {
    var a = rand(0, TAU);
    S.shards.push({
      x: e.x,
      y: e.y,
      vx: Math.cos(a) * CFG.SHARD_DRIFT,
      vy: Math.sin(a) * CFG.SHARD_DRIFT,
      value: CFG.SHARD_VALUE,
      life: CFG.SHARD_LIFE,
    });
  }
}

// ---- collisions ----

function collideBullets(S) {
  var p = S.player;
  for (var i = S.bullets.length - 1; i >= 0; i--) {
    var b = S.bullets[i];
    var hit = false;
    for (var j = S.enemies.length - 1; j >= 0; j--) {
      var e = S.enemies[j];
      if (dist(b.x, b.y, e.x, e.y) <= b.r + e.r) {
        var bl = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
        damageEnemy(S, e, CFG.BULLET_DAMAGE, { kx: b.vx / bl, ky: b.vy / bl });
        hit = true;
        break;
      }
    }
    if (!hit && S.boss) {
      var boss = S.boss;
      if (dist(b.x, b.y, boss.x, boss.y) <= b.r + boss.r) {
        boss.hp -= CFG.BULLET_DAMAGE;
        boss.flash = 0.08;
        playSfx('enemyHit');
        if (boss.hp <= 0) killBoss(S);
        hit = true;
      }
    }
    if (hit) S.bullets.splice(i, 1);
  }
}

function collidePlayer(S) {
  var p = S.player;
  if (p.dead || p.invuln > 0) return;
  for (var i = S.enemies.length - 1; i >= 0; i--) {
    var e = S.enemies[i];
    if (dist(e.x, e.y, p.x, p.y) <= e.r + p.r) {
      // The enemy is destroyed by the collision; the player loses a life.
      S.enemies.splice(i, 1);
      fx('burst', e.x, e.y, '#EF476F', 10);
      hurtPlayer(S, e.x, e.y);
      return;
    }
  }
  if (S.boss && S.boss.state === 'sweep') {
    if (dist(S.boss.x, S.boss.y, p.x, p.y) <= S.boss.r + p.r) {
      hurtPlayer(S, S.boss.x, S.boss.y);
    }
  }
}

function collideEnemyBullets(S) {
  var p = S.player;
  for (var i = S.enemyBullets.length - 1; i >= 0; i--) {
    var eb = S.enemyBullets[i];
    var d = dist(eb.x, eb.y, p.x, p.y);
    if (!p.dead && p.invuln <= 0 && d <= p.r + eb.r) {
      S.enemyBullets.splice(i, 1);
      hurtPlayer(S, eb.x, eb.y);
      continue;
    }
    // Graze: inside 40 px without hitting, once per projectile.
    if (!p.dead && !eb.grazed && d <= CFG.GRAZE_R && d > p.r + eb.r) {
      eb.grazed = true;
      S.score += CFG.GRAZE_SCORE;
      S.killsScore += CFG.GRAZE_SCORE;
      S.combo.timer = Math.min(CFG.COMBO_WINDOW, S.combo.timer + CFG.GRAZE_COMBO_BONUS);
      fx('text', p.x, p.y - 24, 'GRAZE +25', '#EF476F');
    }
  }
}

function collideLighthouse(S) {
  if (S.biteT > 0) return;
  for (var i = S.enemies.length - 1; i >= 0; i--) {
    var e = S.enemies[i];
    if (dist(e.x, e.y, CFG.LIGHTHOUSE_X, CFG.LIGHTHOUSE_Y) <= CFG.LIGHTHOUSE_R + e.r * 0.5) {
      S.enemies.splice(i, 1);
      fx('burst', CFG.LIGHTHOUSE_X, CFG.LIGHTHOUSE_Y, '#EF476F', 10);
      S.pips -= 1;
      S.biteT = CFG.BITE_COOLDOWN;
      playSfx('playerDamage');
      fx('shake', 4, 0.15);
      if (S.pips <= 0) {
        S.pips = 0;
        triggerGameOver(S, 'lighthouse');
      }
      return;
    }
  }
}

function collideAll(S) {
  collideBullets(S);
  collidePlayer(S);
  collideEnemyBullets(S);
  collideLighthouse(S);
}

// ---- shards: drift, magnet, pickup ----

function updateShards(S, dt) {
  var p = S.player;
  var magnetR = (S.powerup.type === 'magnet') ? 200 : CFG.SHARD_MAGNET;
  if (S.shardChainT > 0) {
    S.shardChainT -= dt;
    if (S.shardChainT <= 0) S.shardChain = 0;
  }
  for (var i = S.shards.length - 1; i >= 0; i--) {
    var sh = S.shards[i];
    sh.life -= dt;
    if (sh.life <= 0) {
      S.shards.splice(i, 1);
      continue;
    }
    var d = dist(sh.x, sh.y, p.x, p.y);
    if (!p.dead && d <= magnetR) {
      var a = angleTo(sh.x, sh.y, p.x, p.y);
      sh.x += Math.cos(a) * 240 * dt;
      sh.y += Math.sin(a) * 240 * dt;
      d = dist(sh.x, sh.y, p.x, p.y);
    } else {
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
    }
    if (!p.dead && d <= CFG.SHARD_PICKUP_R) {
      S.shards.splice(i, 1);
      S.shardChainT = 1;
      collectShard(S, sh);
    }
  }
}
