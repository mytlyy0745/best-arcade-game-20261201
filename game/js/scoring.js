// scoring.js — kill score, shards, combo (§6), wave/life bonuses,
// best score in localStorage under key 'ember-tide-best'.

var _lastKillScore = 0;

function lastKillScore(S) {
  return _lastKillScore;
}

function comboMult(S) {
  return Math.min(CFG.COMBO_MAX_MULT, 1 + Math.floor(S.combo.count / 5));
}

function touchCombo(S) {
  // A kill refreshes the 3 s combo window and raises the count.
  var before = comboMult(S);
  S.combo.count += 1;
  S.combo.timer = CFG.COMBO_WINDOW;
  S.combo.timerMax = CFG.COMBO_WINDOW;
  S.combo.mult = comboMult(S);
  if (S.combo.mult > before) {
    playSfx('comboUp');
    fx('text', S.player.x, S.player.y - 30, 'x' + S.combo.mult + '!', '#FFD166');
  }
}

function tickCombo(S, dt) {
  if (S.combo.count === 0) return;
  S.combo.timer -= dt;
  if (S.combo.timer <= 0) {
    S.combo.count = 0;
    S.combo.mult = 1;
    S.combo.timer = 0;
  }
}

function edgeBonusFactor(S, e) {
  var f = 1;
  if (dist(e.x, e.y, S.player.x, S.player.y) <= CFG.EDGE_PLAYER_R) f += 0.5;
  if (dist(e.x, e.y, CFG.LIGHTHOUSE_X, CFG.LIGHTHOUSE_Y) <= CFG.EDGE_LIGHT_R) f += 0.5;
  return f;
}

function registerKill(S, e, def) {
  var base = def.score;
  var factor = edgeBonusFactor(S, e);
  var scored = round10(base * factor) * comboMult(S);
  _lastKillScore = scored;
  S.score += scored;
  S.killsScore += scored;
  dropShards(S, e);
  touchCombo(S);
}

function collectShard(S, sh) {
  var gained = sh.value * comboMult(S);
  S.score += gained;
  S.shardsScore += gained;
  S.shardChain = (S.shardChain || 0) + 1;
  playSfx('shardPickup', S.shardChain);
  fx('burst', sh.x, sh.y, '#FFD166', 4);
}

// ---- best score (localStorage, guarded for headless runs) ----

function loadBest() {
  try {
    if (typeof localStorage === 'undefined') return { score: 0, wave: 0 };
    var raw = localStorage.getItem(CFG.BEST_KEY);
    if (!raw) return { score: 0, wave: 0 };
    var parsed = JSON.parse(raw);
    return {
      score: parsed.score || 0,
      wave: parsed.wave || 0,
    };
  } catch (e) {
    return { score: 0, wave: 0 };
  }
}

function saveBest(best) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CFG.BEST_KEY, JSON.stringify(best));
  } catch (e) { /* best score is never fatal */ }
}

// Final totals (DESIGN §6/§8): the game-over screen computes its four
// lines from these real run totals — never hard-coded.
function computeGameOver(S, reason) {
  var lifeBonus = CFG.LIFE_BONUS * Math.max(0, S.lives);
  var finalScore = S.score + lifeBonus;
  var newBest = finalScore > S.best.score;
  if (newBest) {
    S.best.score = finalScore;
    S.best.wave = Math.max(S.best.wave, S.wave);
    saveBest(S.best);
  }
  return {
    reason: reason,
    killsScore: S.killsScore,
    shardsScore: S.shardsScore,
    waveBonusTotal: S.waveBonusTotal,
    lifeBonus: lifeBonus,
    finalScore: finalScore,
    bestWave: Math.max(S.best.wave, S.wave),
    bestScore: S.best.score,
    newBest: newBest,
  };
}
