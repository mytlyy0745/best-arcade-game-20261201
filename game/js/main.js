// main.js — boot, fixed-timestep loop (60 Hz), state machine
// (title / playing / paused / waveclear / gameover) and the ?shot= hook.
// DOM access is guarded so the logic runs headless in Node for playtests.

// Button hit-boxes for the canvas UI (DESIGN §9). render.js draws the
// buttons at exactly these rects; input.js hit-tests clicks against them.
// (Coordinator integration fix: aligned to the rects render.js actually
// draws — START 380,392,200,52; RETRY 340,428,130,44; TITLE 490,428,130,44.)
var BUTTONS = {
  start: { x: 380, y: 392, w: 200, h: 52 },
  retry: { x: 340, y: 428, w: 130, h: 44 },
  titleBtn: { x: 490, y: 428, w: 130, h: 44 },
};

var S = null;
var _acc = 0;
var _lastT = 0;
var _rafId = 0;
var _canvas = null;
var _ctx = null;

function getCtx() {
  if (_ctx) return _ctx;
  if (!_canvas && typeof document !== 'undefined') {
    _canvas = document.getElementById('game');
  }
  if (!_canvas || typeof _canvas.getContext !== 'function') return null;
  _ctx = _canvas.getContext('2d');
  return _ctx;
}

function createState() {
  setSeed(1337);
  return {
    phase: 'title',
    time: 0,
    score: 0,
    killsScore: 0,
    shardsScore: 0,
    waveBonusTotal: 0,
    lives: CFG.PLAYER_LIVES,
    pips: CFG.LIGHTHOUSE_PIPS,
    wave: 1,
    combo: { count: 0, mult: 1, timer: 0, timerMax: CFG.COMBO_WINDOW },
    bombs: CFG.BOMB_START,
    powerup: { type: null, remaining: 0 },
    player: { x: CFG.RESPAWN_X, y: CFG.RESPAWN_Y, angle: -Math.PI / 2, r: CFG.PLAYER_R, invuln: 0, shield: false, fireT: 0, dead: false, respawnT: 0, muzzleT: 0 },
    lighthouse: { x: CFG.LIGHTHOUSE_X, y: CFG.LIGHTHOUSE_Y, beamAngle: 0, beamOff: false },
    enemies: [],
    boss: null,
    bullets: [],
    enemyBullets: [],
    shards: [],
    powerupDrops: [],
    particles: [],
    texts: [],
    banner: null,
    shake: { t: 0, mag: 0 },
    mouse: { x: 480, y: 200, down: false },
    best: loadBest(),
    gameover: null,
    waveState: { queue: [], spawnT: 0, mode: 'spawning', breatherT: 0 },
    biteT: 0,
    slowmoT: 0,
    timeScale: 1,
    pendingGameOver: null,
    shardChain: 0,
    shardChainT: 0,
    frozen: false,
  };
}

function newRun() {
  S = createState();
  resetPlayer(S);
  S.phase = 'playing';
  playSfx('startMusic', 'play');
  startWave(S, 1);
}

function toTitleScreen() {
  var best = S ? S.best : loadBest();
  S = createState();
  S.best = best;
  S.phase = 'title';
  playSfx('startMusic', 'title');
}

function triggerGameOver(S, reason) {
  if (S.phase === 'gameover' || S.pendingGameOver) return;
  S.pendingGameOver = reason;
  S.slowmoT = CFG.SLOWMO_TIME;
  S.timeScale = CFG.SLOWMO_SCALE;
  var cx = reason === 'lighthouse' ? CFG.LIGHTHOUSE_X : S.player.x;
  var cy = reason === 'lighthouse' ? CFG.LIGHTHOUSE_Y : S.player.y;
  fx('burst', cx, cy, '#FFB703', 40);
  fx('burst', cx, cy, '#EF476F', 30);
  fx('shake', 6, 0.3);
}

function finishGameOver(S) {
  var reason = S.pendingGameOver;
  S.pendingGameOver = null;
  S.timeScale = 1;
  S.lighthouse.beamOff = true;
  S.gameover = computeGameOver(S, reason);
  S.phase = 'gameover';
  playSfx('gameOver');
  if (S.gameover.newBest) playSfx('newBest');
}

