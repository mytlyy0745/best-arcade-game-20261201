// player.js — skiff movement, aiming, firing, nova bomb, damage, respawn.
// The skiff always faces the mouse; movement and aiming are independent.

function resetPlayer(S) {
  S.player.x = CFG.RESPAWN_X;
  S.player.y = CFG.RESPAWN_Y;
  S.player.angle = -Math.PI / 2;
  S.player.r = CFG.PLAYER_R;
  S.player.invuln = 0;
  S.player.shield = false;
  S.player.fireT = 0;
  S.player.dead = false;
  S.player.respawnT = 0;
  S.player.muzzleT = 0;
}

function updatePlayer(S, dt) {
  var p = S.player;
  if (p.dead) {
    p.respawnT -= dt;
    if (p.respawnT <= 0) {
      p.dead = false;
      p.x = CFG.RESPAWN_X;
      p.y = CFG.RESPAWN_Y;
      p.invuln = CFG.INVULN_TIME;
      fx('ring', p.x, p.y, '#FFB703');
    }
    return;
  }
  var mv = moveVector();
  p.x = clamp(p.x + mv.x * CFG.PLAYER_SPEED * dt, p.r, CFG.W - p.r);
  p.y = clamp(p.y + mv.y * CFG.PLAYER_SPEED * dt, p.r, CFG.H - p.r);
  p.angle = angleTo(p.x, p.y, S.mouse.x, S.mouse.y);
  if (p.invuln > 0) p.invuln -= dt;
  if (p.muzzleT > 0) p.muzzleT -= dt;
  updateFiring(S, dt);
}

function updateFiring(S, dt) {
  var p = S.player;
  var rate = (S.powerup.type === 'rapid') ? CFG.RAPID_FIRE_RATE : CFG.FIRE_RATE;
  p.fireT -= dt;
  if (S.mouse.down && p.fireT <= 0) {
    p.fireT = 1 / rate;
    fireBolt(S);
  }
}

function fireBolt(S) {
  var p = S.player;
  var spread = (S.powerup.type === 'spread');
  var angles = spread ? [-0.21, 0, 0.21] : [0];
  for (var i = 0; i < angles.length; i++) {
    var a = p.angle + angles[i];
    var tipX = p.x + Math.cos(a) * (p.r + 6);
    var tipY = p.y + Math.sin(a) * (p.r + 6);
    S.bullets.push({
      x: tipX,
      y: tipY,
      vx: Math.cos(a) * CFG.BULLET_SPEED,
      vy: Math.sin(a) * CFG.BULLET_SPEED,
      r: CFG.BULLET_R,
    });
  }
  p.muzzleT = 0.05;
  playSfx('shoot');
}

function detonateNova(S) {
  if (S.phase !== 'playing' || S.bombs <= 0) return;
  S.bombs -= 1;
  playSfx('novaBomb');
  fx('ring', S.player.x, S.player.y, '#FFB703');
  fx('shake', 6, 0.25);
  S.enemyBullets.length = 0;
  // Bomb kills drop shards but grant no combo increment and no edge bonus.
  var victims = S.enemies.slice();
  for (var i = 0; i < victims.length; i++) {
    damageEnemy(S, victims[i], CFG.BOMB_DAMAGE, { byBomb: true });
  }
  if (S.boss) {
    S.boss.hp -= CFG.BOMB_BOSS_DAMAGE;
    S.boss.flash = 0.08;
    if (S.boss.hp <= 0) killBoss(S);
  }
}

// Damage / lives (DESIGN §8). A hit costs 1 life unless the shield absorbs
// it; the colliding enemy is destroyed (the boss never is).
function hurtPlayer(S, causeX, causeY) {
  var p = S.player;
  if (S.phase !== 'playing' || p.dead || p.invuln > 0) return false;
  if (p.shield) {
    p.shield = false;
    S.powerup.type = null;
    S.powerup.remaining = 0;
    p.invuln = 1.5;
    playSfx('playerDamage');
    fx('ring', p.x, p.y, '#2EC4B6');
    fx('text', p.x, p.y - 24, 'SHIELD!', '#2EC4B6');
    return true;
  }
  S.lives -= 1;
  p.invuln = CFG.INVULN_TIME;
  playSfx('playerDamage');
  fx('shake', 4, 0.15);
  fx('burst', p.x, p.y, '#EF476F', 12);
  if (S.lives <= 0) {
    triggerGameOver(S, 'skiff');
    return true;
  }
  p.dead = true;
  p.respawnT = CFG.RESPAWN_TIME;
  return true;
}

function startRespawn(S) {
  var p = S.player;
  p.dead = true;
  p.respawnT = CFG.RESPAWN_TIME;
}
