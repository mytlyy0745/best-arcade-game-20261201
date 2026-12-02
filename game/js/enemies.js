// enemies.js — the 7 enemy types (DESIGN §4) plus the Tidecaller boss.
// Every enemy drifts toward the lighthouse unless its behaviour says
// otherwise; contact with the player costs 1 life, contact with the
// lighthouse costs 1 flame pip.

function makeEnemy(type, x, y, wave) {
  var def = ENEMY_DEFS[type];
  return {
    type: type,
    x: x,
    y: y,
    r: def.r,
    hp: scaledHp(type, wave),
    maxHp: scaledHp(type, wave),
    speed: scaledSpeed(type, wave),
    flash: 0,
    angle: 0,
    state: 'seek',
    t: rand(0, 2),
    wobble: rand(0, TAU),
    grazed: false,
    vx: 0,
    vy: 0,
  };
}

function spawnPointAtEdge(S) {
  var edge;
  var x = 0;
  var y = 0;
  for (var tries = 0; tries < 8; tries++) {
    edge = randInt(0, 3);
    if (edge === 0) { x = rand(0, CFG.W); y = -CFG.SPAWN_MARGIN; }
    else if (edge === 1) { x = CFG.W + CFG.SPAWN_MARGIN; y = rand(0, CFG.H); }
    else if (edge === 2) { x = rand(0, CFG.W); y = CFG.H + CFG.SPAWN_MARGIN; }
    else { x = -CFG.SPAWN_MARGIN; y = rand(0, CFG.H); }
    if (dist(x, y, S.player.x, S.player.y) >= CFG.SPAWN_MIN_PLAYER_DIST) break;
  }
  return { x: x, y: y };
}

function spawnEnemy(S, type) {
  var pt = spawnPointAtEdge(S);
  var e = makeEnemy(type, pt.x, pt.y, S.wave);
  S.enemies.push(e);
  return e;
}

function spawnEnemyAt(S, type, x, y) {
  var e = makeEnemy(type, x, y, S.wave);
  S.enemies.push(e);
  return e;
}

function spawnBoss(S) {
  var n = Math.floor(S.wave / 5);
  var hp = BOSS_DEF.baseHp + BOSS_DEF.hpPerBoss * (n - 1);
  S.boss = {
    x: CFG.W / 2,
    y: -BOSS_DEF.r - 10,
    r: BOSS_DEF.r,
    hp: hp,
    maxHp: hp,
    attack: 0,
    attackT: 0,
    telegraph: 0,
    state: 'enter',
    angle: 0,
    flash: 0,
    sweepX: 0,
    sweepY: 0,
    bossNumber: n,
  };
  playSfx('waveHorn', true);
  S.banner = {
    title: '⚠ THE GLOOM TIDECALLER APPROACHES',
    sub: 'WAVE ' + S.wave + ' — BOSS',
    timer: CFG.WARNING_TIME,
    danger: true,
  };
}

// ---- movement AI (one behaviour per type, DESIGN §4) ----