function togglePause(S) {
  if (S.phase === 'playing' || S.phase === 'waveclear') {
    S.phase = 'paused';
  } else if (S.phase === 'paused') {
    S.phase = S.waveState.mode === 'breather' ? 'waveclear' : 'playing';
  }
}


// ---- per-frame update ----

function updateParticles(S, dt) {
  for (var i = S.particles.length - 1; i >= 0; i--) {
    var pt = S.particles[i];
    pt.life -= dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    // Expanding-ring particles (nova bomb, boss death) grow to maxR
    // over their life; without this they would render frozen at r=8.
    if (pt.kind === 'ring' && pt.maxR) {
      pt.r = pt.maxR * (1 - Math.max(0, pt.life) / pt.maxLife);
    }
    if (pt.life <= 0) S.particles.splice(i, 1);
  }
  for (var j = S.texts.length - 1; j >= 0; j--) {
    var tx = S.texts[j];
    tx.life -= dt;
    tx.y -= 30 * dt;
    if (tx.life <= 0) S.texts.splice(j, 1);
  }
}

function handleKeys(S) {
  if (consumePressed('KeyM')) playSfx('toggleMute');
  if (S.phase === 'title') {
    if (consumePressed('Enter')) newRun();
    return;
  }
  if (S.phase === 'playing' || S.phase === 'waveclear') {
    if (consumePressed('Space')) detonateNova(S);
    if (consumePressed('KeyP') || consumePressed('Escape')) togglePause(S);
    return;
  }
  if (S.phase === 'paused') {
    if (consumePressed('KeyP') || consumePressed('Escape')) togglePause(S);
    if (consumePressed('KeyR')) newRun();
    return;
  }
  if (S.phase === 'gameover') {
    if (consumePressed('Enter') || consumePressed('KeyR')) newRun();
  }
}

function handleClicks(S) {
  var c = Input.clicked;
  if (!c) return;
  if (S.phase === 'title' && pointInRect(c.x, c.y, BUTTONS.start)) {
    newRun();
  } else if (S.phase === 'paused') {
    togglePause(S);
  } else if (S.phase === 'gameover') {
    if (pointInRect(c.x, c.y, BUTTONS.retry)) newRun();
    else if (pointInRect(c.x, c.y, BUTTONS.titleBtn)) toTitleScreen();
  }
}

function update(dt) {
  if (!S || S.frozen) return;
  S.time += dt;
  S.lighthouse.beamAngle += (Math.PI / 6) * dt; // 30 degrees per second
  if (S.banner) {
    S.banner.timer -= dt;
    if (S.banner.countdown != null && S.waveState.mode === 'breather') {
      S.banner.countdown = Math.ceil(S.waveState.breatherT);
    }
    if (S.banner.timer <= 0) S.banner = null;
  }
  if (S.shake.t > 0) S.shake.t -= dt;
  updateParticles(S, dt);
  if (S.phase === 'title' || S.phase === 'paused' || S.phase === 'gameover') {
    // Keys and clicks still have to work on frozen screens (Enter to
    // start, P to resume, R / RETRY to restart).
    handleKeys(S);
    handleClicks(S);
    endFrameInput();
    return;
  }
  if (S.pendingGameOver) {
    S.slowmoT -= dt;
    if (S.slowmoT <= 0) finishGameOver(S);
    /* D3: swallow input during the death slow-mo — a stale Enter/R
       pressed here must not fire on the game-over screen and skip it. */
    endFrameInput();
    return;
  }
  handleKeys(S);
  handleClicks(S);
  S.mouse.x = Input.mouse.x;
  S.mouse.y = Input.mouse.y;
  S.mouse.down = Input.mouse.down;
  if (S.phase !== 'playing' && S.phase !== 'waveclear') return;
  var scaled = dt * S.timeScale;
  if (S.biteT > 0) S.biteT -= scaled;
  updatePlayer(S, scaled);
  updateEnemies(S, scaled);
  updateBoss(S, scaled);
  updateWaves(S, scaled);
  updateBullets(S, scaled);
  collideAll(S);
  updateShards(S, scaled);
  updatePowerupDrops(S, scaled);
  tickCombo(S, scaled);
  tickPowerup(S, scaled);
  endFrameInput();
}

