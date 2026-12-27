// Canvas renderer for Manjha: dusk sky, rooftops, the guide string and your kite.

import { guideHeight } from './breath.js';

const TAU = Math.PI * 2;

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.pxPerSec = 90;
    this.kiteXFrac = 0.34;
    this.kiteY = null;
    this.trail = [];
    this.sparks = [];
    this.bursts = [];
    this.lanterns = [];
    this.nextLanternT = 0;
    this.farKites = [];
    this.rivals = [];
    this.rain = [];
    this.storm = 0; // 0 calm .. 1 full storm, eased
    this.lost = null; // your kite drifting away after a lost pech
    this.reducedMotion = false;
    this.highContrast = false;
    const rnd = mulberry32(7);
    this.stars = Array.from({ length: 90 }, () => ({ x: rnd(), y: rnd() * 0.55, r: rnd() * 1.4 + 0.3, tw: rnd() * TAU }));
    this.roofs = [0, 1, 2].map((layer) => this.makeRoofs(mulberry32(11 + layer), layer));
    for (let i = 0; i < 5; i++) {
      this.farKites.push({ x: rnd(), y: 0.15 + rnd() * 0.3, hue: [12, 45, 330, 190, 95][i], s: 0.4 + rnd() * 0.4, ph: rnd() * TAU });
    }
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  makeRoofs(rnd, layer) {
    const blocks = [];
    let x = 0;
    while (x < 1.2) {
      const w = 0.03 + rnd() * 0.07;
      const h = (0.08 + rnd() * 0.12) * (1 + layer * 0.35);
      blocks.push({ x, w, h, tank: rnd() < 0.3, dome: rnd() < 0.08 && layer === 0, win: rnd() });
      x += w + rnd() * 0.01;
    }
    return blocks;
  }

  resize() {
    const native = window.devicePixelRatio || 1;
    const dpr = this.renderScale < 1 ? Math.min(native, 1.5) * this.renderScale : native;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = w;
    this.h = h;
  }

  // Height (0..1) to screen y inside the flying band.
  yFor(v) {
    const top = this.h * 0.12;
    const bottom = this.h * 0.68;
    return bottom - v * (bottom - top);
  }

  /**
   * Draw one frame.
   * @param {object} s  { t: game seconds, lagSec, lift (0..1|null), closeness, playing, rhythm }
   */
  draw(s, dt) {
    const { ctx, w, h } = this;
    if (this.snap && (this.snap.t+=dt)>1.3) this.snap=null;
    const kiteX = w * this.kiteXFrac;
    this.drawSky(s.t);
    this.storm += ((s.arousal || 0) - this.storm) * Math.min(1, dt * 1.5);
    this.drawStorm(s.t, dt);
    this.drawFarKites(s.t, dt);

    // Guide string: time maps to x, with the kite at (t - lag) and the "now" bead lag seconds ahead.
    const tAtKite = s.t - s.lagSec;
    const xForT = (tau) => kiteX + (tau - tAtKite) * this.pxPerSec;
    ctx.save();
    ctx.lineCap = 'round';
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    const gA = this.highContrast ? 1 : 0.85;
    grad.addColorStop(0, 'rgba(255,214,140,0.05)');
    grad.addColorStop(this.kiteXFrac, `rgba(255,214,140,${gA})`);
    grad.addColorStop(1, `rgba(255,214,140,${this.highContrast ? 0.7 : 0.25})`);
    ctx.strokeStyle = grad;
    ctx.lineWidth = this.highContrast ? 5 : 3;
    ctx.setLineDash([2, 9]);
    ctx.beginPath();
    for (let x = 0; x <= w; x += 6) {
      const tau = tAtKite + (x - kiteX) / this.pxPerSec;
      const y = this.yFor(guideHeight(tau, s.rhythm));
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Lanterns sit on the guide; fly through them to collect.
    if (s.playing) this.updateLanterns(s, xForT, kiteX, dt);
    for (const l of this.lanterns) this.drawLantern(xForT(l.t), this.yFor(guideHeight(l.t, s.rhythm)), l);

    // The "now" bead: where your breath is right now.
    const nowX = xForT(s.t);
    const nowY = this.yFor(guideHeight(s.t, s.rhythm));
    ctx.save();
    ctx.shadowColor = 'rgba(255,230,170,0.9)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffe6aa';
    ctx.beginPath();
    ctx.arc(nowX, nowY, 6 + 2 * Math.sin(s.t * 3), 0, TAU);
    ctx.fill();
    ctx.restore();

    this.drawRoofs(s.t);
    if (s.playing) this.drawRivals(s, dt);

    // Kite follows your chest movement; a racing pulse brings gusts.
    const targetY = s.lift === null ? this.yFor(0.45 + 0.04 * Math.sin(s.t * 1.3)) : this.yFor(s.lift);
    this.kiteY = this.kiteY === null ? targetY : this.kiteY + (targetY - this.kiteY) * Math.min(1, dt * 8);
    const gust = this.reducedMotion ? 0 : this.storm * (Math.sin(s.t * 7.3) * 14 + Math.sin(s.t * 3.1) * 10);
    const sway = Math.sin(s.t * 1.7) * 6 + gust * 0.6;
    this.trail.push({ x: kiteX, y: this.kiteY });
    if (this.trail.length > 40) this.trail.shift();
    if (this.lost) {
      this.drawLostKite(dt);
    } else {
      this.drawString(kiteX + sway, this.kiteY + gust, s.strength);
      this.drawKite(kiteX + sway, this.kiteY + gust, s.t, s.closeness, s.lift === null);
    }
    if (!this.reducedMotion && s.playing && s.closeness > 0.99 && Math.random() < 0.5) {
      this.sparks.push({ x: kiteX + sway, y: this.kiteY + 30, vx: -60 - Math.random() * 60, vy: 20 + Math.random() * 40, life: 1 });
    }
    this.drawSparks(dt);
    this.drawBursts(dt);
  }

  drawSky(t) {
    const { ctx, w, h } = this;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1b1033');
    g.addColorStop(0.45, '#4a1f5c');
    g.addColorStop(0.75, '#c4513f');
    g.addColorStop(1, '#f3a24a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (const s of this.stars) {
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(t * 1.5 + s.tw);
      ctx.fillStyle = '#fff4e0';
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Setting sun behind the city.
    const sun = ctx.createRadialGradient(w * 0.78, h * 0.78, 10, w * 0.78, h * 0.78, h * 0.45);
    sun.addColorStop(0, 'rgba(255,220,140,0.9)');
    sun.addColorStop(0.25, 'rgba(255,170,90,0.35)');
    sun.addColorStop(1, 'rgba(255,140,80,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
  }

  drawFarKites(t) {
    const { ctx, w, h } = this;
    for (const k of this.farKites) {
      const x = ((k.x + t * 0.004 * k.s) % 1.1) * w;
      const y = (k.y + 0.015 * Math.sin(t * 0.8 + k.ph)) * h;
      const s = 10 * k.s;
      ctx.fillStyle = `hsla(${k.hue},70%,60%,0.45)`;
      ctx.beginPath();
      ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.8, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s * 0.8, y);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawRoofs(t) {
    const { ctx, w, h } = this;
    const colors = ['#2a1238', '#1e0c2a', '#12061b'];
    this.roofs.forEach((blocks, layer) => {
      const speed = [6, 12, 22][layer];
      const off = (t * speed) % (w * 1.2);
      ctx.fillStyle = colors[layer];
      for (const b of blocks) {
        for (const shift of [0, w * 1.2]) {
          const x = b.x * w - off + shift;
          if (x > w || x + b.w * w < 0) continue;
          const bh = b.h * h;
          const y = h - bh;
          ctx.fillRect(x, y, b.w * w, bh);
          if (b.tank) ctx.fillRect(x + b.w * w * 0.2, y - 10, b.w * w * 0.25, 10);
          if (b.dome) { ctx.beginPath(); ctx.arc(x + b.w * w / 2, y, b.w * w * 0.3, Math.PI, 0); ctx.fill(); }
          if (layer === 2 && b.win > 0.4) {
            ctx.fillStyle = 'rgba(255,190,90,0.55)';
            ctx.fillRect(x + b.w * w * 0.3, y + bh * 0.3, 5, 7);
            ctx.fillStyle = colors[layer];
          }
        }
      }
    });
  }

  drawString(x, y, strength = 0) {
    const { ctx, w, h } = this;
    ctx.save();
    // Manjha: pale cotton when weak, glowing gold when your heart and breath are in sync.
    const st = Math.max(0, Math.min(1, strength || 0));
    ctx.strokeStyle = `rgba(${255},${Math.round(240 - 50 * st)},${Math.round(220 - 170 * st)},${0.55 + 0.45 * st})`;
    ctx.lineWidth = 1.2 + 2.4 * st;
    if (st > 0.6) { ctx.shadowColor = 'rgba(255,200,80,0.9)'; ctx.shadowBlur = 12 * st; }
    ctx.beginPath();
    ctx.moveTo(x, y + 26);
    const cx = x - w * 0.05, cy = (y + h) / 2 + 40, ex = w * 0.08;
    ctx.quadraticCurveTo(cx, cy, ex, h);
    ctx.stroke();
    ctx.restore();
    // Where a rival's string hooks onto yours during a pech.
    const k = 0.28, a = (1 - k) * (1 - k), b = 2 * (1 - k) * k, c2 = k * k;
    this.lock = { x: a * x + b * cx + c2 * ex, y: a * (y + 26) + b * cy + c2 * h };
  }

  drawKite(x, y, t, c, idle) {
    const { ctx } = this;
    const s = 34;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(t * 2.1) * 0.08);
    ctx.shadowColor = c > 0.99 ? 'rgba(255,220,120,0.95)' : 'rgba(0,0,0,0.3)';
    ctx.shadowBlur = c > 0.99 ? 28 : 8;
    // Body in two colours, like a classic paper patang.
    ctx.fillStyle = '#ff5a5f';
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.85, 0); ctx.lineTo(0, s); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(-s * 0.85, 0); ctx.lineTo(0, s); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#2b7a78';
    ctx.beginPath(); ctx.arc(0, 0, s * 0.22, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(60,30,20,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(0, s); ctx.moveTo(-s * 0.85, 0);
    ctx.quadraticCurveTo(0, -s * 0.35, s * 0.85, 0); ctx.stroke();
    // Tail.
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath(); ctx.moveTo(0, s); ctx.lineTo(-8, s + 16); ctx.lineTo(8, s + 16); ctx.closePath(); ctx.fill();
    ctx.restore();
    if (idle) {
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('waiting for your breath…', x, y - s - 14);
    }
  }

  updateLanterns(s, xForT, kiteX, dt) {
    if (s.t + 6 > this.nextLanternT) {
      this.nextLanternT = Math.max(this.nextLanternT, s.t) + 2.5;
      this.lanterns.push({ t: this.nextLanternT + 6, got: false, missed: false, glow: 0 });
    }
    for (const l of this.lanterns) {
      const x = xForT(l.t);
      if (!l.got && !l.missed && Math.abs(x - kiteX) < 18) {
        const ly = this.yFor(guideHeight(l.t, s.rhythm));
        if (Math.abs(ly - this.kiteY) < 46) {
          l.got = true;
          this.onLantern && this.onLantern();
          this.burst(kiteX, ly, '#ffd27a', 18);
        } else {
          l.missed = true;
        }
      }
      if (l.got) l.glow = Math.min(1, l.glow + dt * 3);
    }
    this.lanterns = this.lanterns.filter((l) => xForT(l.t) > -40);
  }

  drawLantern(x, y, l) {
    if (l.got && l.glow >= 1) return;
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = l.got ? 1 - l.glow : l.missed ? 0.3 : 1;
    ctx.shadowColor = 'rgba(255,190,80,0.9)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.ellipse(x, y, 8, 11, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#7a2e1d';
    ctx.fillRect(x - 5, y - 13, 10, 3);
    ctx.restore();
  }

  burst(x, y, color, n = 30, label = null) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const v = 60 + Math.random() * 160;
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color });
    }
    if (label) this.bursts.push({ x, y: y - 50, text: label, life: 1.6 });
  }

  drawSparks(dt) {
    const { ctx } = this;
    for (const p of this.sparks) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 40 * dt; p.life -= dt * 1.2;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color || '#ffe0a0';
      ctx.fillRect(p.x, p.y, 2.5, 2.5);
    }
    ctx.globalAlpha = 1;
    this.sparks = this.sparks.filter((p) => p.life > 0);
  }

  drawBursts(dt) {
    const { ctx } = this;
    for (const b of this.bursts) {
      b.life -= dt;
      b.y -= dt * 20;
      ctx.globalAlpha = Math.max(0, Math.min(1, b.life));
      ctx.fillStyle = '#fff3d6';
      ctx.font = '800 34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.text, b.x, b.y);
    }
    ctx.globalAlpha = 1;
    this.bursts = this.bursts.filter((b) => b.life > 0);
  }

  drawStorm(t, dt) {
    const { ctx, w, h } = this;
    const k = Math.min(1, this.storm);
    if (k < 0.03) { this.rain = []; return; }
    // Clouds roll in and the dusk turns grey as your pulse climbs.
    ctx.fillStyle = `rgba(20,16,32,${0.45 * k})`;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = `rgba(70,64,90,${0.6 * k})`;
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 0.21 + t * 0.01 * (i % 2 ? 1 : 1.6)) % 1.3) * w - w * 0.1;
      const cy = h * (0.08 + (i % 3) * 0.07);
      ctx.beginPath();
      ctx.ellipse(cx, cy, w * 0.12, h * 0.05, 0, 0, TAU);
      ctx.ellipse(cx + w * 0.06, cy - h * 0.02, w * 0.08, h * 0.045, 0, 0, TAU);
      ctx.fill();
    }
    if (this.reducedMotion) return;
    const want = Math.floor(160 * k);
    while (this.rain.length < want) this.rain.push({ x: Math.random() * w, y: Math.random() * h, v: 500 + Math.random() * 300 });
    this.rain.length = Math.min(this.rain.length, want);
    ctx.strokeStyle = 'rgba(190,200,230,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const r of this.rain) {
      r.y += r.v * dt; r.x -= r.v * dt * 0.25;
      if (r.y > h) { r.y = -10; r.x = Math.random() * w * 1.2; }
      ctx.moveTo(r.x, r.y); ctx.lineTo(r.x + 4, r.y - 14);
    }
    ctx.stroke();
  }

  /** Rival kites drift in from the right; their strings run down to the far rooftops. */
  drawRivals(s, dt) {
    const { ctx, w, h } = this;
    const lock = this.lock;
    for (const r of this.rivals) {
      if (r.state !== 'pech' && !r.approach) r.x -= (this.pxPerSec * 0.55) * dt;
      let y = r.state === 'cut' ? (r.cutY ?? this.yFor(r.yv)) + r.fall : this.yFor(r.yv + 0.05 * Math.sin(s.t * 1.1 + r.ph));
      if (r.state === 'pech' && lock) {
        // The rival dives in and its string saws against yours.
        r.px = r.px === undefined ? r.x : r.px;
        r.py = r.py === undefined ? y : r.py;
        const tx = lock.x + 150, ty = lock.y - 120 + (this.reducedMotion ? 0 : r.dive * h*.14);
        r.px += (tx - r.px) * Math.min(1, dt * 3);
        r.py += (ty - r.py) * Math.min(1, dt * 3);
        r.x = r.px; y = r.py + (this.reducedMotion ? 0 : Math.sin(s.t * 14) * 3);
      } else if (r.py !== undefined && r.state !== 'cut') {
        r.py = undefined; r.px = undefined;
      }
      if (r.state === 'cut') r.fall += dt * 160;
      else r.cutY = y;
      r.y = y;
      ctx.save();
      if (r.state === 'pech' && lock) {
        ctx.strokeStyle = `hsla(${r.hue},70%,75%,0.9)`;
        ctx.lineWidth = 1 + r.strength * 2;
        ctx.beginPath();
        ctx.moveTo(r.x, y + 20);
        ctx.lineTo(lock.x, lock.y);
        ctx.quadraticCurveTo(lock.x + w * 0.2, (lock.y + h) / 2, Math.min(w, lock.x + w * 0.45), h);
        ctx.stroke();
        // Sparks where the two strings rub.
        for (let i = 0; !this.reducedMotion && i < 4; i++) {
          const a = Math.random() * TAU, d = 4 + Math.random() * 14;
          ctx.fillStyle = Math.random() < 0.5 ? '#fff4c2' : '#ffb347';
          ctx.fillRect(lock.x + Math.cos(a) * d, lock.y + Math.sin(a) * d, 2, 2);
        }
      } else if (r.state !== 'cut') {
        ctx.strokeStyle = `hsla(${r.hue},60%,75%,0.55)`;
        ctx.lineWidth = 1 + r.strength * 2;
        ctx.beginPath();
        ctx.moveTo(r.x, y + 20);
        ctx.quadraticCurveTo(r.x + w * 0.05, (y + h) / 2 + 30, Math.min(w, r.x + w * 0.35), h);
        ctx.stroke();
      }
      ctx.translate(r.x, y);
      ctx.rotate(r.state === 'cut' ? r.fall * 0.03 : Math.sin(s.t * 2 + r.ph) * 0.1);
      ctx.globalAlpha = r.state === 'cut' ? Math.max(0, 1 - r.fall / 300) : 1;
      const k = 24;
      ctx.fillStyle = `hsl(${r.hue},65%,55%)`;
      ctx.beginPath(); ctx.moveTo(0, -k); ctx.lineTo(k * 0.85, 0); ctx.lineTo(0, k); ctx.lineTo(-k * 0.85, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.moveTo(0, -k); ctx.lineTo(0, k); ctx.stroke();
      ctx.restore();
      if (r.state === 'flying' || r.state === 'pech') {
        // Rival's string strength as a small meter.
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(r.x - 20, y - 40, 40, 5);
        ctx.fillStyle = `hsl(${r.hue},70%,65%)`;
        ctx.fillRect(r.x - 20, y - 40, 40 * r.strength, 5);
      }
    }
    this.rivals = this.rivals.filter((r) => r.x > -80 && (r.state !== 'cut' || r.fall < 400));
  }

  loseKite(x, y) {
    this.lost = { x, y, vx: 120, vy: -40, rot: 0, t: 0 };
  }

  drawLostKite(dt) {
    const L = this.lost;
    L.t += dt; L.x += L.vx * dt; L.y += L.vy * dt; L.vy += 30 * dt; L.rot += dt * 2;
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - L.t / 2.5);
    ctx.translate(L.x, L.y); ctx.rotate(L.rot);
    ctx.fillStyle = '#ff5a5f';
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(26, 0); ctx.lineTo(0, 30); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(-26, 0); ctx.lineTo(0, 30); ctx.closePath(); ctx.fill();
    ctx.restore();
    if (L.t > 2.5) this.lost = null;
  }
}