function updateEnemies(S, dt) {
  var p = S.player;
  for (var i = S.enemies.length - 1; i >= 0; i--) {
    var e = S.enemies[i];
    e.t += dt;
    if (e.flash > 0) e.flash -= dt;
    var dx;
    var dy;
    var d;
    var a;
    if (e.type === 'drifter' || e.type === 'splitter') {
      a = angleTo(e.x, e.y, CFG.LIGHTHOUSE_X, CFG.LIGHTHOUSE_Y);
      var wob = Math.sin(e.t * 3 + e.wobble) * 20;
      var px = -Math.sin(a);
      var py = Math.cos(a);
      e.x += (Math.cos(a) * e.speed) * dt + px * wob * dt;
      e.y += (Math.sin(a) * e.speed) * dt + py * wob * dt;
      e.angle = a;
    } else if (e.type === 'skitter') {
      a = angleTo(e.x, e.y, p.x, p.y);
      var zig = Math.sin(e.t * 6) * 0.7;
      var burst = (Math.sin(e.t * 2.4) > 0.6) ? 1.8 : 1;
      e.x += Math.cos(a + zig) * e.speed * burst * dt;
      e.y += Math.sin(a + zig) * e.speed * burst * dt;
      e.angle = a;
    } else if (e.type === 'spitter') {
      d = dist(e.x, e.y, CFG.LIGHTHOUSE_X, CFG.LIGHTHOUSE_Y);
      if (d > 220) {
        a = angleTo(e.x, e.y, CFG.LIGHTHOUSE_X, CFG.LIGHTHOUSE_Y);
        e.x += Math.cos(a) * e.speed * dt;
        e.y += Math.sin(a) * e.speed * dt;
        e.angle = a;
      } else {
        e.shotT = (e.shotT || 0) - dt;
        if (e.shotT <= 0) {
          e.shotT = 2.5;
          e.volley = 3;
          e.volleyT = 0;
        }
        if (e.volley > 0) {
          e.volleyT = (e.volleyT || 0) - dt;
          if (e.volleyT <= 0) {
            e.volleyT = 0.18;
            e.volley -= 1;
            var sa = angleTo(e.x, e.y, CFG.LIGHTHOUSE_X, CFG.LIGHTHOUSE_Y);
            S.enemyBullets.push({
              x: e.x, y: e.y,
              vx: Math.cos(sa) * 90, vy: Math.sin(sa) * 90,
              r: 6, grazed: false,
            });
          }
        }
      }
    } else if (e.type === 'bulwark') {
      a = angleTo(e.x, e.y, CFG.LIGHTHOUSE_X, CFG.LIGHTHOUSE_Y);
      e.x += Math.cos(a) * e.speed * dt;
      e.y += Math.sin(a) * e.speed * dt;
      e.angle = a;
    } else if (e.type === 'wisp') {
      if (e.state === 'seek' && e.t > 2) e.state = 'dive';
      if (e.state === 'seek') {
        var orbitA = angleTo(p.x, p.y, e.x, e.y) + dt * 1.6;
        e.x = p.x + Math.cos(orbitA) * 140;
        e.y = p.y + Math.sin(orbitA) * 140;
        e.angle = angleTo(e.x, e.y, p.x, p.y);
      } else {
        a = angleTo(e.x, e.y, p.x, p.y);
        e.x += Math.cos(a) * e.speed * dt;
        e.y += Math.sin(a) * e.speed * dt;
        e.angle = a;
      }
    } else if (e.type === 'maw') {
      if (e.state === 'telegraph') {
        if (e.t > 0.5) {
          e.state = 'lunge';
          e.t = 0;
          e.lungeA = angleTo(e.x, e.y, p.x, p.y);
        }
      } else if (e.state === 'lunge') {
        e.x += Math.cos(e.lungeA) * 260 * dt;
        e.y += Math.sin(e.lungeA) * 260 * dt;
        if (e.t > 0.5) { e.state = 'seek'; e.t = 0; }
      } else {
        a = angleTo(e.x, e.y, p.x, p.y);
        e.x += Math.cos(a) * e.speed * dt;
        e.y += Math.sin(a) * e.speed * dt;
        e.angle = a;
        if (e.t > 4) { e.state = 'telegraph'; e.t = 0; e.flash = 0.5; }
      }
    }
    // Keep enemies inside a loose margin so they never get stuck off-screen.
    e.x = clamp(e.x, -60, CFG.W + 60);
    e.y = clamp(e.y, -60, CFG.H + 60);
  }
}

// ---- boss behaviour (DESIGN §4): enter, park, then cycle fan / summon / sweep ----