function renderFrame() {
  if (!S) return;
  try {
    // render.js (art) exposes window.render(ctx, S); the earlier
    // Render.draw(S) call matched nothing, so no frame ever drew.
    var ctx = getCtx();
    if (ctx && typeof window !== 'undefined' && typeof window.render === 'function') {
      window.render(ctx, S);
    }
  } catch (e) { /* a render fault must never kill the loop */ }
}

function frame(now) {
  if (!S || S.frozen) return;
  var dt = _lastT ? Math.min(0.1, (now - _lastT) / 1000) : 1 / 60;
  _lastT = now;
  _acc += dt;
  var steps = 0;
  while (_acc >= 1 / 60 && steps < 5) {
    update(1 / 60);
    _acc -= 1 / 60;
    steps++;
  }
  renderFrame();
  if (typeof requestAnimationFrame !== 'undefined') {
    _rafId = requestAnimationFrame(frame);
  }
}


// ---- deterministic screenshot hook (DESIGN §12) ----
// ?shot=N sets the exact scene, seeds the RNG to 1337, renders one frame
// and freezes: no spawning, no timers, no randomness afterwards.

function _shotEnemy(type, x, y, flash) {
  var e = makeEnemy(type, x, y, S.wave);
  e.x = x;
  e.y = y;
  if (flash) e.flash = 0.08;
  S.enemies.push(e);
  return e;
}

function _shotShard(x, y) {
  S.shards.push({ x: x, y: y, vx: 0, vy: 0, value: CFG.SHARD_VALUE, life: CFG.SHARD_LIFE });
}

/* Staged explosion: scatter the sparks around the blast point at spawn
   (shot mode is frozen, so particles never drift from their spawn point —
   v1 stacked all of them on one pixel and the burst was invisible).
   Bigger sparks, wider spread, plus an optional frozen mid-expansion ring
   so the blast reads as a blast in a single frame. */
function _shotBurst(x, y, color, n, ringR) {
  for (var i = 0; i < n; i++) {
    var a = rand(0, TAU);
    var sp = rand(40, 160);
    var off = rand(6, 52);
    S.particles.push({
      x: x + Math.cos(a) * off, y: y + Math.sin(a) * off,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: 0.5, maxLife: 0.5, size: rand(2.5, 5), color: color,
    });
  }
  if (ringR) {
    S.particles.push({
      kind: 'ring', x: x, y: y, vx: 0, vy: 0,
      life: 0.6, maxLife: 0.6, size: 5,
      r: ringR, maxR: ringR + 30, color: color,
    });
  }
}

