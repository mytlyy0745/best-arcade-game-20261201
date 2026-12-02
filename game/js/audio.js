'use strict';
/**
 * EMBER TIDE — audio.js. WebAudio-only synth: all SFX + generative music.
 * No audio files, no network. One AudioContext, created lazily on first use;
 * every public method is safe before any user gesture and silently no-ops
 * when WebAudio is unavailable. Recipes: DESIGN.md §11. Public API (called
 * by the game logic; do not rename): shoot, enemyHit, enemyDeath,
 * shardPickup(chain), comboUp, playerDamage, novaBomb, powerupPickup,
 * waveHorn(isBoss), waveClear, bossDeath, gameOver, newBest,
 * startMusic(mode), stopMusic, setMuted(muted), toggleMute, isMuted.
 * Mute (M key) sets the master gain to 0 and keeps the context running.
 */

var AudioSys = (function () {
  var MASTER_GAIN = 0.5;
  var PAD_GAIN = 0.08;
  var PLUCK_GAIN = 0.06;
  var CHORD_LEN = 4; // seconds per pad chord (72 BPM feel, one chord / 4 s)

  // Minor-key pad chords: Am-F-C-G. Boss: root drops to E (Em-C-G-D),
  // pluck tempo doubles. Title: pad only, half gain.
  var CHORDS = {
    play: [
      [110.00, 130.81, 164.81], // Am
      [87.31, 110.00, 130.81],  // F
      [130.81, 164.81, 196.00], // C
      [98.00, 123.47, 146.83]   // G
    ],
    boss: [
      [82.41, 98.00, 123.47],   // Em
      [130.81, 164.81, 196.00], // C
      [98.00, 123.47, 146.83],  // G
      [146.83, 185.00, 220.00]  // D
    ]
  };
  // Pentatonic pluck scale: A C D E G (A4..G5).
  var PENTA = [440.00, 523.25, 587.33, 659.25, 783.99];

  var _ctx = null;       // AudioContext (lazy)
  var _master = null;    // master GainNode (0.5, or 0 when muted)
  var _noiseBuf = null;  // shared 1 s white-noise buffer
  var _muted = false;
  var _gestureSeen = false; // set on the first real user gesture
  var _lastShootAt = 0;  // shoot throttle: max 1 per 40 ms

  // Music scheduler state.
  var _music = {
    mode: null,           // 'title' | 'play' | 'boss' | null
    timer: null,          // setInterval id
    chordIdx: 0,
    nextChordAt: 0,
    nextPluckAt: 0,
    pluckIdx: 2,          // random-walk position in PENTA (start on D)
    padNodes: [],         // active pad { oscs, gain } for stopMusic
    padGain: null,        // pad bus GainNode
    pluckGain: null       // pluck bus GainNode
  };
  // A real user gesture is what lets the context run; remember it so later
  // calls can resume a suspended context without spamming resume attempts.
  function noteGesture() {
    _gestureSeen = true;
    if (_ctx && _ctx.state === 'suspended') {
      try {
        var p = _ctx.resume();
        if (p && p.catch) { p.catch(function () { /* gesture was synthetic */ }); }
      } catch (e) { /* not resumable yet */ }
    }
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    var _gestureEvents = ['pointerdown', 'keydown', 'touchstart'];
    for (var _gi = 0; _gi < _gestureEvents.length; _gi++) {
      window.addEventListener(_gestureEvents[_gi], noteGesture, { passive: true });
    }
  }
  // ---- context setup ------------------------------------------------------

  function ensure() {
    if (_ctx) {
      if (_ctx.state === 'suspended' && _gestureSeen) {
        try {
          var p = _ctx.resume();
          if (p && p.catch) { p.catch(function () { /* pre-gesture: stays suspended */ }); }
        } catch (e) { /* resume not allowed yet; sounds queue silently */ }
      }
      return true;
    }
    var AC = (typeof window !== 'undefined') &&
      (window.AudioContext || window.webkitAudioContext);
    if (!AC) { return false; }
    try {
      _ctx = new AC();
      _master = _ctx.createGain();
      _master.gain.value = _muted ? 0 : MASTER_GAIN;
      _master.connect(_ctx.destination);
      // 1 s of white noise, reused by every noise-based sound.
      var len = Math.max(1, Math.floor(_ctx.sampleRate));
      _noiseBuf = _ctx.createBuffer(1, len, _ctx.sampleRate);
      var data = _noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) { data[i] = Math.random() * 2 - 1; }
    } catch (e) {
      _ctx = null; _master = null; _noiseBuf = null;
      return false;
    }
    return true;
  }

  // ---- synth primitives ---------------------------------------------------
  // One oscillator with an exponential pitch glide and a gain envelope
  // (f1 may equal f0 for no glide). delay is in seconds from now.
  function tone(type, f0, f1, dur, gain, delay) {
    var t0 = _ctx.currentTime + (delay || 0);
    var osc = _ctx.createOscillator();
    var g = _ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, f0), t0);
    if (f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain), t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(_master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  // Filtered noise burst. filterType: 'bandpass' | 'lowpass' | 'highpass'.
  function noise(dur, gain, filterType, freq, q, delay) {
    var t0 = _ctx.currentTime + (delay || 0);
    var src = _ctx.createBufferSource();
    src.buffer = _noiseBuf;
    src.loop = true;
    var flt = _ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.value = freq;
    flt.Q.value = q || 1;
    var g = _ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain), t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(_master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  // Wrap a public method: lazy context, never throws, no-ops without audio.
  // Return value passes through. Before any gesture the context is suspended
  // and nothing can be heard, so ordinary sounds are skipped; allowSuspended
  // calls (music setup) still run, sounding once the first gesture resumes us.
  function safe(fn, allowSuspended) {
    return function () {
      try {
        if (!ensure()) { return undefined; }
        if (!allowSuspended && !_gestureSeen && _ctx.state === 'suspended') {
          return undefined;
        }
        return fn.apply(null, arguments);
      } catch (e) { /* audio must never break the game */ return undefined; }
    };
  }

  // ---- music ---------------------------------------------------------------
  function playPadChord(freqs, padGainNode) {
    var t0 = _ctx.currentTime;
    var g = _ctx.createGain();
    var flt = _ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(1, t0 + 0.9);            // slow swell
    g.gain.setValueAtTime(1, t0 + CHORD_LEN - 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + CHORD_LEN + 0.4);
    g.connect(flt);
    flt.connect(padGainNode);
    var oscs = [];
    for (var i = 0; i < freqs.length; i++) {
      for (var d = -1; d <= 1; d += 2) { // two detuned triangle oscillators
        var osc = _ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freqs[i];
        osc.detune.value = d * 5;
        osc.connect(g);
        osc.start(t0);
        osc.stop(t0 + CHORD_LEN + 0.5);
        oscs.push(osc);
      }
    }
    _music.padNodes.push({ oscs: oscs, gain: g });
  }

  function playPluck(freq) {
    var t0 = _ctx.currentTime;
    var osc = _ctx.createOscillator();
    var g = _ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(1, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
    osc.connect(g);
    g.connect(_music.pluckGain);
    osc.start(t0);
    osc.stop(t0 + 0.5);
  }

  // 100 ms lookahead scheduler: pad chord every 4 s, pluck every 0.5-1 s
  // (boss: 0.25-0.5 s), 30% silence per pluck slot. Random walk on the
  // pentatonic scale, bouncing at the edges.
  function musicTick() {
    if (!_ctx || !_music.mode) { return; }
    var now = _ctx.currentTime;
    var isBoss = _music.mode === 'boss';
    var isTitle = _music.mode === 'title';
    if (now >= _music.nextChordAt) {
      var chords = isBoss ? CHORDS.boss : CHORDS.play;
      playPadChord(chords[_music.chordIdx % chords.length], _music.padGain);
      _music.chordIdx++;
      _music.nextChordAt = now + CHORD_LEN;
    }
    if (!isTitle && now >= _music.nextPluckAt) {
      if (Math.random() >= 0.30) {
        _music.pluckIdx += Math.floor(Math.random() * 3) - 1;
        if (_music.pluckIdx < 0) { _music.pluckIdx = 1; }
        if (_music.pluckIdx > PENTA.length - 1) { _music.pluckIdx = PENTA.length - 2; }
        playPluck(PENTA[_music.pluckIdx]);
      }
      var slot = isBoss ? 0.25 + Math.random() * 0.25 : 0.5 + Math.random() * 0.5;
      _music.nextPluckAt = now + slot;
    }
  }

  function stopMusicInternal() {
    if (_music.timer !== null) {
      clearInterval(_music.timer);
      _music.timer = null;
    }
    for (var i = 0; i < _music.padNodes.length; i++) {
      try {
        var n = _music.padNodes[i];
        n.gain.gain.cancelScheduledValues(_ctx ? _ctx.currentTime : 0);
        for (var j = 0; j < n.oscs.length; j++) { try { n.oscs[j].stop(); } catch (e) {} }
        try { n.gain.disconnect(); } catch (e) {}
      } catch (e) { /* already stopped */ }
    }
    _music.padNodes = [];
    if (_music.padGain) { try { _music.padGain.disconnect(); } catch (e) {} _music.padGain = null; }
    if (_music.pluckGain) { try { _music.pluckGain.disconnect(); } catch (e) {} _music.pluckGain = null; }
    _music.mode = null;
  }

  // ---- public API ----------------------------------------------------------
  return {
    // Every bolt fired. Throttled: max 1 per 40 ms.
    shoot: safe(function () {
      var now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      if (now - _lastShootAt < 40) { return; }
      _lastShootAt = now;
      tone('square', 880, 440, 0.06, 0.12);
    }),
    // Bullet connects.
    enemyHit: safe(function () {
      noise(0.05, 0.10, 'bandpass', 2000, 1.2);
    }),
    // Any kill.
    enemyDeath: safe(function () {
      tone('triangle', 320, 90, 0.18, 0.18);
      noise(0.05, 0.08, 'highpass', 3000, 1);
    }),

    // Shard collected. chain = shards collected within the same second,
    // 0-based; pitch rises +40 Hz per step, max +400 Hz.
    shardPickup: safe(function (chain) {
      var c = Math.max(0, Math.min(10, (chain | 0)));
      tone('sine', 1320 + 40 * c, 1320 + 40 * c, 0.07, 0.10);
    }),
    // Multiplier increases.
    comboUp: safe(function () {
      tone('sine', 660, 660, 0.06, 0.14);
      tone('sine', 990, 990, 0.06, 0.14, 0.06);
    }),
    // Player hit.
    playerDamage: safe(function () {
      tone('sawtooth', 140, 60, 0.3, 0.30);
      noise(0.2, 0.20, 'lowpass', 300, 1);
    }),
    // Space pressed: deep boom + filtered noise swell.
    novaBomb: safe(function () {
      tone('sine', 90, 30, 0.6, 0.4);
      noise(0.5, 0.25, 'lowpass', 500, 0.8);
    }),
    // Power-up collected: rising major arpeggio C-E-G.
    powerupPickup: safe(function () {
      var notes = [523.25, 659.25, 783.99];
      for (var i = 0; i < notes.length; i++) {
        tone('sine', notes[i], notes[i], 0.09, 0.18, i * 0.08);
      }
    }),

    // Wave starts (and boss warning). Boss: same + a low 55 Hz drone.
    waveHorn: safe(function (isBoss) {
      var t0 = _ctx.currentTime;
      for (var d = -1; d <= 1; d += 2) {
        var osc = _ctx.createOscillator();
        var g = _ctx.createGain();
        var flt = _ctx.createBiquadFilter();
        osc.type = 'sawtooth';
        osc.frequency.value = 220;
        osc.detune.value = d * 7;
        flt.type = 'lowpass';
        flt.frequency.value = 800;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.20, t0 + 0.15);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
        osc.connect(flt);
        flt.connect(g);
        g.connect(_master);
        osc.start(t0);
        osc.stop(t0 + 0.55);
      }
      if (isBoss) {
        tone('sine', 55, 55, 0.5, 0.15);
      }
    }),
    // Wave cleared: bright 4-note jingle C-E-G-C.
    waveClear: safe(function () {
      var notes = [523.25, 659.25, 783.99, 1046.50];
      for (var i = 0; i < notes.length; i++) {
        tone('sine', notes[i], notes[i], 0.13, 0.20, i * 0.12);
      }
    }),
    // Boss killed: big descending chord + boom (nova bomb, longer, 1.0 s).
    bossDeath: safe(function () {
      tone('sine', 90, 28, 1.0, 0.35);
      noise(1.0, 0.30, 'lowpass', 400, 0.8);
      var chord = [220.00, 174.61, 146.83, 110.00]; // A-F-D-A descending
      for (var i = 0; i < chord.length; i++) {
        tone('triangle', chord[i], chord[i] * 0.94, 0.5, 0.12, i * 0.12);
      }
    }),
    // Game over: slow descending minor phrase A-F-E, 1.2 s total.
    gameOver: safe(function () {
      var notes = [220.00, 174.61, 164.81]; // A3 F3 E3
      for (var i = 0; i < notes.length; i++) {
        tone('sine', notes[i], notes[i], 0.4, 0.22, i * 0.4);
      }
    }),
    // New best score: short fanfare C-E-G-C, 0.6 s.
    newBest: safe(function () {
      var notes = [523.25, 659.25, 783.99, 1046.50];
      for (var i = 0; i < notes.length; i++) {
        tone('sine', notes[i], notes[i], 0.15, 0.20, i * 0.15);
      }
    }),

    // Generative music loop. mode: 'title' | 'play' | 'boss'.
    startMusic: safe(function (mode) {
      var m = (mode === 'title' || mode === 'boss') ? mode : 'play';
      stopMusicInternal();
      _music.mode = m;
      _music.chordIdx = 0;
      _music.pluckIdx = 2;
      _music.nextChordAt = _ctx.currentTime;
      _music.nextPluckAt = _ctx.currentTime + 0.3;
      _music.padGain = _ctx.createGain();
      _music.padGain.gain.value = (m === 'title') ? PAD_GAIN * 0.5 : PAD_GAIN;
      _music.padGain.connect(_master);
      _music.pluckGain = _ctx.createGain();
      _music.pluckGain.gain.value = PLUCK_GAIN;
      _music.pluckGain.connect(_master);
      musicTick();
      _music.timer = setInterval(function () {
        try { musicTick(); } catch (e) { /* never break the game */ }
      }, 100);
    }, true),

    // Stopping music must not force-create a context that was never started.
    stopMusic: function () {
      try { if (_ctx) { stopMusicInternal(); } } catch (e) { /* never throw */ }
    },
    // M toggles gain to 0; context keeps running. Mute is just a flag until
    // a context exists, so these never force-create one.
    setMuted: function (muted) {
      try {
        _muted = !!muted;
        if (_master) { _master.gain.value = _muted ? 0 : MASTER_GAIN; }
      } catch (e) { /* never throw */ }
    },
    toggleMute: function () {
      try {
        _muted = !_muted;
        if (_master) { _master.gain.value = _muted ? 0 : MASTER_GAIN; }
      } catch (e) { /* never throw */ }
      return _muted;
    },
    isMuted: function () { return _muted; }
  };
})();