function updateBoss(S, dt) {
  var b = S.boss;
  if (!b) return;
  var p = S.player;
  if (b.flash > 0) b.flash -= dt;
  b.angle = angleTo(b.x, b.y, p.x, p.y);
  if (b.state === 'enter') {
    b.y += 60 * dt;
    if (b.y >= CFG.LIGHTHOUSE_Y - BOSS_DEF.parkDist) {
      b.y = CFG.LIGHTHOUSE_Y - BOSS_DEF.parkDist;
      b.state = 'park';
      b.attack = 0;
      b.attackT = 0;
      b.executed = false;
    }
    return;
  }
  if (b.state === 'sweep') {
    var d = dist(b.x, b.y, b.sweepX, b.sweepY);
    var step = BOSS_DEF.sweepSpeed * dt;
    if (d <= step) {
      b.x = b.sweepX;
      b.y = b.sweepY;
      b.state = 'return';
    } else {
      b.x += (b.sweepX - b.x) / d * step;
      b.y += (b.sweepY - b.y) / d * step;
    }
    return;
  }
  if (b.state === 'return') {
    var parkX = CFG.LIGHTHOUSE_X;
    var parkY = CFG.LIGHTHOUSE_Y - BOSS_DEF.parkDist;
    var rd = dist(b.x, b.y, parkX, parkY);
    var rstep = 140 * dt;
    if (rd <= rstep) {
      b.x = parkX;
      b.y = parkY;
      b.state = 'park';
    } else {
      b.x += (parkX - b.x) / rd * rstep;
      b.y += (parkY - b.y) / rd * rstep;
    }
    return;
  }
  // Parked: run the 3 s attack cycle with a 0.6 s telegraph.
  b.attackT += dt;
  b.telegraph = b.attackT < BOSS_DEF.telegraphTime ? 1 : 0;
  if (b.attackT >= BOSS_DEF.telegraphTime && !b.executed) {
    b.executed = true;
    runBossAttack(S);
  }
  if (b.attackT >= BOSS_DEF.attackTime) {
    b.attack = (b.attack + 1) % 3;
    b.attackT = 0;
    b.executed = false;
  }
}

function runBossAttack(S) {
  var b = S.boss;
  if (!b) return;
  var p = S.player;
  if (b.attack === 0) {
    // Fan spray: 9 orbs across 120 degrees, aimed at the player.
    var base = angleTo(b.x, b.y, p.x, p.y);
    for (var i = 0; i < BOSS_DEF.fanCount; i++) {
      var a = base - BOSS_DEF.fanSpread / 2 +
        (BOSS_DEF.fanSpread * i) / (BOSS_DEF.fanCount - 1);
      S.enemyBullets.push({
        x: b.x, y: b.y,
        vx: Math.cos(a) * BOSS_DEF.fanSpeed,
        vy: Math.sin(a) * BOSS_DEF.fanSpeed,
        r: 6, grazed: false,
      });
    }
  } else if (b.attack === 1) {
    // Summon: 4 Drifters on wave 5, 3 Drifters + 2 Skitters from wave 10.
    if (S.wave < 10) {
      for (var j = 0; j < 4; j++) spawnEnemy(S, 'drifter');
    } else {
      for (var k = 0; k < 3; k++) spawnEnemy(S, 'drifter');
      for (var m = 0; m < 2; m++) spawnEnemy(S, 'skitter');
    }
  } else {
    // Sweep: charge at the player's position at the telegraph moment.
    b.sweepX = p.x;
    b.sweepY = p.y;
    b.state = 'sweep';
  }
}

function killBoss(S) {
  var b = S.boss;
  if (!b) return;
  var scored = BOSS_DEF.scorePerBoss * b.bossNumber * comboMult(S);
  S.score += scored;
  S.killsScore += scored;
  _lastKillScore = scored;
  touchCombo(S);
  dropBossRewards(S);
  fx('burst', b.x, b.y, '#EF476F', 30);
  fx('burst', b.x, b.y, '#FFB703', 20);
  fx('shake', 2, 0.1);
  fx('text', b.x, b.y - 80, '+' + fmtNum(scored), '#FFD166');
  playSfx('bossDeath');
  // The boss's summons burst with it (no score) so the wave can clear.
  var leftovers = S.enemies.slice();
  for (var i = 0; i < leftovers.length; i++) {
    fx('burst', leftovers[i].x, leftovers[i].y, '#EF476F', 8);
  }
  S.enemies.length = 0;
  S.boss = null;
  playSfx('startMusic', 'play');
}
