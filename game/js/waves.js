// waves.js — wave definitions (§5), spawn queue, pacing, breather,
// wave-clear bonus, boss-wave flow, pip restore and bomb grants.

function buildSpawnQueue(wave) {
  var mix;
  if (WAVE_DEFS[wave]) {
    mix = WAVE_DEFS[wave];
  } else {
    // Wave 11+: total 40 + 4 per wave past 10, capped at 60. Each wave
    // past 11 adds 2 Drifters, 1 Skitter and 1 Spitter to the wave-11 mix;
    // past the 60 cap the surplus is trimmed from Drifters first.
    var e = wave - 10;
    mix = {
      drifter: 16 + 2 * (e - 1),
      skitter: 9 + (e - 1),
      spitter: 7 + (e - 1),
      bulwark: 4,
      maw: 3,
      splitter: 3,
      wisp: 2,
    };
    var total = 0;
    for (var mk in mix) total += mix[mk];
    while (total > 60 && mix.drifter > 0) { mix.drifter -= 1; total -= 1; }
    while (total > 60 && mix.skitter > 0) { mix.skitter -= 1; total -= 1; }
  }
  var queue = [];
  var types = Object.keys(mix).sort();
  for (var i = 0; i < types.length; i++) {
    for (var j = 0; j < mix[types[i]]; j++) queue.push(types[i]);
  }
  // Deterministic shuffle with the seeded RNG.
  for (var k = queue.length - 1; k > 0; k--) {
    var m = Math.floor(rnd() * (k + 1));
    var tmp = queue[k];
    queue[k] = queue[m];
    queue[m] = tmp;
  }
  // Wave 1 opens gently: the first 15 s spawn Drifters from the top edge
  // only — enforced by keeping Drifters first in the queue.
  if (wave === 1) {
    queue.sort(function (a, b) { return (a === 'drifter' ? 0 : 1) - (b === 'drifter' ? 0 : 1); });
  }
  return queue;
}

function startWave(S, wave) {
  S.wave = wave;
  S.waveState.queue = [];
  S.waveState.spawnT = 0;
  S.waveState.mode = 'spawning';
  S.waveState.breatherT = 0;
  if (waveIsBoss(wave)) {
    spawnBoss(S);
    playSfx('startMusic', 'boss');
  } else {
    S.waveState.queue = buildSpawnQueue(wave);
    S.banner = { title: 'WAVE ' + wave, sub: '', timer: CFG.WARNING_TIME };
    playSfx('waveHorn', false);
  }
  S.phase = 'playing';
}

function updateWaves(S, dt) {
  var ws = S.waveState;
  if (S.phase === 'waveclear') {
    ws.breatherT -= dt;
    if (ws.breatherT <= 0) {
      startWave(S, S.wave + 1);
    }
    return;
  }
  if (S.phase !== 'playing') return;
  if (waveIsBoss(S.wave)) {
    if (!S.boss && S.enemies.length === 0) onWaveCleared(S);
    return;
  }
  if (ws.queue.length > 0 && S.enemies.length < waveMaxConcurrent(S.wave)) {
    ws.spawnT -= dt;
    if (ws.spawnT <= 0) {
      ws.spawnT = waveSpawnInterval(S.wave);
      spawnEnemy(S, ws.queue.shift());
    }
  }
  if (ws.queue.length === 0 && S.enemies.length === 0 && !S.boss) {
    onWaveCleared(S);
  }
}

// Wave-clear (DESIGN §5): bonus 100 x wave + 25 per unused bomb; a pip
// comes back after a boss wave; a bomb is granted after boss waves and
// every 3rd wave clear. Then a 4 s breather before the next wave.
function onWaveCleared(S) {
  var bonus = 100 * S.wave + 25 * S.bombs;
  S.score += bonus;
  S.waveBonusTotal += bonus;
  grantBombIfDue(S, S.wave);
  if (waveIsBoss(S.wave) && S.pips < CFG.LIGHTHOUSE_PIPS) {
    S.pips += 1;
  }
  S.banner = {
    title: 'WAVE ' + S.wave + ' CLEARED!',
    sub: 'WAVE BONUS +' + fmtNum(bonus),
    timer: CFG.BANNER_TIME,
    countdown: CFG.WAVE_BREATHER,
  };
  S.waveState.breatherT = CFG.WAVE_BREATHER;
  S.waveState.mode = 'breather';
  S.phase = 'waveclear';
  playSfx('waveClear');
  fx('ring', CFG.LIGHTHOUSE_X, CFG.LIGHTHOUSE_Y, '#FFB703');
}
