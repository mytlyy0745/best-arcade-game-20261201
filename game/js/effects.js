'use strict';
/* effects.js — particles, floating text, screen shake, nova rings.
   Global FX. Operates on the shared state S:
   S.particles [{x,y,vx,vy,life,maxLife,size,color,kind,r,maxR}]
   S.texts     [{x,y,text,color,life,maxLife}]
   S.shake     {t,mag}  (t = seconds remaining, mag = px, capped at 6)
   All drawing is 2D canvas, palette from DESIGN §10 only. */
(function () {
  var TAU = Math.PI * 2;

  function pushParticle(S, p) {
    if (!S.particles) S.particles = [];
    if (S.particles.length > 400) S.particles.shift();
    S.particles.push(p);
  }

  var FX = {
    /* Kill burst: n amber/coral sparks drifting out, gravity-free, ~0.5 s. */
    burst: function (S, x, y, color, n) {
      n = n || 12;
      for (var i = 0; i < n; i++) {
        var a = Math.random() * TAU;
        var sp = 40 + Math.random() * 140;
        pushParticle(S, {
          kind: 'dot', x: x, y: y,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 0.4 + Math.random() * 0.25, maxLife: 0.65,
          size: 2 + Math.random() * 2, color: color || '#FFB703'
        });
      }
    },

    /* Expanding ring (nova bomb, boss death). Grows to ~200 px over 0.6 s. */
    ring: function (S, x, y, color) {
      pushParticle(S, {
        kind: 'ring', x: x, y: y, vx: 0, vy: 0,
        life: 0.6, maxLife: 0.6, size: 5,
        r: 8, maxR: 200, color: color || '#FFB703'
      });
    },

    /* Floating score popup: rises 30 px over 0.8 s and fades. */
    text: function (S, x, y, str, color) {
      if (!S.texts) S.texts = [];
      if (S.texts.length > 40) S.texts.shift();
      S.texts.push({
        x: x, y: y, text: String(str), color: color || '#FFD166',
        life: 0.8, maxLife: 0.8
      });
    },

    /* Screen shake, capped at 6 px / 0.3 s per DESIGN §10. */
    shake: function (S, mag, dur) {
      if (!S.shake) S.shake = { t: 0, mag: 0 };
      S.shake.mag = Math.min(6, Math.max(S.shake.mag, mag || 4));
      S.shake.t = Math.min(0.3, Math.max(S.shake.t, dur || 0.15));
    },

    update: function (S, dt) {
      var i, p;
      if (S.particles) {
        for (i = S.particles.length - 1; i >= 0; i--) {
          p = S.particles[i];
          p.life -= dt;
          if (p.life <= 0) { S.particles.splice(i, 1); continue; }
          if (p.kind === 'ring') {
            p.r = p.maxR * (1 - p.life / p.maxLife);
          } else {
            p.x += p.vx * dt; p.y += p.vy * dt;
            p.vx *= (1 - 1.6 * dt); p.vy *= (1 - 1.6 * dt);
          }
        }
      }
      if (S.texts) {
        for (i = S.texts.length - 1; i >= 0; i--) {
          p = S.texts[i];
          p.life -= dt;
          p.y -= 38 * dt;
          if (p.life <= 0) S.texts.splice(i, 1);
        }
      }
      if (S.shake && S.shake.t > 0) {
        S.shake.t -= dt;
        if (S.shake.t <= 0) { S.shake.t = 0; S.shake.mag = 0; }
      }
    },

    draw: function (ctx, S) {
      var i, p, a;
      if (S.particles) {
        for (i = 0; i < S.particles.length; i++) {
          p = S.particles[i];
          a = Math.max(0, p.life / p.maxLife);
          if (p.kind === 'ring') {
            ctx.save();
            ctx.globalAlpha = a * 0.9;
            ctx.strokeStyle = p.color;
            ctx.lineWidth = p.size * a + 1;
            ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.stroke();
            ctx.restore();
          } else {
            ctx.save();
            ctx.globalAlpha = a;
            ctx.fillStyle = p.color;
            ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
            ctx.restore();
          }
        }
      }
      if (S.texts) {
        for (i = 0; i < S.texts.length; i++) {
          p = S.texts[i];
          a = Math.max(0, p.life / p.maxLife);
          ctx.save();
          ctx.globalAlpha = a;
          ctx.font = 'bold 16px "Trebuchet MS", "Segoe UI", Verdana, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 3; ctx.strokeStyle = '#0B1D2A';
          ctx.strokeText(p.text, p.x, p.y);
          ctx.fillStyle = p.color;
          ctx.fillText(p.text, p.x, p.y);
          ctx.restore();
        }
      }
    }
  };

  window.FX = FX;
})();
