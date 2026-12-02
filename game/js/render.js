'use strict';
/* render.js — ALL drawing for EMBER TIDE (DESIGN §9, §10, §12).
   Exposes a single global: render(ctx, S).
   Canvas 960x540, id="game". 2D canvas only, no images, no webfonts,
   system stack only. Palette is DESIGN §10 exact hex; warm amber =
   player/light, coral red = enemy/danger, teal = world. No purple. */
(function () {
  var W = 960, H = 540, TAU = Math.PI * 2;
  var FONT = '"Trebuchet MS", "Segoe UI", Verdana, sans-serif';
  var DARK = '#0B1D2A';
  var AMBER = '#FFB703', GOLD = '#FFD166', PARCH = '#FFF3D6';
  var CORAL = '#EF476F', ORANGE = '#FF9F43', TEAL = '#2EC4B6';
  var MIST = '#8FB8C9', WATER = '#062A33', TEALMID = '#0E4A5A';

  function fmt(n) {
    n = Math.round(n || 0);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  /* Text with a 2px dark outline so it reads over any background. */
  function T(ctx, str, x, y, size, color, align, weight) {
    ctx.save();
    ctx.font = (weight || 'bold') + ' ' + size + 'px ' + FONT;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, Math.round(size / 11));
    ctx.strokeStyle = DARK;
    ctx.strokeText(str, x, y);
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
    ctx.restore();
  }
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  /* Deterministic pseudo-random from an integer seed (stable per frame). */
  function rnd(i) {
    var v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  }
  function blob(ctx, x, y, r, wob, t) {
    ctx.beginPath();
    var N = 10;
    for (var i = 0; i <= N; i++) {
      var a = (i / N) * TAU;
      var rr2 = r * (1 + wob * Math.sin(a * 3 + t * 2 + x * 0.01));
      var px = x + Math.cos(a) * rr2, py = y + Math.sin(a) * rr2;
      if (i === 0) ctx.moveTo(px, py); else ctx.quadraticCurveTo(
        x + Math.cos(a - TAU / N / 2) * rr2 * 1.05,
        y + Math.sin(a - TAU / N / 2) * rr2 * 1.05, px, py);
    }
    ctx.closePath();
  }
  function eye(ctx, x, y, r, lookX, lookY) {
    /* Angry eye (p2): a narrowed slit eyeball with a heavy slanted brow
       above it. v1's round googly eyes read cute; the slit + brow reads
       hostile at thumbnail scale. */
    ctx.save();
    ctx.fillStyle = '#FFF3D6';
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.62, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1A0A12';
    ctx.beginPath(); ctx.arc(x + lookX * r * 0.35, y + lookY * r * 0.35, r * 0.42, 0, TAU); ctx.fill();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(x + lookX * r * 0.35, y + lookY * r * 0.35, r * 0.18, 0, TAU); ctx.fill();
    /* brow slash, leaning down toward the nose */
    ctx.strokeStyle = '#0B1D2A'; ctx.lineWidth = r * 0.3; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - r * 0.95, y - r * 0.8);
    ctx.lineTo(x + r * 0.75, y - r * 1.05);
    ctx.stroke();
    ctx.restore();
  }

  /* ---------------- background: sky, skyline, water, lighthouse ------- */
  function drawSkyline(ctx, t) {
    ctx.fillStyle = DARK;
    ctx.fillRect(0, 0, W, 58);
    ctx.fillStyle = '#0A1826';
    var x = 0, i = 0;
    while (x < W) {
      var w = 34 + rnd(i) * 52, h = 14 + rnd(i + 50) * 30;
      ctx.fillRect(x, 58 - h, w, h);
      if (rnd(i + 90) > 0.55) { /* rooftop mast */
        ctx.fillRect(x + w * 0.5 - 1, 58 - h - 12, 2, 12);
      }
      x += w + 4; i++;
    }
    /* church spire */
    ctx.beginPath();
    ctx.moveTo(700, 58); ctx.lineTo(712, 6); ctx.lineTo(724, 58); ctx.closePath();
    ctx.fill();
    /* flickering amber window dots */
    for (var k = 0; k < 8; k++) {
      var wx = 30 + rnd(k + 200) * 900, wy = 14 + rnd(k + 300) * 36;
      if (Math.sin(t * 1.7 + k * 2.3) > -0.2) {
        ctx.fillStyle = AMBER;
        ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 2 + k);
        ctx.fillRect(wx, wy, 2.5, 2.5);
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawWater(ctx, S) {
    var g = ctx.createLinearGradient(0, 50, 0, H);
    g.addColorStop(0, '#0A3542');
    g.addColorStop(0.45, WATER);
    g.addColorStop(1, '#04222B');
    ctx.fillStyle = g;
    ctx.fillRect(0, 50, W, H - 50);
    /* 4 scrolling ripple layers, 1px teal lines — v1's three faint
       layers left the lower half of the frame empty; alphas and
       counts raised, plus a low fourth layer, so open water reads. */
    var layers = [
      { y0: 90, n: 9, sp: 12, a: 0.38 },
      { y0: 200, n: 11, sp: 20, a: 0.5 },
      { y0: 340, n: 10, sp: 30, a: 0.62 },
      { y0: 460, n: 8, sp: 38, a: 0.55 }
    ];
    ctx.strokeStyle = TEALMID;
    ctx.lineWidth = 1;
    for (var L = 0; L < layers.length; L++) {
      var ly = layers[L];
      ctx.globalAlpha = ly.a;
      for (var i = 0; i < ly.n; i++) {
        var y = ly.y0 + i * ((H - ly.y0) / ly.n) + Math.sin(S.time * 0.7 + i) * 4;
        var off = (S.time * ly.sp + i * 173) % W;
        ctx.beginPath();
        for (var x = -40; x <= W + 40; x += 16) {
          var yy = y + Math.sin((x + off) * 0.02 + i) * 2.5;
          if (x === -40) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    /* slow-drifting ambient ember motes over the water — palette
       amber/gold only, deterministic positions from rnd(i) so frozen
       shots are stable; they drift with S.time in live play. */
    for (var m = 0; m < 16; m++) {
      var mx0 = rnd(m + 500) * W, my0 = 80 + rnd(m + 540) * 430;
      var mx = (mx0 + S.time * (6 + rnd(m + 580) * 10)) % W;
      var my = my0 + Math.sin(S.time * 0.5 + m * 1.3) * 6;
      ctx.save();
      ctx.globalAlpha = 0.22 + 0.3 * rnd(m + 620);
      ctx.fillStyle = (m % 3 === 0) ? GOLD : AMBER;
      ctx.shadowColor = AMBER; ctx.shadowBlur = 6;
      ctx.beginPath(); ctx.arc(mx, my, 1.5 + rnd(m + 660) * 1.5, 0, TAU); ctx.fill();
      ctx.restore();
    }
    /* warm light-pools under the lighthouse and the player */
    lightPool(ctx, 480, 300, 150, 0.10);
    if (S.player && (S.phase === 'playing' || S.phase === 'waveclear' || S.phase === 'paused')) {
      lightPool(ctx, S.player.x, S.player.y, 90, 0.08);
    }
  }
  function lightPool(ctx, x, y, r, a) {
    var g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, 'rgba(255,183,3,' + a + ')');
    g.addColorStop(1, 'rgba(255,183,3,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.45, 0, 0, TAU); ctx.fill();
  }

  function drawLighthouse(ctx, S, beamOn) {
    var x = 480, baseY = 300, t = S.time;
    if (beamOn) {
      var ang = (S.lighthouse && S.lighthouse.beamAngle != null)
        ? S.lighthouse.beamAngle : t * 0.5;
      ctx.save();
      ctx.translate(x, 252);
      for (var s = 0; s < 2; s++) {
        ctx.save();
        ctx.rotate(ang + s * Math.PI);
        var g = ctx.createLinearGradient(0, 0, 380, 0);
        g.addColorStop(0, 'rgba(255,209,102,0.30)');
        g.addColorStop(1, 'rgba(255,209,102,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, -7); ctx.lineTo(380, -42); ctx.lineTo(380, 42); ctx.lineTo(0, 7);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
    /* stone tower, 56 px tall */
    ctx.fillStyle = MIST;
    ctx.beginPath();
    ctx.moveTo(x - 17, baseY); ctx.lineTo(x - 11, baseY - 56);
    ctx.lineTo(x + 11, baseY - 56); ctx.lineTo(x + 17, baseY);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(11,29,42,0.35)';
    ctx.fillRect(x - 15, baseY - 18, 30, 3);
    ctx.fillRect(x - 13, baseY - 38, 26, 3);
    /* dark windows */
    ctx.fillStyle = DARK;
    ctx.fillRect(x - 4, baseY - 48, 8, 10);
    ctx.fillRect(x - 4, baseY - 28, 8, 10);
    /* lantern room, glowing amber */
    var glow = beamOn ? 0.85 : 0.25;
    ctx.save();
    ctx.shadowColor = AMBER; ctx.shadowBlur = beamOn ? 26 : 6;
    ctx.fillStyle = beamOn ? GOLD : '#8A7A4A';
    ctx.globalAlpha = glow;
    rr(ctx, x - 13, baseY - 74, 26, 18, 3); ctx.fill();
    ctx.restore();
    ctx.fillStyle = DARK;
    ctx.beginPath();
    ctx.moveTo(x - 15, baseY - 74); ctx.lineTo(x, baseY - 86); ctx.lineTo(x + 15, baseY - 74);
    ctx.closePath(); ctx.fill();
    /* flame pips: small flames beside the lighthouse base */
    var pips = (S.pips == null ? 3 : S.pips);
    for (var i = 0; i < 3; i++) {
      drawFlame(ctx, x - 34 + i * 12, baseY + 8, 5, i < pips);
    }
  }
  function drawFlame(ctx, x, y, s, lit) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.quadraticCurveTo(s * 0.9, -s * 0.2, s * 0.55, s * 0.6);
    ctx.quadraticCurveTo(0, s * 1.05, -s * 0.55, s * 0.6);
    ctx.quadraticCurveTo(-s * 0.9, -s * 0.2, 0, -s);
    ctx.closePath();
    ctx.fillStyle = lit ? ORANGE : 'rgba(143,184,201,0.35)';
    ctx.fill();
    if (lit) {
      ctx.fillStyle = GOLD;
      ctx.beginPath(); ctx.arc(0, s * 0.35, s * 0.32, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function drawVignette(ctx) {
    var g = ctx.createRadialGradient(480, 270, 180, 480, 270, 620);
    g.addColorStop(0, 'rgba(4,18,28,0)');
    g.addColorStop(1, 'rgba(4,18,28,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  /* ---------------- entities ------------------------------------------- */
  function drawPlayer(ctx, S) {
    var p = S.player;
    if (!p) return;
    /* invulnerability blink: 0.12 s visible / 0.12 s hidden */
    if (p.invuln > 0 && Math.floor(S.time / 0.12) % 2 === 1) return;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle || 0);
    /* shield ring */
    if (p.shield) {
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = TEAL; ctx.lineWidth = 3;
      ctx.shadowColor = TEAL; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    /* hull: warm wooden skiff, 34 x 20 */
    ctx.fillStyle = '#7A4A21';
    ctx.beginPath();
    ctx.moveTo(18, 0); ctx.quadraticCurveTo(10, -11, -12, -9);
    ctx.quadraticCurveTo(-18, 0, -12, 9); ctx.quadraticCurveTo(10, 11, 18, 0);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#4A2C12'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = '#B07A3A'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-10, -6); ctx.lineTo(8, -6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-10, 6); ctx.lineTo(8, 6); ctx.stroke();
    /* tiny sail */
    ctx.fillStyle = PARCH;
    ctx.beginPath();
    ctx.moveTo(-4, -2); ctx.lineTo(-4, -16); ctx.lineTo(8, -2); ctx.closePath(); ctx.fill();
    /* cannon barrel toward aim */
    ctx.strokeStyle = '#3A2410'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(22, 0); ctx.stroke();
    ctx.fillStyle = '#3A2410';
    ctx.beginPath(); ctx.arc(6, 0, 5, 0, TAU); ctx.fill();
    /* amber bow lantern */
    ctx.save();
    ctx.shadowColor = AMBER; ctx.shadowBlur = 16;
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(15, 0, 5, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#7A4A21';
    ctx.fillRect(12, -7, 6, 2);
    /* muzzle flash while firing */
    if (S.mouse && S.mouse.down) {
      ctx.save();
      ctx.fillStyle = ORANGE;
      ctx.shadowColor = ORANGE; ctx.shadowBlur = 10;
      ctx.translate(24, 0);
      ctx.beginPath();
      for (var i = 0; i < 8; i++) {
        var a = (i / 8) * TAU, r2 = (i % 2 === 0) ? 7 : 3;
        ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      }
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawEnemy(ctx, S, e) {
    var t = S.time, flash = e.flash > 0;
    var lx = 0, ly = 0;
    if (S.player) {
      var dx = S.player.x - e.x, dy = S.player.y - e.y, d = Math.hypot(dx, dy) || 1;
      lx = dx / d; ly = dy / d;
    }
    ctx.save();
    if (e.type === 'wisp') ctx.globalAlpha = 0.75;
    switch (e.type) {
      case 'drifter': {
        blob(ctx, e.x, e.y, e.r, 0.12, t);
        ctx.fillStyle = '#12232E'; ctx.fill();
        ctx.strokeStyle = CORAL; ctx.lineWidth = 2.5; ctx.stroke();
        eye(ctx, e.x - e.r * 0.35, e.y - e.r * 0.2, e.r * 0.26, lx, ly);
        eye(ctx, e.x + e.r * 0.35, e.y - e.r * 0.25, e.r * 0.22, lx, ly);
        /* jagged maw: three dark teeth, so the drifter reads as a
           hunter, not a googly blob */
        ctx.save();
        ctx.fillStyle = '#3D0A1E';
        ctx.beginPath();
        ctx.moveTo(e.x - e.r * 0.42, e.y + e.r * 0.28);
        ctx.lineTo(e.x - e.r * 0.28, e.y + e.r * 0.52);
        ctx.lineTo(e.x - e.r * 0.14, e.y + e.r * 0.28);
        ctx.lineTo(e.x, e.y + e.r * 0.52);
        ctx.lineTo(e.x + e.r * 0.14, e.y + e.r * 0.28);
        ctx.lineTo(e.x + e.r * 0.28, e.y + e.r * 0.52);
        ctx.lineTo(e.x + e.r * 0.42, e.y + e.r * 0.28);
        ctx.closePath(); ctx.fill();
        ctx.restore();
        break;
      }
      case 'skitter': {
        ctx.strokeStyle = CORAL; ctx.lineWidth = 2;
        for (var i = 0; i < 4; i++) {
          var a = (i / 4) * TAU + t * 6;
          ctx.beginPath();
          ctx.moveTo(e.x + Math.cos(a) * e.r * 0.7, e.y + Math.sin(a) * e.r * 0.7);
          ctx.lineTo(e.x + Math.cos(a) * (e.r + 9), e.y + Math.sin(a) * (e.r + 9));
          ctx.stroke();
        }
        blob(ctx, e.x, e.y, e.r, 0.2, t * 2);
        ctx.fillStyle = '#160F1E'; ctx.fill();
        ctx.strokeStyle = CORAL; ctx.lineWidth = 2; ctx.stroke();
        eye(ctx, e.x, e.y - 2, e.r * 0.3, lx, ly);
        break;
      }
      case 'spitter': {
        blob(ctx, e.x, e.y, e.r, 0.08, t);
        ctx.fillStyle = '#1E1220'; ctx.fill();
        ctx.strokeStyle = CORAL; ctx.lineWidth = 2.5; ctx.stroke();
        /* glowing mouth */
        ctx.save();
        ctx.shadowColor = CORAL; ctx.shadowBlur = 12;
        ctx.fillStyle = CORAL;
        ctx.beginPath(); ctx.arc(e.x + lx * e.r * 0.4, e.y + ly * e.r * 0.4, e.r * 0.34, 0, TAU); ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#1E1220';
        ctx.beginPath(); ctx.arc(e.x + lx * e.r * 0.4, e.y + ly * e.r * 0.4, e.r * 0.18, 0, TAU); ctx.fill();
        eye(ctx, e.x - e.r * 0.4, e.y - e.r * 0.45, e.r * 0.2, lx, ly);
        break;
      }
      case 'bulwark': {
        /* Dark, saturated teal shell (v1's grey #1A2A30 read flat and,
           under the hit-flash wash, like a pale balloon). Three filled
           armour-plate bands in a lighter teal, each edged in mist, so
           the plates read at thumbnail scale. */
        blob(ctx, e.x, e.y, e.r, 0.06, t);
        ctx.fillStyle = '#143C47'; ctx.fill();
        ctx.strokeStyle = CORAL; ctx.lineWidth = 3; ctx.stroke();
        for (var p = -1; p <= 1; p++) {
          var pr = e.r * (0.45 + 0.28 * Math.abs(p));
          var a0 = Math.PI * (0.15 + p * 0.1), a1 = Math.PI * (0.85 - p * 0.1);
          ctx.strokeStyle = '#1E6B7A'; ctx.lineWidth = 9; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.arc(e.x, e.y, pr, a0, a1); ctx.stroke();
          ctx.strokeStyle = MIST; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(e.x, e.y, pr, a0, a1); ctx.stroke();
        }
        /* domed centre plate */
        ctx.fillStyle = '#1E6B7A';
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 0.22, 0, TAU); ctx.fill();
        ctx.strokeStyle = MIST; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 0.22, 0, TAU); ctx.stroke();
        eye(ctx, e.x - e.r * 0.3, e.y - e.r * 0.2, e.r * 0.16, lx, ly);
        eye(ctx, e.x + e.r * 0.3, e.y - e.r * 0.2, e.r * 0.16, lx, ly);
        break;
      }
      case 'wisp': {
        ctx.save();
        ctx.shadowColor = GOLD; ctx.shadowBlur = 14;
        blob(ctx, e.x, e.y, e.r, 0.25, t * 3);
        ctx.fillStyle = 'rgba(255,209,102,0.55)'; ctx.fill();
        ctx.restore();
        ctx.strokeStyle = CORAL; ctx.lineWidth = 1.5; ctx.stroke();
        eye(ctx, e.x, e.y, e.r * 0.3, lx, ly);
        break;
      }
      case 'maw': {
        blob(ctx, e.x, e.y, e.r, 0.1, t);
        ctx.fillStyle = '#140D18'; ctx.fill();
        ctx.strokeStyle = CORAL; ctx.lineWidth = 3; ctx.stroke();
        /* gaping mouth: two rows of teeth */
        var pulse = 1 + 0.12 * Math.sin(t * 4);
        ctx.save();
        ctx.translate(e.x + lx * e.r * 0.25, e.y + ly * e.r * 0.25);
        ctx.rotate(Math.atan2(ly, lx));
        ctx.fillStyle = '#3D0A1E';
        ctx.beginPath(); ctx.ellipse(0, 0, e.r * 0.62 * pulse, e.r * 0.34 * pulse, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = PARCH;
        for (var k = 0; k < 5; k++) {
          var tx = -e.r * 0.45 + k * e.r * 0.22;
          ctx.beginPath();
          ctx.moveTo(tx, -e.r * 0.3 * pulse); ctx.lineTo(tx + 4, -e.r * 0.12 * pulse); ctx.lineTo(tx + 8, -e.r * 0.3 * pulse);
          ctx.closePath(); ctx.fill();
          ctx.beginPath();
          ctx.moveTo(tx, e.r * 0.3 * pulse); ctx.lineTo(tx + 4, e.r * 0.12 * pulse); ctx.lineTo(tx + 8, e.r * 0.3 * pulse);
          ctx.closePath(); ctx.fill();
        }
        ctx.restore();
        eye(ctx, e.x - e.r * 0.4, e.y - e.r * 0.55, e.r * 0.18, lx, ly);
        eye(ctx, e.x + e.r * 0.4, e.y - e.r * 0.55, e.r * 0.18, lx, ly);
        break;
      }
      case 'splitter': {
        blob(ctx, e.x - e.r * 0.45, e.y, e.r * 0.72, 0.14, t);
        ctx.fillStyle = '#14202A'; ctx.fill();
        ctx.strokeStyle = CORAL; ctx.lineWidth = 2; ctx.stroke();
        blob(ctx, e.x + e.r * 0.45, e.y, e.r * 0.72, 0.14, t + 2);
        ctx.fillStyle = '#14202A'; ctx.fill();
        ctx.strokeStyle = CORAL; ctx.lineWidth = 2; ctx.stroke();
        ctx.save();
        ctx.shadowColor = CORAL; ctx.shadowBlur = 8;
        ctx.fillStyle = CORAL;
        ctx.beginPath(); ctx.arc(e.x - e.r * 0.45, e.y, e.r * 0.22, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(e.x + e.r * 0.45, e.y, e.r * 0.22, 0, TAU); ctx.fill();
        ctx.restore();
        eye(ctx, e.x - e.r * 0.45, e.y - e.r * 0.3, e.r * 0.16, lx, ly);
        eye(ctx, e.x + e.r * 0.45, e.y - e.r * 0.3, e.r * 0.16, lx, ly);
        break;
      }
      default: { /* unknown type: generic gloom blob */
        blob(ctx, e.x, e.y, e.r, 0.12, t);
        ctx.fillStyle = '#12232E'; ctx.fill();
        ctx.strokeStyle = CORAL; ctx.lineWidth = 2; ctx.stroke();
        eye(ctx, e.x, e.y, e.r * 0.28, lx, ly);
      }
    }
    /* Hit-flash: a light tint over the normal dark mass, so the enemy
       keeps its shape, rim, plates and eyes while clearly flashing.
       v1's 0.55-alpha full wash turned a flashing Bulwark into a pale
       grey balloon; 0.26 keeps the body dark and the silhouette intact. */
    if (flash) {
      ctx.save();
      ctx.globalAlpha = 0.26;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 0.85, 0, TAU); ctx.fill();
      ctx.restore();
    }
    /* HP pips for tough enemies */
    if (e.maxHp > 2 && e.hp < e.maxHp) {
      var bw = e.r * 1.6;
      ctx.fillStyle = 'rgba(11,29,42,0.8)';
      ctx.fillRect(e.x - bw / 2, e.y - e.r - 10, bw, 4);
      ctx.fillStyle = CORAL;
      ctx.fillRect(e.x - bw / 2, e.y - e.r - 10, bw * (e.hp / e.maxHp), 4);
    }
    ctx.restore();
  }

  function drawBoss(ctx, S, b) {
    var t = S.time;
    var lx = 0, ly = 1;
    if (S.player) {
      var dx = S.player.x - b.x, dy = S.player.y - b.y, d = Math.hypot(dx, dy) || 1;
      lx = dx / d; ly = dy / d;
    }
    ctx.save();
    /* trailing coral tendrils — trail downward, behind the boss, into
       the arena. v1 trailed them upward where the tips crossed the boss
       HP bar and poked into the skyline (D16). */
    ctx.strokeStyle = CORAL; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (var i = 0; i < 6; i++) {
      var a = Math.PI * 0.5 + (i - 2.5) * 0.38;
      var sway = Math.sin(t * 2 + i * 1.7) * 14;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.moveTo(b.x + Math.cos(a) * b.r * 0.7, b.y + Math.sin(a) * b.r * 0.7);
      ctx.quadraticCurveTo(
        b.x + Math.cos(a) * (b.r + 34) + sway, b.y + Math.sin(a) * (b.r + 34),
        b.x + Math.cos(a) * (b.r + 62) + sway * 1.6, b.y + Math.sin(a) * (b.r + 62));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    /* swirling dark mass */
    blob(ctx, b.x, b.y, b.r, 0.16, t * 1.4);
    ctx.fillStyle = '#0E1620'; ctx.fill();
    ctx.strokeStyle = CORAL; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = 'rgba(239,71,111,0.4)'; ctx.lineWidth = 2;
    blob(ctx, b.x, b.y, b.r * 0.72, 0.2, t * 2 + 1);
    ctx.stroke();
    if (b.flash > 0) {
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.9, 0, TAU); ctx.fill();
      ctx.restore();
    }
    /* single large amber eye tracking the player; telegraph flash */
    var telegraph = b.attackT != null && b.attackT < 0.6;
    ctx.save();
    ctx.shadowColor = AMBER; ctx.shadowBlur = telegraph ? 34 : 20;
    ctx.fillStyle = telegraph ? '#FFFFFF' : GOLD;
    ctx.beginPath(); ctx.arc(b.x + lx * 8, b.y + ly * 8, 24, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#1A0A12';
    ctx.beginPath(); ctx.arc(b.x + lx * 18, b.y + ly * 18, 12, 0, TAU); ctx.fill();
    ctx.fillStyle = CORAL;
    ctx.beginPath(); ctx.arc(b.x + lx * 18, b.y + ly * 18, 5, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawShards(ctx, S) {
    for (var i = 0; i < (S.shards || []).length; i++) {
      var s = S.shards[i];
      var pulse = 1 + 0.25 * Math.sin(S.time * 5 + i);
      var a = (s.life != null && s.life < 2) ? Math.max(0.25, s.life / 2) : 1;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(s.x, s.y);
      ctx.rotate(S.time * 0.8 + i);
      ctx.shadowColor = AMBER; ctx.shadowBlur = 10;
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.moveTo(0, -8 * pulse); ctx.lineTo(5 * pulse, 0);
      ctx.lineTo(0, 8 * pulse); ctx.lineTo(-5 * pulse, 0);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  function drawBullets(ctx, S) {
    for (var i = 0; i < (S.bullets || []).length; i++) {
      var b = S.bullets[i];
      var ang = Math.atan2(b.vy, b.vx);
      ctx.save();
      ctx.translate(b.x, b.y); ctx.rotate(ang);
      ctx.shadowColor = AMBER; ctx.shadowBlur = 8;
      ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(4, 0); ctx.stroke();
      ctx.fillStyle = PARCH;
      ctx.beginPath(); ctx.arc(5, 0, 3, 0, TAU); ctx.fill();
      ctx.restore();
    }
    for (var j = 0; j < (S.enemyBullets || []).length; j++) {
      var e = S.enemyBullets[j];
      ctx.save();
      ctx.shadowColor = CORAL; ctx.shadowBlur = 10;
      ctx.fillStyle = '#3D0A1E';
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r || 7, 0, TAU); ctx.fill();
      ctx.strokeStyle = CORAL; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = CORAL;
      ctx.beginPath(); ctx.arc(e.x, e.y, (e.r || 7) * 0.35, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }
  var POWERUP_STYLE = {
    spread: { color: ORANGE, label: 'SPREAD' },
    rapid: { color: GOLD, label: 'RAPID' },
    shield: { color: TEAL, label: 'SHIELD' },
    magnet: { color: CORAL, label: 'MAGNET' }
  };
  function drawPowerupIcon(ctx, x, y, size, type) {
    var st = POWERUP_STYLE[type] || POWERUP_STYLE.spread;
    ctx.save();
    ctx.translate(x, y);
    ctx.shadowColor = st.color; ctx.shadowBlur = 10;
    ctx.fillStyle = st.color;
    var s = size / 2;
    if (type === 'spread') {
      for (var i = -1; i <= 1; i++) {
        ctx.save(); ctx.rotate(i * 0.42);
        ctx.beginPath(); ctx.moveTo(s * 0.7, 0); ctx.lineTo(-s * 0.3, -s * 0.45); ctx.lineTo(-s * 0.3, s * 0.45);
        ctx.closePath(); ctx.fill(); ctx.restore();
      }
    } else if (type === 'rapid') {
      ctx.beginPath();
      ctx.moveTo(s * 0.2, -s); ctx.lineTo(-s * 0.5, s * 0.1); ctx.lineTo(-s * 0.05, s * 0.1);
      ctx.lineTo(-s * 0.2, s); ctx.lineTo(s * 0.5, -s * 0.1); ctx.lineTo(s * 0.05, -s * 0.1);
      ctx.closePath(); ctx.fill();
    } else if (type === 'shield') {
      ctx.strokeStyle = st.color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.75, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, s * 0.35, 0, TAU); ctx.fill();
    } else { /* magnet */
      ctx.strokeStyle = st.color; ctx.lineWidth = 4; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.arc(0, -s * 0.15, s * 0.6, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-s * 0.6, -s * 0.15); ctx.lineTo(-s * 0.6, s * 0.5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * 0.6, -s * 0.15); ctx.lineTo(s * 0.6, s * 0.5); ctx.stroke();
    }
    ctx.restore();
  }
  function drawPowerupDrops(ctx, S) {
    for (var i = 0; i < (S.powerupDrops || []).length; i++) {
      var d = S.powerupDrops[i];
      var st = POWERUP_STYLE[d.type] || POWERUP_STYLE.spread;
      var bob = Math.sin(S.time * 3 + i) * 3;
      var a = (d.life != null && d.life < 2) ? Math.max(0.3, d.life / 2) : 1;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.shadowColor = st.color; ctx.shadowBlur = 14;
      ctx.fillStyle = DARK;
      ctx.beginPath(); ctx.arc(d.x, d.y + bob, 14, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = st.color; ctx.lineWidth = 2; ctx.stroke();
      drawPowerupIcon(ctx, d.x, d.y + bob, 16, d.type);
      ctx.restore();
    }
  }

  /* ---------------- HUD -------------------------------------------------- */
  function drawLantern(ctx, x, y, s, lit) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = lit ? AMBER : 'rgba(143,184,201,0.5)';
    ctx.lineWidth = 2;
    rr(ctx, -s / 2, -s / 2 + 2, s, s * 0.85, 3); ctx.stroke();
    ctx.fillStyle = lit ? 'rgba(255,183,3,0.25)' : 'rgba(11,29,42,0.6)';
    ctx.fill();
    ctx.fillStyle = lit ? AMBER : 'rgba(143,184,201,0.35)';
    ctx.fillRect(-s * 0.28, -s / 2 - 1, s * 0.56, 3);
    if (lit) drawFlame(ctx, 0, s * 0.1, s * 0.26, true);
    ctx.restore();
  }
  function drawBombIcon(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = AMBER;
    ctx.shadowColor = AMBER; ctx.shadowBlur = 8;
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = (i / 8) * TAU, r = (i % 2 === 0) ? s : s * 0.45;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawHUD(ctx, S) {
    /* score, top centre */
    T(ctx, 'S C O R E', 480, 18, 12, GOLD, 'center');
    T(ctx, fmt(S.score), 480, 42, 34, PARCH, 'center');
    /* lives, top-left: lantern icons + flame pips beneath */
    T(ctx, 'LIVES', 16, 14, 10, MIST, 'left');
    var lives = S.lives == null ? 3 : S.lives;
    for (var i = 0; i < 3; i++) drawLantern(ctx, 28 + i * 30, 36, 24, i < lives);
    var pips = (S.pips == null ? 3 : S.pips);
    for (var j = 0; j < 3; j++) drawFlame(ctx, 24 + j * 22, 62, 7, j < pips);
    /* wave, top-right */
    T(ctx, 'WAVE', 944, 14, 10, MIST, 'right');
    T(ctx, 'WAVE ' + (S.wave || 1), 944, 42, 30, PARCH, 'right');
    /* combo meter, left edge */
    var c = S.combo;
    if (c && c.count > 0 && c.mult > 1) {
      var frac = Math.max(0, Math.min(1, c.timer / (c.timerMax || 3)));
      ctx.save();
      ctx.fillStyle = 'rgba(11,29,42,0.85)';
      ctx.fillRect(16, 250, 10, 120);
      ctx.fillStyle = AMBER;
      ctx.fillRect(16, 250 + 120 * (1 - frac), 10, 120 * frac);
      ctx.strokeStyle = MIST; ctx.lineWidth = 1;
      ctx.strokeRect(16, 250, 10, 120);
      ctx.restore();
      T(ctx, '×' + c.mult, 34, 306, 28, GOLD, 'left');
      T(ctx, c.count + ' CHAIN', 34, 336, 14, PARCH, 'left');
    }
    /* active power-up under the combo meter */
    if (S.powerup && S.powerup.type) {
      var st = POWERUP_STYLE[S.powerup.type] || POWERUP_STYLE.spread;
      ctx.save();
      ctx.fillStyle = 'rgba(11,29,42,0.85)';
      ctx.beginPath(); ctx.arc(30, 404, 15, 0, TAU); ctx.fill();
      ctx.strokeStyle = st.color; ctx.lineWidth = 2; ctx.stroke();
      drawPowerupIcon(ctx, 30, 404, 16, S.powerup.type);
      ctx.restore();
      T(ctx, Math.ceil(S.powerup.remaining || 0) + 's', 52, 404, 14, PARCH, 'left');
      T(ctx, st.label, 52, 424, 10, MIST, 'left');
    }
    /* nova bombs, bottom-left */
    var bombs = S.bombs || 0;
    for (var b = 0; b < 3; b++) {
      if (b < bombs) drawBombIcon(ctx, 26 + b * 26, 506, 9);
      else {
        ctx.save();
        ctx.strokeStyle = 'rgba(143,184,201,0.4)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(26 + b * 26, 506, 8, 0, TAU); ctx.stroke();
        ctx.restore();
      }
    }
    T(ctx, 'SPACE — NOVA', 16, 526, 10, MIST, 'left');
    /* boss HP bar — dropped below the score line so the label never
       collides with the 34px score number (DESIGN y=52–64 would overlap) */
    if (S.boss) {
      var fracB = Math.max(0, Math.min(1, S.boss.hp / S.boss.maxHp));
      T(ctx, 'THE GLOOM TIDECALLER', 480, 66, 12, CORAL, 'center');
      ctx.save();
      ctx.fillStyle = '#1B2A3A';
      ctx.fillRect(16, 74, 928, 12);
      var g = ctx.createLinearGradient(16, 0, 944, 0);
      g.addColorStop(0, CORAL); g.addColorStop(1, AMBER);
      ctx.fillStyle = g;
      ctx.fillRect(16, 74, 928 * fracB, 12);
      ctx.strokeStyle = MIST; ctx.lineWidth = 1;
      ctx.strokeRect(16, 74, 928, 12);
      ctx.restore();
    }
    /* crosshair */
    if (S.mouse && (S.phase === 'playing' || S.phase === 'waveclear')) {
      var near = false;
      var all = (S.enemies || []).concat(S.boss ? [S.boss] : []);
      for (var e = 0; e < all.length; e++) {
        if (Math.hypot(all[e].x - S.mouse.x, all[e].y - S.mouse.y) < (all[e].r || 20) + 8) { near = true; break; }
      }
      ctx.save();
      ctx.strokeStyle = near ? CORAL : AMBER;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(S.mouse.x, S.mouse.y, 9, 0, TAU); ctx.stroke();
      ctx.fillStyle = near ? CORAL : AMBER;
      ctx.beginPath(); ctx.arc(S.mouse.x, S.mouse.y, 2, 0, TAU); ctx.fill();
      ctx.restore();
    }
    /* centre banner (wave-clear / boss warning) */
    if (S.banner && S.banner.timer > 0) {
      var bt = S.banner;
      var ba = Math.min(1, bt.timer * 2);
      ctx.save();
      ctx.globalAlpha = ba;
      T(ctx, bt.title, 480, 236, bt.title.length > 30 ? 28 : 40, bt.danger ? CORAL : AMBER, 'center');
      if (bt.sub) T(ctx, bt.sub, 480, 276, 20, GOLD, 'center');
      if (bt.countdown != null) T(ctx, 'Next wave in ' + bt.countdown + '…', 480, 306, 16, MIST, 'center');
      ctx.restore();
    }
  }

  /* ---------------- screens -------------------------------------------- */
  function button(ctx, x, y, w, h, label, size) {
    ctx.save();
    ctx.fillStyle = AMBER;
    ctx.shadowColor = AMBER; ctx.shadowBlur = 18;
    rr(ctx, x, y, w, h, 8); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.font = 'bold ' + size + 'px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = DARK;
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    ctx.restore();
  }
  function drawTitle(ctx, S) {
    ctx.fillStyle = 'rgba(4,18,28,0.45)';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.shadowColor = AMBER; ctx.shadowBlur = 30;
    T(ctx, 'EMBER TIDE', 480, 150, 72, GOLD, 'center');
    ctx.restore();
    T(ctx, 'H A R B O R   D E F E N S E', 480, 200, 20, MIST, 'center');
    T(ctx, 'Hold the light. Burn back the tide.', 480, 238, 16, PARCH, 'center', 'normal');
    T(ctx, 'WASD / ARROWS — Sail    ·    MOUSE — Aim    ·    HOLD CLICK — Fire', 480, 292, 14, PARCH, 'center', 'normal');
    T(ctx, 'SPACE — Nova bomb    ·    P — Pause    ·    M — Mute', 480, 316, 14, PARCH, 'center', 'normal');
    if (S.best && S.best.score > 0) {
      T(ctx, 'BEST SCORE: ' + fmt(S.best.score) + '  ·  BEST WAVE: ' + (S.best.wave || 1), 480, 352, 16, GOLD, 'center');
    } else {
      T(ctx, 'No voyages yet — the harbor awaits.', 480, 352, 16, GOLD, 'center');
    }
    button(ctx, 380, 392, 200, 52, '▶  START', 24);
    T(ctx, 'A tiny light against a dark sea. Keyboard + mouse required.', 480, 478, 13, MIST, 'center', 'normal');
  }
  function drawPause(ctx, S) {
    ctx.fillStyle = 'rgba(4,18,28,0.72)';
    ctx.fillRect(0, 0, W, H);
    T(ctx, 'PAUSED', 480, 200, 48, PARCH, 'center');
    T(ctx, 'SCORE ' + fmt(S.score) + '   ·   WAVE ' + (S.wave || 1) + '   ·   LIVES ' + (S.lives || 0), 480, 258, 18, GOLD, 'center');
    T(ctx, 'P / ESC — Resume   ·   R — Restart   ·   M — Mute', 480, 296, 16, MIST, 'center', 'normal');
  }
  function drawGameOver(ctx, S) {
    var go = S.gameover || {};
    var lighthouseLost = /lighthouse|flame/i.test(go.reason || '');
    ctx.fillStyle = 'rgba(4,18,28,0.70)';
    ctx.fillRect(0, 0, W, H);
    T(ctx, lighthouseLost ? 'THE FLAME IS LOST' : 'THE LIGHT HAS GONE OUT', 480, 92, 40, CORAL, 'center');
    T(ctx, lighthouseLost ? 'The lighthouse flame went out.' : 'Your skiff was lost.', 480, 130, 16, MIST, 'center', 'normal');
    T(ctx, 'F I N A L   S C O R E', 480, 172, 14, GOLD, 'center');
    T(ctx, fmt(go.finalScore || S.score), 480, 212, 56, PARCH, 'center');
    var lines = [
      'Kills  ' + fmt(go.killsScore || 0),
      'Shards  ' + fmt(go.shardsScore || 0),
      'Wave bonuses  ' + fmt(go.waveBonusTotal || 0),
      'Life bonus  +' + fmt(go.lifeBonus || 0)
    ];
    for (var i = 0; i < lines.length; i++) {
      T(ctx, lines[i], 480, 258 + i * 24, 16, PARCH, 'center', 'normal');
    }
    var bestLine = 'BEST WAVE ' + (go.bestWave || S.wave || 1) + '   ·   BEST SCORE ' + fmt(go.bestScore || 0);
    T(ctx, bestLine, 480, 366, 18, GOLD, 'center');
    if (go.newBest) {
      ctx.save();
      ctx.fillStyle = AMBER;
      rr(ctx, 400, 384, 160, 28, 6); ctx.fill();
      ctx.font = 'bold 15px ' + FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = DARK;
      ctx.fillText('★  NEW BEST!  ★', 480, 399);
      ctx.restore();
    }
    button(ctx, 340, 428, 130, 44, 'RETRY', 20);
    button(ctx, 490, 428, 130, 44, 'TITLE', 20);
    T(ctx, 'Press Enter to sail again', 480, 500, 14, MIST, 'center', 'normal');
  }

  /* ---------------- world + frame -------------------------------------- */
  function drawWorld(ctx, S, beamOn) {
    drawSkyline(ctx, S.time);
    drawWater(ctx, S);
    drawLighthouse(ctx, S, beamOn);
    drawShards(ctx, S);
    drawPowerupDrops(ctx, S);
    var i;
    for (i = 0; i < (S.enemies || []).length; i++) drawEnemy(ctx, S, S.enemies[i]);
    if (S.boss) drawBoss(ctx, S, S.boss);
    drawBullets(ctx, S);
    if (S.phase === 'playing' || S.phase === 'waveclear' || S.phase === 'paused') drawPlayer(ctx, S);
    if (window.FX) window.FX.draw(ctx, S);
    drawVignette(ctx);
  }

  function render(ctx, S) {
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = WATER;
    ctx.fillRect(0, 0, W, H);
    /* screen shake applies to the world only — the HUD never shakes */
    var sh = S.shake || { t: 0, mag: 0 };
    if (sh.t > 0 && sh.mag > 0) {
      ctx.translate((Math.random() * 2 - 1) * sh.mag, (Math.random() * 2 - 1) * sh.mag);
    }
    var phase = S.phase || 'title';
    if (phase === 'title') {
      drawWorld(ctx, S, true);
      ctx.restore();
      drawTitle(ctx, S);
      return;
    }
    if (phase === 'gameover') {
      drawWorld(ctx, S, false);
      ctx.restore();
      drawGameOver(ctx, S);
      return;
    }
    drawWorld(ctx, S, true);
    ctx.restore();
    if (phase === 'playing' || phase === 'waveclear' || phase === 'paused') drawHUD(ctx, S);
    if (phase === 'paused') drawPause(ctx, S);
  }

  window.render = render;
})();
