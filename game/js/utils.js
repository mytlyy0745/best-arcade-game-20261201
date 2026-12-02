// utils.js — seeded RNG, small math helpers, number formatting.
// Every random choice in the game goes through rnd() so ?shot= mode can
// pin the seed to 1337 and reproduce a scene exactly.

var TAU = Math.PI * 2;

var _rngState = 1337;

function setSeed(s) {
  _rngState = (s >>> 0) || 1;
}

function rnd() {
  // mulberry32 — tiny, deterministic, good enough for spawn jitter.
  _rngState = (_rngState + 0x6D2B79F5) >>> 0;
  var t = _rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function rand(a, b) {
  return a + rnd() * (b - a);
}

function randInt(a, b) {
  return Math.floor(rand(a, b + 1));
}

function pick(arr) {
  return arr[Math.floor(rnd() * arr.length)];
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function dist(ax, ay, bx, by) {
  var dx = bx - ax;
  var dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

function angleTo(ax, ay, bx, by) {
  return Math.atan2(by - ay, bx - ax);
}

function fmtNum(n) {
  // Thousands separators: 12450 -> "12,450".
  var s = String(Math.floor(n));
  var out = '';
  while (s.length > 3) {
    out = ',' + s.slice(-3) + out;
    s = s.slice(0, -3);
  }
  return s + out;
}

function round10(n) {
  return Math.round(n / 10) * 10;
}

// Guarded side-effect helpers: the game must keep working when the art
// agent's effects.js or the audio agent's audio.js has not landed yet.
function playSfx(name, arg) {
  try {
    var A = null;
    if (typeof window !== 'undefined' && window.AudioSys) A = window.AudioSys;
    else if (typeof globalThis !== 'undefined' && globalThis.AudioSys) A = globalThis.AudioSys;
    if (A && typeof A[name] === 'function') A[name](arg);
  } catch (e) { /* audio is never fatal */ }
}

function fx(name) {
  try {
    var F = (typeof globalThis !== 'undefined') ? globalThis.FX : null;
    if (F && typeof F[name] === 'function') {
      var args = Array.prototype.slice.call(arguments, 1);
      F[name].apply(F, [S].concat(args));
    }
  } catch (e) { /* effects are never fatal */ }
}
