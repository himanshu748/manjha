import * as T from 'three';
import { Scene as FlatScene } from './flat.js';
import { guideHeight } from './breath.js';
import { mesh, sky, skyline, kite, vec } from './world.js';

const player = ['#fa304d', '#ff9d13', '#eb2544', '#ffd34f'];
const rivals = [
  ['#37ede4', '#1b4996', '#31b7dc', '#fff4b1'],
  ['#b555eb', '#6235ad', '#fa94c4', '#ffe093'],
];
const lit = (color) => new T.MeshBasicMaterial({ color });
function line(world, n, color, material = new T.LineBasicMaterial({ color })) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
  const obj = new T.Line(geo, material);
  obj.frustumCulled = false;
  world.add(obj);
  obj.plot = (fn) => {
    const pos = geo.attributes.position;
    for (let i = 0; i < n; i++) {
      const p = fn(i / (n - 1));
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    pos.needsUpdate = true;
  };
  return obj;
}

export class Scene {
  constructor(canvas) {
    const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!context) {
      canvas.dataset.renderer = 'canvas';
      return new FlatScene(canvas);
    }
    canvas.dataset.renderer = 'webgl2';
    this.canvas = canvas;
    this.gl = new T.WebGLRenderer({ canvas, context, antialias: true });
    this.gl.setPixelRatio(Math.min(1, devicePixelRatio, 1152 / innerWidth));
    this.camera = new T.PerspectiveCamera((2 * Math.atan(5 / 12) * 180) / Math.PI, 1, 0.1, 80);
    this.camera.position.z = 12;
    const world = (this.world = new T.Scene());
    this.sky = sky(world);
    this.hemi = new T.HemisphereLight('#fff4ef', '#ffd1eb', 1.85);
    const sun = new T.DirectionalLight('#ffdfb2', 2.35);
    sun.position.set(6, 5, 5);
    world.add(this.hemi, sun);
    skyline(world);
    this.hero = kite(world, player);
    this.string = line(world, 40, '#fff3d4');
    this.other = rivals.map((p) => ({ kite: kite(world, p), thread: line(world, 40, '#aefffc') }));
    this.far = Array.from({ length: 14 }, (_, i) => {
      const k = kite(world, [player, ...rivals][i % 3], false);
      k.scale.setScalar(0.09 + (i % 4) * 0.055);
      const thread = line(world, 16, '#381637');
      thread.material.transparent = true;
      thread.material.opacity = 0.29;
      return { k, thread };
    });
    this.guide = line(
      world,
      180,
      null,
      new T.LineDashedMaterial({ color: '#fff6d1', dashSize: 0.065, gapSize: 0.07 }),
    );
    this.bead = mesh(world, new T.SphereGeometry(0.084), lit('#fffceb'));
    this.lights = Array.from({ length: 12 }, () =>
      mesh(world, new T.OctahedronGeometry(0.108), lit('#ffe372')),
    );
    this.drops = Array.from({ length: 90 }, () =>
      mesh(world, new T.BoxGeometry(0.012, 0.24, 0.01), lit('#a5c2e9')),
    );
    this.confetti = Array.from({ length: 42 }, (_, i) =>
      mesh(
        world,
        new T.PlaneGeometry(0.062, 0.105),
        lit(['#ffca3a', '#fff6dd', '#fd4260', '#46eaea'][i % 4]),
      ),
    );
    this.kiteXFrac = 0.335;
    this.kiteY = null;
    this.rivals = [];
    this.lanterns = [];
    this.nextLanternT = 0;
    this.storm = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }
  resize() {
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.gl.setSize(this.w, this.h, false);
    this.camera.aspect = this.sky.aspect.value = this.w / this.h;
    this.camera.updateProjectionMatrix();
    this.pxPerSec = this.w * 0.075;
  }
  // Project a HUD coordinate onto the plane at depth z.
  point(x, y, z = 0) {
    const scale = (((12 - z) / 12) * 10) / this.h;
    return vec((x - this.w / 2) * scale, (this.h / 2 - y) * scale, z);
  }
  yFor(v) {
    return this.h * (0.703 - 0.475 * v);
  }
  spawnRival(strength, hue) {
    FlatScene.prototype.spawnRival.call(this, strength, hue);
  }
  loseKite(x, y) {
    this.lost = { x, y, t: 0 };
  }
  burst(x, y, color, count, text) {
    this.burstAt = { x, y, t: 0 };
    if (text) this.onMessage?.(text);
  }
  draw(s, dt) {
    const { w, h, hero, sky } = this;
    const idle = !!s.idle,
      time = this.reducedMotion ? 0 : s.t;
    const X = this.kiteXFrac * w;
    this.storm += ((s.arousal || 0) - this.storm) * Math.min(1, dt * 1.6);
    sky.time.value = time;
    sky.storm.value = this.storm;
    this.hemi.intensity = 1.9 - 0.64 * this.storm;
    this.camera.position.x = 0.12 * Math.sin(time * 0.28);
    this.camera.rotation.y = this.camera.position.x / 12;
    this.far.forEach(({ k, thread }, i) => {
      const x = ((i * 37 + 7) % 99) / 100 + 0.023 * Math.sin(i + time * 0.45);
      const y = 0.105 + ((i * 19 + 3) % 50) / 100 + 0.04 * Math.cos(i * 3 + time * 0.6);
      k.position.copy(this.point(w * x, h * y, -5 - (i % 5) * 3));
      k.rotation.set(0.24, 0.48 * Math.sin(i + time), 0.52 * Math.sin(i + time * 0.7));
      k.userData.wave(time + i);
      thread.plot((u) => k.position.clone().add(vec(u * (i % 2 ? 3 : -2), -16 * u * u, -u)));
    });
    const tx = idle ? w * 0.693 : X;
    const target = idle ? h * (0.342 + 0.028 * Math.cos(time * 0.9)) : this.yFor(s.lift ?? 0.45);
    if (idle || this.kiteY === null) this.kiteY = target;
    this.kiteY += (target - this.kiteY) * Math.min(1, dt * 10);
    const y = this.kiteY + this.storm * Math.sin(time * 6) * 12;
    const depth = idle ? 2.1 + 0.55 * Math.sin(time * 0.67) : 0.4 + 0.25 * Math.sin(time * 1.4);
    hero.position.copy(this.point(tx, y, depth));
    hero.scale.setScalar(idle ? 1.35 : 0.62);
    hero.rotation.set(
      -0.21 + 0.14 * Math.sin(time),
      -0.34 + 0.27 * Math.cos(time * 1.4),
      -0.27 + 0.19 * Math.sin(time * 1.3),
    );
    hero.userData.wave(time);
    if (this.lost && !idle) {
      const L = this.lost;
      L.t += dt;
      hero.position.x += L.t * 2;
      hero.position.y -= 3 * L.t * L.t;
      hero.rotation.z += L.t * 3;
      if (L.t > 1.5) this.lost = null;
    }
    this.string.visible = !this.lost;
    const anchor = this.point(idle ? w * 0.3 : w * 0.14, h * 1.12, 3);
    const start = hero.position.clone().add(vec(0, 0, 0.21));
    const arc = (u) =>
      start
        .clone()
        .lerp(anchor, u)
        .add(vec(-0.94 * u * (1 - u), -2.4 * u * (1 - u), 0.5 * Math.sin(u * 3)));
    this.string.plot(arc);
    this.string.material.color.set(s.strength > 0.65 ? '#ffdc36' : '#fff5de');
    this.guide.visible = this.bead.visible = !idle;
    if (!idle) {
      const at = s.t - s.lagSec;
      const path = (x) => this.point(x, this.yFor(guideHeight(at + (x - X) / this.pxPerSec, s.rhythm)), -0.8);
      this.guide.plot((u) => path(u * w));
      this.guide.computeLineDistances();
      this.guide.material.color.set(this.highContrast ? '#ffffff' : '#fff2cd');
      this.bead.position.copy(path(X + s.lagSec * this.pxPerSec));
      this.bead.scale.setScalar(this.highContrast ? 1.65 : 1.12);
      const xForT = (t) => X + (t - at) * this.pxPerSec;
      if (s.playing) FlatScene.prototype.updateLanterns.call(this, s, xForT, X, dt);
      this.lights.forEach((obj, i) => {
        const l = this.lanterns[i];
        obj.visible = s.playing && !!l && !l.got && !l.missed;
        if (obj.visible) {
          obj.position.copy(path(xForT(l.t)));
          obj.rotation.y = time * 2;
        }
      });
    } else this.lights.forEach((o) => (o.visible = false));
    this.other.forEach(({ kite: k, thread }, i) => {
      const r = this.rivals[i];
      k.visible = thread.visible = !!r && s.playing;
      if (!k.visible) return;
      const fight = r.state === 'pech',
        cut = r.state === 'cut';
      if (!fight) r.x -= this.pxPerSec * 0.55 * dt;
      if (cut) {
        r.fall += dt * h * 0.59;
        thread.visible = false;
      }
      const targetY = fight
        ? Math.max(h * 0.23, y - h * 0.135)
        : this.yFor(r.yv + 0.07 * Math.sin(time + r.ph));
      r.y = (r.y ?? targetY) + (targetY - (r.y ?? targetY)) * Math.min(1, dt * 4);
      if (fight) r.x += (X + w * 0.185 - r.x) * Math.min(1, dt * 3);
      k.position.copy(this.point(r.x, r.y + r.fall, fight ? 0.8 : -1));
      k.scale.setScalar(fight ? 0.63 : 0.56);
      k.rotation.set(0.22, 0.3 * Math.cos(time), 0.32 + 0.26 * Math.sin(time * 1.3) + r.fall * 0.012);
      k.userData.wave(time + r.ph);
      const end = this.point(w * 0.9, h * 1.1, -1);
      const lock = arc(0.33);
      thread.plot((u) =>
        fight
          ? u < 0.5
            ? k.position.clone().lerp(lock, u * 2)
            : lock.clone().lerp(end, 2 * u - 1)
          : k.position
              .clone()
              .lerp(end, u)
              .add(vec(-u * (1 - u), -2 * u * (1 - u))),
      );
    });
    this.rivals = this.rivals.filter((r) => r.x > -80 && r.fall < h);
    this.drops.forEach((d, i) => {
      d.visible = !this.reducedMotion && i < this.storm * 90;
      if (d.visible) {
        const v = (time * 1.35 + i * 0.723) % 1;
        d.position.copy(this.point(w * ((i * 0.316 + 0.18 * v) % 1), h * v, 3));
        d.rotation.z = 0.28;
      }
    });
    const b = this.burstAt;
    if (b) b.t += dt;
    this.confetti.forEach((o, i) => {
      o.visible = !!b && b.t < 1 && !this.reducedMotion;
      if (!o.visible) return;
      const a = i * 2.399,
        R = b.t * (120 + 35 * (i % 5));
      o.position.copy(this.point(b.x + R * Math.cos(a), b.y + R * Math.sin(a) + 180 * b.t * b.t, 3));
      o.rotation.set(a + b.t * 6, a, a + b.t * 9);
      o.scale.setScalar(1 - b.t);
    });
    this.gl.render(this.world, this.camera);
  }
}