function applyShot(n) {
  S = createState();
  setSeed(1337);
  S.frozen = true;
  if (n === 1) {
    // Cover: wave 4 mid-battle, score 12,450, combo x3, Spread Shot live.
    S.phase = 'playing';
    S.wave = 4;
    S.score = 12450;
    S.killsScore = 9000;
    S.shardsScore = 2250;
    S.waveBonusTotal = 1200;
    S.lives = 3;
    S.pips = 3;
    S.combo = { count: 12, mult: 3, timer: 2.1, timerMax: 3 };
    S.bombs = 1;
    S.powerup = { type: 'spread', remaining: 7 };
    /* Player down-left of the lighthouse but OFF the beam axis: the
       beam sweeps up-right / down-left at 45 deg, so (380,320) sat
       inside the opposite beam and the skiff washed out. (350,450)
       is ~68 px clear of the beam axis and reads as a boat on open
       water, firing up-right at the Bulwark. */
    S.player.x = 350;
    S.player.y = 450;
    S.player.angle = angleTo(350, 450, 660, 230);
    S.mouse = { x: 660, y: 230, down: true };
    S.lighthouse.beamAngle = -Math.PI / 4;
    /* Enemy cluster pulled in tight around the lighthouse instead of
       scattered to the far edges, so the frame reads as one battle. */
    _shotEnemy('drifter', 545, 300);
    _shotEnemy('drifter', 615, 325);
    _shotEnemy('drifter', 505, 385);
    _shotEnemy('skitter', 840, 190);
    _shotEnemy('skitter', 175, 255);
    _shotEnemy('spitter', 280, 130);
    /* Bulwark: NO hit-flash on the staged one (the v1 white wash
       turned it into a pale smiley balloon); its darker, plated
       render now carries it on its own. */
    _shotEnemy('bulwark', 660, 230);
    /* Shard field, mid-screen around the fight. */
    _shotShard(520, 340);
    _shotShard(580, 300);
    _shotShard(640, 350);
    _shotShard(470, 400);
    _shotShard(560, 420);
    _shotShard(700, 300);
    _shotShard(430, 320);
    _shotShard(610, 260);
    _shotShard(480, 460);
    /* Ember explosion beside the Bulwark: bigger burst, wider
       scatter, and a frozen mid-expansion ring so it reads. */
    _shotBurst(590, 215, '#FFB703', 26, 48);
    _shotBurst(590, 215, '#EF476F', 12);
    _shotBurst(590, 215, '#FF9F43', 10);
    /* Visible bolt stream: 5 amber bolts in flight from the skiff
       toward the Bulwark, so the cover shows the player shooting. */
    var fa = angleTo(350, 450, 660, 230);
    for (var bi = 0; bi < 5; bi++) {
      var bd = 55 + bi * 52;
      S.bullets.push({
        x: 350 + Math.cos(fa) * bd, y: 450 + Math.sin(fa) * bd,
        vx: Math.cos(fa) * 520, vy: Math.sin(fa) * 520, r: 4,
      });
    }
  } else if (n === 2) {
    // Boss fight: wave 5, Tidecaller at 55% HP, Shield active.
    S.phase = 'playing';
    S.wave = 5;
    S.score = 28300;
    S.killsScore = 20000;
    S.shardsScore = 5300;
    S.waveBonusTotal = 3000;
    S.lives = 2;
    S.pips = 2;
    S.combo = { count: 7, mult: 2, timer: 2.0, timerMax: 3 };
    S.bombs = 2;
    S.powerup = { type: 'shield', remaining: 20 };
    /* Player down-left on open water (v1 had it almost under the
       boss), so the fan spray crosses open water diagonally. */
    S.player.x = 300;
    S.player.y = 420;
    S.player.shield = true;
    S.player.angle = angleTo(300, 420, 660, 150);
    S.mouse = { x: 660, y: 150, down: false };
    /* Boss up-right, clear of the lighthouse tower (v1 parked it at
       (480,150), directly over the lantern room) and clear of the
       HP bar's worst overlap: tower spans x 463–497, boss spans
       x 590–730. */
    S.boss = {
      x: 660, y: 150, r: 70, hp: 66, maxHp: 120,
      attack: 0, attackT: 1.2, telegraph: 0, state: 'park',
      angle: angleTo(660, 150, 300, 420), flash: 0,
      sweepX: 0, sweepY: 0, bossNumber: 1, executed: false,
    };
    _shotEnemy('drifter', 50, 120);
    _shotEnemy('drifter', 910, 430);
    _shotEnemy('drifter', 110, 505);
    /* Fan spray: v1 placed all 5 orbs on ONE ray at increasing
       distance, which read as a dotted vertical line. Now a real
       120-degree-style fan — 5 orbs on spread angles around the
       boss→player aim, staggered distances, each flying along its
       own angle, so the pattern spreads across open water. */
    var fa = angleTo(660, 150, 300, 420);
    for (var i = 0; i < 5; i++) {
      var oa = fa + (i - 2) * 0.22;
      var od = 150 + (i % 2) * 45;
      S.enemyBullets.push({
        x: 660 + Math.cos(oa) * od,
        y: 150 + Math.sin(oa) * od,
        vx: Math.cos(oa) * 110, vy: Math.sin(oa) * 110,
        r: 6, grazed: false,
      });
    }
  } else if (n === 3) {
    // Wave 6 cleared: banner, nova ring, shard field.
    S.phase = 'waveclear';
    S.wave = 6;
    S.score = 41750;
    S.killsScore = 30000;
    S.shardsScore = 9650;
    S.waveBonusTotal = 2100;
    S.lives = 3;
    S.pips = 3;
    S.combo = { count: 18, mult: 4, timer: 2.0, timerMax: 3 };
    S.bombs = 2;
    S.powerup = { type: null, remaining: 0 };
    S.player.x = 300;
    S.player.y = 300;
    S.player.angle = angleTo(300, 300, 820, 120);
    S.mouse = { x: 820, y: 120, down: false };
    /* D17: live wave-6 bonus is 100*6 + 25*2 bombs = +650. */
    S.banner = { title: 'WAVE 6 CLEARED!', sub: 'WAVE BONUS +650', timer: 2.5, countdown: 4 };
    S.waveState = { queue: [], spawnT: 0, mode: 'breather', breatherT: 4 };
    for (var k = 0; k < 24; k++) {
      var ra = (k / 24) * TAU;
      S.particles.push({
        x: 300 + Math.cos(ra) * 120, y: 300 + Math.sin(ra) * 120,
        vx: Math.cos(ra) * 60, vy: Math.sin(ra) * 60,
        life: 0.5, maxLife: 0.5, size: 3, color: '#FFB703',
      });
    }
    _shotEnemy('drifter', 820, 120, true);
    _shotBurst(820, 120, '#EF476F', 12);
    _shotShard(360, 260);
    _shotShard(420, 320);
    _shotShard(480, 260);
    _shotShard(540, 340);
    _shotShard(600, 280);
    _shotShard(380, 200);
    _shotShard(660, 360);
    _shotShard(500, 420);
  } else if (n === 4) {
    // Game over after wave 7: 31,200 + 9,400 + 12,220 + 500 = 53,320.
    S.phase = 'gameover';
    S.wave = 7;
    S.score = 52820;
    S.killsScore = 31200;
    S.shardsScore = 9400;
    S.waveBonusTotal = 12220;
    S.lives = 1;
    S.pips = 0;
    S.combo = { count: 0, mult: 1, timer: 0, timerMax: 3 };
    S.bombs = 0;
    S.powerup = { type: null, remaining: 0 };
    S.lighthouse.beamOff = true;
    S.best = { score: 53320, wave: 7 };
    S.gameover = {
      reason: 'lighthouse',
      killsScore: 31200,
      shardsScore: 9400,
      waveBonusTotal: 12220,
      lifeBonus: 500,
      finalScore: 53320,
      bestWave: 7,
      bestScore: 53320,
      newBest: true,
    };
  }
  renderFrame();
}

// ---- boot ----

function boot() {
  if (typeof document === 'undefined') return;
  _canvas = document.getElementById('game');
  attachInput(_canvas);
  var shot = 0;
  try {
    var q = new URLSearchParams(window.location.search);
    shot = parseInt(q.get('shot') || '0', 10) || 0;
  } catch (e) { shot = 0; }
  if (shot >= 1 && shot <= 4) {
    applyShot(shot);
    return;
  }
  S = createState();
  S.phase = 'title';
  playSfx('startMusic', 'title');
  _lastT = 0;
  if (typeof requestAnimationFrame !== 'undefined') {
    _rafId = requestAnimationFrame(frame);
  }
}

if (typeof document !== 'undefined') boot();

// Headless handle: a Node harness can load the classic scripts in order
// and drive the game through this object (no DOM needed).
if (typeof globalThis !== 'undefined') {
  globalThis.EmberTide = {
    createState: createState,
    newRun: newRun,
    update: update,
    step: update,
    applyShot: applyShot,
    triggerGameOver: triggerGameOver,
    finishGameOver: finishGameOver,
    getState: function () { return S; },
    setState: function (s) { S = s; },
  };
}
